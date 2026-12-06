begin;
insert into auth.users(id) select ('00000000-0000-4000-8000-00000000000'||i)::uuid from generate_series(1,6) i;
insert into public.sispro_profiles(user_id) select id from auth.users;
insert into public.sispro_institutions(id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002'),('10000000-0000-4000-8000-000000000003');
insert into public.sispro_roles(id,institution_id) select replace(id::text,'10000000','20000000')::uuid,id from public.sispro_institutions;
insert into public.sispro_members(user_id,institution_id,role_id)
 select u.id,i.id,r.id from auth.users u join public.sispro_institutions i on right(i.id::text,1)=case right(u.id::text,1) when '5' then '2' when '6' then '3' else '1' end join public.sispro_roles r on r.institution_id=i.id;
insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled) select i.id,k,true from public.sispro_institutions i cross join (values ('processos'),('prazos')) f(k);
insert into public.sispro_permissions(role_id,mechanic_id,access_level) select id,k,2 from public.sispro_roles cross join (values ('processos'),('prazos')) f(k);
insert into sispro_private.comms_enabled(institution,active) select id,true from public.sispro_institutions where right(id::text,1) in ('1','2');
insert into sispro_private.comms_grants(institution,uid,role,active) select institution_id,user_id,case right(user_id::text,1) when '1' then 'distributor' when '4' then 'distributor' when '5' then 'distributor' else 'procurador' end,true from public.sispro_members where right(user_id::text,1)<>'6';
insert into sispro_private.comms_items(id,institution,distributor,process_number,kind,subject,due,existing_deadline)
 values
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','PROC1','Intimação','Nova manifestação','2026-12-15',null),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','PROC1','Intimação','Prazo anterior','2026-12-18','original');
insert into public.sispro_workspaces(user_id,data,revision)
 values('00000000-0000-4000-8000-000000000002','{"processos":{"linha":{"numero":"PROC1","ownerUid":"00000000-0000-4000-8000-000000000002"}},"prazos":{"original":{"processo":"PROC1","ownerUid":"00000000-0000-4000-8000-000000000002","vencimento":"14/12/2026","item":"Original preservado"}}}',1);
insert into sispro_private.professional_profile(context_key,owner_uid,profile)
 select 'standard:'||user_id::text||':'||id::text||':'||institution_id::text||'::'||role_id::text,user_id,
 case right(user_id::text,1) when '2' then '{"name":"Procuradora Fictícia","position":"Não expor cargo","oab":"12345","uf":"ES","autoSignature":true}'::jsonb
 when '3' then '{"name":"Sem OAB","oab":"","uf":""}'::jsonb
 else '{"name":"Não autorizado","oab":"99999","uf":"ES"}'::jsonb end
 from public.sispro_members;
set local role authenticated;
do $$
declare
 u1 text:='00000000-0000-4000-8000-000000000001'; u2 text:='00000000-0000-4000-8000-000000000002';
 u3 text:='00000000-0000-4000-8000-000000000003'; u4 text:='00000000-0000-4000-8000-000000000004';
 u5 text:='00000000-0000-4000-8000-000000000005'; u6 text:='00000000-0000-4000-8000-000000000006';
 c1 text:='30000000-0000-4000-8000-000000000001'; c2 text:='30000000-0000-4000-8000-000000000002'; p text; j jsonb;
