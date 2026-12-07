-- Fictitious data only. Existing rows and legacy access are exercised.
begin;
insert into auth.users values
 ('00000000-0000-4000-8500-000000000001'),('00000000-0000-4000-8500-000000000002'),
 ('00000000-0000-4000-8500-000000000003'),('00000000-0000-4000-8500-000000000004');
insert into public.sispro_profiles(user_id) select id from auth.users where id::text like '00000000-0000-4000-8500-%';
insert into public.sispro_institutions(id,name) values
 ('10000000-0000-4000-8500-000000000001','Fila QA'),('10000000-0000-4000-8500-000000000002','Outra fila QA');
insert into public.sispro_roles(id,institution_id,name) values
 ('20000000-0000-4000-8500-000000000001','10000000-0000-4000-8500-000000000001','Distribuidor'),
 ('20000000-0000-4000-8500-000000000002','10000000-0000-4000-8500-000000000001','Procurador-Geral'),
 ('20000000-0000-4000-8500-000000000003','10000000-0000-4000-8500-000000000001','Assessor do Procurador-Geral'),
 ('20000000-0000-4000-8500-000000000004','10000000-0000-4000-8500-000000000002','Distribuidor');
insert into public.sispro_cabinets(id,institution_id) values
 ('30000000-0000-4000-8500-000000000001','10000000-0000-4000-8500-000000000001');
insert into public.sispro_members(user_id,institution_id,role_id,cabinet_id)
 select u.id,r.institution_id,r.id,case when right(u.id::text,1) in ('2','3') then '30000000-0000-4000-8500-000000000001'::uuid end
 from auth.users u join public.sispro_roles r on r.id=('20000000-0000-4000-8500-00000000000'||right(u.id::text,1))::uuid
 where u.id::text like '00000000-0000-4000-8500-%';
insert into sispro_private.comms_enabled values ('10000000-0000-4000-8500-000000000001',true);
insert into sispro_private.comms_grants(institution,uid,role,active)
 values('10000000-0000-4000-8500-000000000001','00000000-0000-4000-8500-000000000003','distributor',true);
set local role authenticated;
do $$
declare d text:='00000000-0000-4000-8500-000000000001'; pgm text:='00000000-0000-4000-8500-000000000002';
 assessor text:='00000000-0000-4000-8500-000000000003'; other text:='00000000-0000-4000-8500-000000000004';
 inst text:='10000000-0000-4000-8500-000000000001';
 payload jsonb:='{"origin":"oficio","reference":"intimacao-qa","process":"7/2026","type":"Intimação","subject":"Processo fictício","due":"2026-12-23","processClass":"Execução fiscal"}';
 item text; v jsonb;
begin
 if has_function_privilege('authenticated','sispro_private.sispro_communication(text,jsonb)','EXECUTE')
  or has_function_privilege('authenticated','sispro_private.comms_pgm_test(text,jsonb)','EXECUTE') then
  raise exception 'Legacy private function accessible';
 end if;
 payload:=payload||jsonb_build_object('institution',inst);
 perform set_config('request.jwt.claim.sub',d,true);
 item:=public.sispro_communication_v3('standard','register',payload)->>'id';
 if item is null or public.sispro_communication_v3('standard','register',payload)->>'created' is distinct from 'false' then raise exception 'Intake or duplicate handling failed';end if;
 v:=public.sispro_communication_v3('standard','list','{}');
 if v#>>'{rows,0,processClass}' is distinct from 'Execução fiscal' or v#>>'{rows,0,status}' is distinct from 'new' then raise exception 'New item or class missing';end if;
 if public.sispro_communication_v3('standard','triage',jsonb_build_object('id',item,'revision',0))->>'institutionId' is distinct from inst then raise exception 'Distributor cannot triage';end if;
 perform set_config('request.jwt.claim.sub',assessor,true);
 v:=public.sispro_communication_v3('standard','list','{}');
 if v->'roles' ? 'distributor' or v->'rows' is distinct from '[]'::jsonb or v->'triageInstitutions' is distinct from '[]'::jsonb then raise exception 'Cabinet or legacy grant exposes queue';end if;
 begin perform public.sispro_communication_v3('standard','triage',jsonb_build_object('id',item,'revision',0));raise exception 'Assessor triaged';exception when insufficient_privilege then null;end;
 begin perform public.sispro_communication('assign',jsonb_build_object('id',item,'revision',0,'assignee',pgm));raise exception 'Legacy RPC bypass';exception when insufficient_privilege then null;end;
 begin perform public.sispro_communication_v2('standard','triage-roster',jsonb_build_object('institution',inst));raise exception 'Roster via old route';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',other,true);
 begin perform public.sispro_communication_v3('standard','triage',jsonb_build_object('id',item,'revision',0));raise exception 'Other institution triaged';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',pgm,true);
 if public.sispro_communication_v3('standard','triage',jsonb_build_object('id',item,'revision',0))->>'institutionId' is distinct from inst then raise exception 'PGM cannot triage';end if;
 perform public.sispro_communication_v3('standard','assign',jsonb_build_object('id',item,'revision',0,'assignee',pgm));
 if public.sispro_communication_v3('standard','list','{}')#>>'{rows,0,status}' is distinct from 'assigned' then raise exception 'Item remained in queue on assignment';end if;
 perform public.sispro_communication_v3('standard','return',jsonb_build_object('id',item,'revision',1,'reason','Revisar competência'));
 perform set_config('request.jwt.claim.sub',d,true);
 v:=public.sispro_communication_v3('standard','list','{}');
 if v#>>'{rows,0,status}' is distinct from 'returned' or v#>>'{rows,0,processClass}' is distinct from 'Execução fiscal' then raise exception 'Return lost item or class';end if;
end $$;
rollback;
