-- Isolated fictitious vault regression. No OAuth secret or launch data.
begin;
do $$
declare a uuid; b uuid; v bigint; checked boolean;
begin
 if has_function_privilege('authenticated','public.sispro_institution_drive_read(uuid)','EXECUTE') or
    has_function_privilege('anon','public.sispro_institution_drive_write(uuid,bigint,jsonb)','EXECUTE') or
    has_table_privilege('authenticated','sispro_private.institution_drive_connection','SELECT') then
    raise exception 'Consulta direta indevida';end if;
 insert into public.sispro_institutions(name) values('A ficcional '||gen_random_uuid()) returning id into a;
 insert into public.sispro_institutions(name) values('B ficcional '||gen_random_uuid()) returning id into b;
 execute 'set local role service_role';
 v:=public.sispro_institution_drive_write(a,null,'{"connection":"fake"}');
 if v<>1 or public.sispro_institution_drive_read(a)->'value'->>'connection' is distinct from 'fake' or
    public.sispro_institution_drive_read(b) is not null then raise exception 'Isolamento e revisão falharam';end if;
 checked:=false;begin perform public.sispro_institution_drive_write(a,null,'{"connection":"collision"}');exception when sqlstate 'PT409' then checked:=true;end;
 if not checked then raise exception 'Aceitou escrita concorrente com revisão antiga';end if;
 v:=public.sispro_institution_drive_write(a,1,'{"ready":false}');
 if v<>2 or public.sispro_institution_drive_read(a)->'value'->>'connection' is not null then raise exception 'Falha na desvinculação';end if;
 execute 'reset role';
end $$;
select 'Conexão institucional: privilégios revogados, separação e CAS validados' as result;
rollback;
