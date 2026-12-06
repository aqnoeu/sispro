begin;
insert into auth.users values
 ('00000000-0000-4000-8300-000000000001'),('00000000-0000-4000-8300-000000000002'),
 ('00000000-0000-4000-8300-000000000003'),('00000000-0000-4000-8300-000000000004'),
 ('00000000-0000-4000-8300-000000000005'),('00000000-0000-4000-8300-000000000006');
insert into public.sispro_profiles(user_id,platform_role)
 select id,case when right(id::text,1) in ('1','3') then 'ceo' else null end from auth.users;
insert into public.sispro_institutions(id,name,is_test) values
 ('10000000-0000-4000-8300-000000000001','Procuradoria de Teste',true),
 ('10000000-0000-4000-8300-000000000002','Outra Procuradoria',false);
insert into public.sispro_roles(id,institution_id,name) values
 ('20000000-0000-4000-8300-000000000001','10000000-0000-4000-8300-000000000001','Procurador'),
 ('20000000-0000-4000-8300-000000000002','10000000-0000-4000-8300-000000000001','Distribuidor'),
 ('20000000-0000-4000-8300-000000000004','10000000-0000-4000-8300-000000000002','Distribuidor'),
 ('20000000-0000-4000-8300-000000000005','10000000-0000-4000-8300-000000000002','Procurador');
insert into public.sispro_members(user_id,institution_id,role_id)
 select u.id,r.institution_id,r.id from auth.users u join public.sispro_roles r
 on right(r.id::text,1)=case right(u.id::text,1) when '3' then '5' when '6' then '1' else right(u.id::text,1) end;
insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled)
 select id,v,true from public.sispro_institutions cross join (values ('processos'),('prazos')) q(v);
insert into public.sispro_permissions(role_id,mechanic_id,access_level)
 select id,v,2 from public.sispro_roles cross join (values ('processos'),('prazos')) q(v);
insert into sispro_private.professional_profile(context_key,owner_uid,profile)
 select 'standard:'||user_id::text||':'||id::text||':'||institution_id::text||'::'||role_id::text,user_id,
 jsonb_build_object('name','Nome Institucional '||right(user_id::text,1),'oab','830'||right(user_id::text,1),'uf','ES')
 from public.sispro_members where right(user_id::text,1) in ('1','5','6');
insert into sispro_private.professional_profile(context_key,owner_uid,profile) values
 ('pgm:00000000-0000-4000-8300-000000000001::::','00000000-0000-4000-8300-000000000001','{"name":"Nome Legado","oab":"99999","uf":"ES"}');
insert into public.sispro_test_pgm_workspaces(user_id,active,data,revision) values
 ('00000000-0000-4000-8300-000000000001',true,'{"processos":{"p":{"numero":"7/2026","ownerUid":"00000000-0000-4000-8300-000000000001"}},"prazos":{"communication-test-30000000-0000-4000-8300-000000000001":{"vencimento":"18/12/2026","processo":"7/2026"}}}',1),
 ('00000000-0000-4000-8300-000000000003',true,'{}',1);
insert into sispro_private.comms_pgm_test_items(owner,id,source,reference,process_number,kind,subject,due,status)
 values ('00000000-0000-4000-8300-000000000001','30000000-0000-4000-8300-000000000001','oficio','hist','7/2026','Ofício','Histórico preservado','2026-12-18','received');
set local role authenticated;
do $$
declare owner_id text:='00000000-0000-4000-8300-000000000001'; dist_test text:='00000000-0000-4000-8300-000000000002';
 other_ceo text:='00000000-0000-4000-8300-000000000003'; dist_real text:='00000000-0000-4000-8300-000000000004';
 pro_real text:='00000000-0000-4000-8300-000000000005'; pro_test text:='00000000-0000-4000-8300-000000000006';
 test_inst text:='10000000-0000-4000-8300-000000000001'; real_inst text:='10000000-0000-4000-8300-000000000002';
 payload jsonb:='{"origin":"oficio","reference":"nova","process":"7/2026","type":"Ofício","subject":"Comunicação nova","due":"2026-12-23"}';
 q_test text; q_real text; d text; v jsonb;
