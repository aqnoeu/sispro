begin;
insert into auth.users(id) select ('00000000-0000-4000-8200-00000000000'||x)::uuid from generate_series(1,9) x;
insert into public.sispro_profiles(user_id,platform_role)
 select id,case when right(id::text,1) in ('7','8') then 'ceo' else null end from auth.users;
insert into public.sispro_institutions(id,is_test) values ('10000000-0000-4000-8200-000000000001',false),('10000000-0000-4000-8200-000000000002',true);
insert into public.sispro_roles(id,institution_id,name) values
 ('20000000-0000-4000-8200-000000000001','10000000-0000-4000-8200-000000000001','Procurador-Geral'),
 ('20000000-0000-4000-8200-000000000002','10000000-0000-4000-8200-000000000001','Distribuidor'),
 ('20000000-0000-4000-8200-000000000003','10000000-0000-4000-8200-000000000001','Procurador'),
 ('20000000-0000-4000-8200-000000000004','10000000-0000-4000-8200-000000000001','Assessor do Procurador-Geral'),
 ('20000000-0000-4000-8200-000000000005','10000000-0000-4000-8200-000000000001','Assessor'),
 ('20000000-0000-4000-8200-000000000009','10000000-0000-4000-8200-000000000002','Procurador');
insert into public.sispro_cabinets(id,institution_id) values
 ('30000000-0000-4000-8200-000000000001','10000000-0000-4000-8200-000000000001'),
 ('30000000-0000-4000-8200-000000000002','10000000-0000-4000-8200-000000000001');
insert into public.sispro_members(user_id,institution_id,role_id,cabinet_id,active)
select u.id,r.institution_id,r.id,case when right(u.id::text,1) in ('1','4','6') then '30000000-0000-4000-8200-000000000001'::uuid
 when right(u.id::text,1)='5' then '30000000-0000-4000-8200-000000000002'::uuid else null end,
 right(u.id::text,1)<>'6' from auth.users u join public.sispro_roles r on right(r.id::text,1)=
 case right(u.id::text,1) when '4' then '5' when '5' then '4' when '6' then '4' else right(u.id::text,1) end;
insert into sispro_private.professional_profile(context_key,owner_uid,profile)
 select 'standard:'||user_id::text||':'||id::text||':'||institution_id::text||':'||coalesce(cabinet_id::text,'')||':'||role_id::text,user_id,
 jsonb_build_object('name',case when right(user_id::text,1)='3' then 'Procuradora A' else 'Procurador B' end,'oab','2345','uf','ES')
 from public.sispro_members where right(user_id::text,1) in ('3','9');
insert into public.sispro_test_pgm_workspaces(user_id,active,data,revision) values
 ('00000000-0000-4000-8200-000000000007',true,'{"processos":{"processo":{"numero":"7/2026"}}}',1),
 ('00000000-0000-4000-8200-000000000008',true,'{}',1);
set local role authenticated;
do $$
declare inst text:='10000000-0000-4000-8200-000000000001'; other text:='10000000-0000-4000-8200-000000000002';
 assignee text:='00000000-0000-4000-8200-000000000003'; leader text:='00000000-0000-4000-8200-000000000001';
 dist text:='00000000-0000-4000-8200-000000000002'; same_cab text:='00000000-0000-4000-8200-000000000004';
 sibling text:='00000000-0000-4000-8200-000000000005'; inactive text:='00000000-0000-4000-8200-000000000006';
 ceo text:='00000000-0000-4000-8200-000000000007'; other_ceo text:='00000000-0000-4000-8200-000000000008';
 entry jsonb:='{"origin":"oficio","reference":"92/2026","process":"7/2026","type":"Ofício","subject":"Teste","due":"2026-12-23"}';
 id1 text; sandbox_id text; d text; value jsonb;
