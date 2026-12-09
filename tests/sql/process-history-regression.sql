begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","active":true,"autos":1}',true);
select public.sispro_process_history('standard','caso','open','00000000-0000-0000-0000-000000000033',null,null);
select public.sispro_process_history('standard','caso','open','00000000-0000-0000-0000-000000000033',null,null);
do $$declare events jsonb;begin
 events:=public.sispro_process_history('standard','caso','list',null,null,'access');
 if jsonb_array_length(events)<>1 or events->0->>'name'<>'Ana Fictícia'
    or events->0->>'role'<>'Procurador Municipal' or events->0->>'cabinet'<>'Gabinete Exemplo'
 then raise exception 'Abertura não deduplicada ou identidade incorreta';end if;
 begin perform public.sispro_process_history('standard','vedado','list',null,null,'all');raise exception 'Registro não autorizado';exception when insufficient_privilege then null;end;
 begin perform public.sispro_process_history('standard','caso','delete',null,null,'all');raise exception 'Alteração de histórico permitida';exception when insufficient_privilege then null;end;
 if has_table_privilege(current_user,'sispro_private.process_history','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Acesso direto à trilha'; end if;
end$$;
reset role;
-- These statements stand in for accepted workspace writes while retaining the actor's request claims.
update public.sispro_workspaces set data=jsonb_set(data,'{prazos,p1}','{"processo":"001","status":"Planejado","item":"FICTICIO_SIGILOSO"}') where user_id=auth.uid();
update public.sispro_workspaces set data=jsonb_set(data,'{prazos,p1,minuta}','{"status":"rascunho","texto":"FICTICIO_SIGILOSO"}') where user_id=auth.uid();
update public.sispro_workspaces set data=jsonb_set(data,'{prazos,p1,minuta,revisao}','"versao nova"') where user_id=auth.uid();
update public.sispro_workspaces set data=jsonb_set(data,'{prazos,p1,status}','"Concluído"') where user_id=auth.uid();
savepoint before_change;
update public.sispro_workspaces set data=jsonb_set(data,'{prazos,p1,status}','"Planejado"') where user_id=auth.uid();
rollback to before_change;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","active":true,"autos":0}',true);
do $$declare e jsonb; cursor_id bigint;begin
 e:=public.sispro_process_history('standard','caso','list',null,null,'all');
 if jsonb_array_length(e)<>5 or e::text like '%FICTICIO_SIGILOSO%' then raise exception 'Captura incompleta, duplicada ou com conteúdo';end if;
 if e->0->>'action'<>'deadline_closed' or e->1->>'action'<>'draft_saved' or e->2->>'action'<>'draft_created' or e->3->>'action'<>'deadline_created'
 then raise exception 'Classificação incorreta';end if;
 cursor_id:=(e->0->>'id')::bigint;
 if jsonb_array_length(public.sispro_process_history('standard','caso','list',null,cursor_id,'deadlines'))<>1 then raise exception 'Filtro/paginação incorretos';end if;
 begin perform public.sispro_process_history('standard','caso','open','00000000-0000-0000-0000-000000000034',null,null);raise exception 'Abertura sem Autos';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","active":true,"autos":1}',true);
do $$begin
 if public.sispro_process_history('standard','caso','list',null,null,'all')<>'[]'::jsonb then raise exception 'Outro workspace recebeu históricos de número/id coincidente';end if;
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","active":true,"autos":1}',true);
select public.sispro_process_history('pgm','caso','open','00000000-0000-0000-0000-000000000035',null,null);
do $$begin
 if public.sispro_process_history('pgm','caso','list',null,null,'all')->0->>'name'<>'PGM Fictício' then raise exception 'Perfil PGM incorreto';end if;
 begin perform public.sispro_process_history('standard','caso','list',null,null,'all');raise exception 'Modo não autorizado';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","active":false,"autos":1}',true);
do $$begin
 begin perform public.sispro_process_history('standard','caso','list',null,null,'all');raise exception 'Sessão revogada aceita';exception when insufficient_privilege then null;end;
end$$;
rollback;