begin
 perform set_config('request.jwt.claim.sub',dist_test,true);
 q_test:=public.sispro_communication_v3('standard','register',payload||jsonb_build_object('institution',test_inst))->>'id';
 perform public.sispro_communication_v3('standard','assign',jsonb_build_object('id',q_test,'revision',0,'assignee',owner_id));
 perform set_config('request.jwt.claim.sub',dist_real,true);
 q_real:=public.sispro_communication_v3('standard','register',payload||jsonb_build_object('institution',real_inst))->>'id';
 begin perform public.sispro_communication_v3('standard','assign',jsonb_build_object('id',q_real,'revision',0,'assignee',owner_id)); raise exception 'Atribuição para fora da instituição'; exception when insufficient_privilege then null; end;
 perform public.sispro_communication_v3('standard','assign',jsonb_build_object('id',q_real,'revision',0,'assignee',pro_real));
 perform set_config('request.jwt.claim.sub',pro_real,true);
 if public.sispro_communication_v3('standard','list','{}')#>>'{rows,0,id}' is distinct from q_real then raise exception 'Fluxo comum falhou'; end if;
 perform set_config('request.jwt.claim.sub',pro_test,true);
 v:=public.sispro_communication_v3('standard','triage-roster',jsonb_build_object('institution',test_inst));
 if jsonb_array_length(v->'procuradores')<>2 or v#>>'{procuradores,0,nome}' is distinct from 'Nome Institucional 1' then raise exception 'Roster Teste não seguiu cadastro real: %',v; end if;
 if (public.sispro_communication_v3('standard','list','{}') ? 'archivedRows')
  or jsonb_array_length(public.sispro_communication_v3('standard','list','{}')->'rows')<>0 then raise exception 'Caixa de outra pessoa exposta'; end if;
 perform set_config('request.jwt.claim.sub',owner_id,true);
 begin perform public.sispro_communication_v3('ceo','list','{}'); raise exception 'Modo CEO acessou'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication_v3('standard','list','{}'); raise exception 'CEO apresentou modo standard'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication_v3('pgm','triage-roster',jsonb_build_object('institution',real_inst)); raise exception 'CEO acessou roster alheio'; exception when insufficient_privilege then null; end;
 begin perform public.sispro_communication_v2('pgm','register',payload||jsonb_build_object('institution',test_inst)); raise exception 'V2 conservou distribuição fictícia'; exception when insufficient_privilege then null; end;
 if v is distinct from public.sispro_communication_v3('pgm','triage-roster',jsonb_build_object('institution',test_inst))
 then raise exception 'Roster do CEO difere por modo'; end if;
 v:=public.sispro_communication_v3('pgm','list','{}');
 if v->'roles' is distinct from '["member","procurador"]'::jsonb or v->'manualInstitutions' is distinct from '[]'::jsonb
  or jsonb_array_length(v->'rows')<>1 or v#>>'{rows,0,id}' is distinct from q_test
  or v#>>'{archivedRows,0,deadlineId}' is distinct from 'communication-test-30000000-0000-4000-8300-000000000001'
 then raise exception 'Paridade do Procurador ou acervo legado falhou: %',v; end if;
 begin perform public.sispro_communication_v3('pgm','receive',jsonb_build_object('id',q_real,'revision',1)); raise exception 'CEO recebeu comunicação de outra instituição'; exception when insufficient_privilege then null; end;
 d:=public.sispro_communication_v3('pgm','receive',jsonb_build_object('id',q_test,'revision',1))->>'deadlineId';
 if d is distinct from 'communication-'||q_test or d is distinct from
  public.sispro_communication_v3('pgm','receive',jsonb_build_object('id',q_test,'revision',1))->>'deadlineId'
 then raise exception 'Fluxo único/idempotência falhou'; end if;
 perform set_config('request.jwt.claim.sub',other_ceo,true);
 begin perform public.sispro_communication_v3('pgm','list','{}'); raise exception 'Grant legado sem membership Teste elevou outro CEO'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$begin
 if exists(select 1 from public.sispro_workspaces) then raise exception 'Subperfil alterou armazenamento comum'; end if;
 if (select count(*) from public.sispro_test_pgm_workspaces w, jsonb_each(w.data->'prazos') p where p.value->>'vencimento' in ('18/12/2026','23/12/2026'))<>2
 or (select count(*) from sispro_private.comms_pgm_test_items where subject='Histórico preservado' and status='received')<>1
 then raise exception 'Histórico ou vencimento perdido'; end if;
end $$;
update public.sispro_members set active=false where user_id='00000000-0000-4000-8300-000000000001';
set local role authenticated;
do $$begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8300-000000000001',true);
 begin perform public.sispro_communication_v3('pgm','list','{}'); raise exception 'Associação removida deixou acesso'; exception when insufficient_privilege then null; end;
end $$;
rollback;