begin
 perform set_config('request.jwt.claim.sub',sibling,true);
 value:=public.sispro_communication_v2('standard','list','{}');
 if value->>'available'<>'true' or value->'roles'<>'["member"]'::jsonb or jsonb_array_length(value->'triageInstitutions')<>1 then
  raise exception 'Membro comum em instituição sem opt-in não abriu módulo: %',value; end if;
 value:=public.sispro_communication_v2('standard','triage-roster',jsonb_build_object('institution',inst));
 if jsonb_array_length(value->'procuradores')<>1 or value#>>'{procuradores,0,id}' is distinct from assignee then raise exception 'Roster institucional incorreto: %',value; end if;
 begin perform public.sispro_communication_v2('standard','triage-roster',jsonb_build_object('institution',other)); raise exception 'Leitura transversal de OAB'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication_v2('standard','register',entry||jsonb_build_object('institution',inst)); raise exception 'Gabinete irmão ganhou fila'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',inactive,true);
 if public.sispro_communication_v2('standard','access','{}')->>'available'<>'false' then raise exception 'Membro inativo habilitado'; end if;
 perform set_config('request.jwt.claim.sub',dist,true);
 id1:=public.sispro_communication_v2('standard','register',entry||jsonb_build_object('institution',inst))->>'id';
 if id1 is null then raise exception 'Distribuidor depende de opt-in externo'; end if;
 perform set_config('request.jwt.claim.sub',leader,true);
 if jsonb_array_length(public.sispro_communication_v2('standard','list','{}')->'rows')<>1 then raise exception 'PGM não viu a fila local'; end if;
 perform set_config('request.jwt.claim.sub',same_cab,true);
 if jsonb_array_length(public.sispro_communication_v2('standard','list','{}')->'rows')<>1 then raise exception 'Assessor do gabinete PGM não viu a fila'; end if;
 perform public.sispro_communication_v2('standard','assign',jsonb_build_object('id',id1,'revision',0,'assignee',assignee));
 perform set_config('request.jwt.claim.sub',leader,true);
 if jsonb_array_length(public.sispro_communication_v2('standard','list','{}')->'rows')<>0 then raise exception 'Chefia viu caixa pessoal alheia'; end if;
 perform set_config('request.jwt.claim.sub',assignee,true);
 if jsonb_array_length(public.sispro_communication_v2('standard','list','{}')->'rows')<>1 then raise exception 'Procurador não recebeu sem grant manual'; end if;
 perform public.sispro_communication_v2('standard','return',jsonb_build_object('id',id1,'revision',1,'reason','Conferir'));
 perform set_config('request.jwt.claim.sub',dist,true);
 if public.sispro_communication_v2('standard','list','{}')#>>'{rows,0,status}' is distinct from 'returned' then raise exception 'Devolução não voltou para distribuidor original'; end if;
 begin perform public.sispro_communication_v2('pgm','list','{}'); raise exception 'Pessoa comum acessou teste PGM'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8200-000000000009',true);
 value:=public.sispro_communication_v2('standard','triage-roster',jsonb_build_object('institution',other));
 if value#>>'{procuradores,0,nome}' is distinct from 'Procurador fictício'
  or value#>>'{procuradores,0,id}' is distinct from other then raise exception 'Teste institucional usou cadastro real'; end if;
 perform set_config('request.jwt.claim.sub',ceo,true);
 begin perform public.sispro_communication_v2('standard','list','{}'); raise exception 'CEO leu fila real'; exception when insufficient_privilege then null; end;
 if jsonb_array_length(public.sispro_communication_v2('pgm','list','{}')->'rows')<>0 then raise exception 'Teste PGM viu dados reais'; end if;
 value:=public.sispro_communication_v2('pgm','triage-roster',jsonb_build_object('institution',ceo));
 if value#>>'{procuradores,0,nome}' is distinct from 'Procurador fictício' then raise exception 'Roster sintético incorreto'; end if;
 sandbox_id:=public.sispro_communication_v2('pgm','register',entry||jsonb_build_object('institution',ceo))->>'id';
 perform public.sispro_communication_v2('pgm','assign',jsonb_build_object('id',sandbox_id,'revision',0,'assignee',ceo));
 d:=public.sispro_communication_v2('pgm','receive',jsonb_build_object('id',sandbox_id,'revision',1))->>'deadlineId';
 if d is distinct from ('communication-test-'||sandbox_id)
  or d is distinct from public.sispro_communication_v2('pgm','receive',jsonb_build_object('id',sandbox_id,'revision',1))->>'deadlineId'
 then raise exception 'Recebimento de teste não idempotente'; end if;
 perform set_config('request.jwt.claim.sub',other_ceo,true);
 begin perform public.sispro_communication_v2('pgm','receive',jsonb_build_object('id',sandbox_id,'revision',1)); raise exception 'Outro CEO leu teste privado'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$begin
 if exists(select 1 from public.sispro_workspaces) then raise exception 'Teste escreveu workspace comum'; end if;
 if (select count(*) from public.sispro_test_pgm_workspaces w, jsonb_each(w.data->'prazos') p where p.value->>'vencimento'='23/12/2026')<>1
 then raise exception 'Prazo não preservou data no espaço de teste'; end if;
end $$;
rollback;