begin
 perform set_config('request.jwt.claim.sub',u1,true);
 if public.sispro_communication('access','{}') is distinct from '{"roles":["distributor"],"distributorOnly":false}'::jsonb then raise exception 'acesso expõe mais do que papel'; end if;
 j:=public.sispro_communication('triage',jsonb_build_object('id',c1,'revision',0));
 if j->>'institutionId'<>'10000000-0000-4000-8000-000000000001' or jsonb_array_length(j->'procuradores')<>1
  or j#>>'{procuradores,0,id}' is distinct from u2
  or j#>>'{procuradores,0,oab}' is distinct from '12345'
  or j#>>'{procuradores,0,nome}' is distinct from 'Procuradora Fictícia'
  or j#>>'{procuradores,0,position}' is not null or j#>>'{procuradores,0,autoSignature}' is not null
 then raise exception 'cadastro de triagem fora do escopo ou incompleto'; end if;
 begin perform public.sispro_communication('triage',jsonb_build_object('id',c1,'revision',9)); raise exception 'triagem aceita revisão obsoleta'; exception when serialization_failure then null; end;
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>2 then raise exception 'distribuidor não vê sua fila'; end if;
 begin perform 1 from sispro_private.comms_items; raise exception 'leitura direta permitida'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication('assign',jsonb_build_object('id',c1,'revision',0,'assignee',u5)); raise exception 'destino não procurador permitido'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',u4,true);
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'outro distribuidor vê fila'; end if;
 begin perform public.sispro_communication('triage',jsonb_build_object('id',c1,'revision',0)); raise exception 'outro distribuidor acessou triagem'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication('assign',jsonb_build_object('id',c1,'revision',0,'assignee',u2)); raise exception 'outro distribuidor atribui'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',u5,true);
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'vazamento transversal'; end if;
 begin perform public.sispro_communication('triage',jsonb_build_object('id',c1,'revision',0)); raise exception 'outra instituição acessou triagem'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',u6,true);
 if public.sispro_communication('list','{}')->'roles'<>'[]'::jsonb then raise exception 'instituição fora do opt-in'; end if;
 perform set_config('request.jwt.claim.sub',u1,true);
 perform public.sispro_communication('assign',jsonb_build_object('id',c1,'revision',0,'assignee',u3));
 perform set_config('request.jwt.claim.sub',u2,true);
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'caixa transversal'; end if;
 begin perform public.sispro_communication('receive',jsonb_build_object('id',c1,'revision',1)); raise exception 'recebimento transversal'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',u3,true);
 begin perform public.sispro_communication('triage',jsonb_build_object('id',c1,'revision',1)); raise exception 'procurador acessou triagem'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication('receive',jsonb_build_object('id',c1,'revision',1)); raise exception 'avançou sem processo autorizado'; exception when insufficient_privilege then null; end;
 perform public.sispro_communication('return',jsonb_build_object('id',c1,'revision',1,'reason','Rever atribuição'));
 perform set_config('request.jwt.claim.sub',u4,true);
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'devolução indevida'; end if;
 perform set_config('request.jwt.claim.sub',u1,true);
 j:=public.sispro_communication('list','{}');
 if not jsonb_path_exists(j,'$.rows[*].history[*] ? (@.note == "Rever atribuição")') then raise exception 'histórico omitido'; end if;
 begin perform public.sispro_communication('assign',jsonb_build_object('id',c1,'revision',1,'assignee',u2)); raise exception 'revisão obsoleta aceita'; exception when serialization_failure then null; end;
 perform public.sispro_communication('assign',jsonb_build_object('id',c1,'revision',2,'assignee',u2));
 perform public.sispro_communication('assign',jsonb_build_object('id',c2,'revision',0,'assignee',u2));
 perform set_config('request.jwt.claim.sub',u2,true);
 p:=public.sispro_communication('receive',jsonb_build_object('id',c1,'revision',3))->>'deadlineId';
 if p is distinct from 'communication-'||c1 then raise exception 'prazo não criado'; end if;
 if (public.sispro_communication('receive',jsonb_build_object('id',c1,'revision',3))->>'deadlineId') is distinct from p then raise exception 'repetição não idempotente'; end if;
 if (public.sispro_communication('receive',jsonb_build_object('id',c2,'revision',1))->>'deadlineId') is distinct from 'original' then raise exception 'duplicou prazo anterior'; end if;
 j:=public.sispro_read_workspace();
 if j#>>array['data','prazos',p,'vencimento'] is distinct from '15/12/2026' or j#>>'{data,prazos,original,vencimento}' is distinct from '14/12/2026' or
    (select count(*) from jsonb_object_keys(j#>'{data,prazos}'))<>2 or j->>'revision'<>'2' then raise exception 'data, unicidade ou atomicidade incorreta'; end if;
end $$;
do $$
declare entry jsonb:='{"institution":"10000000-0000-4000-8000-000000000001","origin":"oficio","reference":"  OF  12/2026  ","process":"0000001-00.2026.8.08.0001","type":"Ofício","subject":"Resposta interna","due":"2026-12-23"}';
 result jsonb; first_id text;
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 begin perform public.sispro_communication('register',entry); raise exception 'procurador registrou'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
 begin perform public.sispro_communication('register',entry); raise exception 'operador de outra instituição registrou'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 begin perform public.sispro_communication('register',entry-'due'); raise exception 'registro sem vencimento'; exception when invalid_parameter_value then null; end;
 begin perform public.sispro_communication('register',entry||'{"origin":"pje"}'); raise exception 'origem judicial aceita'; exception when invalid_parameter_value then null; end;
 begin perform public.sispro_communication('register',entry||'{"origin":"tribunal-simulado"}'); raise exception 'simulador aceito como manual'; exception when invalid_parameter_value then null; end;
 result:=public.sispro_communication('register',entry);
 first_id:=result->>'id';
 if first_id is null or result->>'created'<>'true' then raise exception 'cadastro não efetuado'; end if;
 result:=public.sispro_communication('register',entry||'{"reference":"of 12/2026"}');
 if result->>'id' is distinct from first_id or result->>'created'<>'false' then raise exception 'cadastro não idempotente'; end if;
 begin perform public.sispro_communication('register',entry||'{"due":"2026-12-24"}'); raise exception 'vencimento sobrescrito'; exception when unique_violation then null; end;
 if (select count(*) from jsonb_array_elements(public.sispro_communication('list','{}')->'rows') e
     where e->>'id'=first_id and e->>'due'='2026-12-23' and e->>'origin'='oficio' and e->>'reference'='of 12/2026')<>1
 then raise exception 'cadastro ausente/duplicado na fila'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
 begin perform public.sispro_communication('register',entry); raise exception 'outro distribuidor recebeu ID da referência existente'; exception when unique_violation then null; end;
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'segunda fila mostrou registro'; end if;
end $$;
reset role;
update sispro_private.comms_grants set active=false where uid='00000000-0000-4000-8000-000000000002';
update sispro_private.comms_enabled set active=false where institution='10000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 if public.sispro_communication('list','{}')->'roles'<>'[]'::jsonb then raise exception 'concessão revogada'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 if public.sispro_communication('list','{}')->'roles'<>'[]'::jsonb then raise exception 'instituição desativada'; end if;
end $$;
rollback;
