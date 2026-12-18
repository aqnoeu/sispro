-- Fictitious PostgreSQL integration; no network.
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
insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled)
 select i.id,k,true from public.sispro_institutions i cross join unnest(array['processos','autos','prazos']) as k
 where i.id::text like '10000000-0000-4000-8500-%'
 on conflict do nothing;
insert into public.sispro_permissions(role_id,mechanic_id,access_level)
 select r.id,k,2 from public.sispro_roles r cross join unnest(array['processos','autos','prazos']) as k
 where r.id::text like '20000000-0000-4000-8500-%'
 on conflict do nothing;
do $$
declare d uuid:='00000000-0000-4000-8500-000000000001'; pgm uuid:='00000000-0000-4000-8500-000000000002';
 other uuid:='00000000-0000-4000-8500-000000000004'; inst uuid:='10000000-0000-4000-8500-000000000001';
 sid uuid:='40000000-0000-4000-8500-000000000001'; num text:='00000018020000000000';
 payload jsonb:='[{"id":"200001010000001","process":"00000018020000000000","type":"INT","classCode":"1","availableAt":"20261211000100"}]';
 j jsonb; r jsonb; notice uuid;
begin
 if has_function_privilege('authenticated','public.sispro_mni_autos_worker_v1(uuid,text,uuid,uuid,uuid,text,text,text,jsonb)','EXECUTE') then raise exception 'Public worker';end if;
 perform public.sispro_mni_notice_ingest_v1(inst,d,d,sid,'aal1','standard','TJES','1',payload);
 perform public.sispro_mni_notice_ingest_v1(inst,d,d,sid,'aal1','standard','TJES','1',payload);
 if (select count(*) from sispro_private.mni_cases where institution=inst)<>1 then raise exception 'Duplicate case';end if;
 j:=public.sispro_mni_autos_worker_v1(inst,'1',d,d,sid,'aal1','standard','claim','{}');
 if j->>'number' is distinct from num then raise exception 'Missing case job';end if;
 if public.sispro_mni_autos_worker_v1(inst,'1',d,d,sid,'aal1','standard','claim','{}') is not null then raise exception 'Double lease';end if;
 begin perform public.sispro_mni_autos_worker_v1(inst,'1',d,other,sid,'aal1','standard','release',j);
  raise exception 'Cross institution worker';exception when insufficient_privilege then null;end;
 r:=public.sispro_mni_autos_worker_v1(inst,'1',d,d,sid,'aal1','standard','commit',j||'{"classCode":"1","partial":true,"documents":{"a":{"id":"drive:abc","sha":"abc"}},"movements":{"m":{"id":"m"}}}');
 if r->>'saved' is distinct from 'true' then raise exception 'Missing commit';end if;
 j:=public.sispro_mni_autos_worker_v1(inst,'1',d,d,sid,'aal1','standard','claim','{}');
 if j#>>'{documents,a,id}' is distinct from 'drive:abc' then raise exception 'Partial upload state lost';end if;
 perform public.sispro_mni_autos_worker_v1(inst,'1',d,d,sid,'aal1','standard','commit',j||'{"classCode":"1","partial":false,"documents":{"b":{"id":"drive:def","sha":"def"}},"movements":{}}');
 select id into strict notice from sispro_private.comms_items where institution=inst and source='mni-aviso';
 perform set_config('request.jwt.claim.sub',d::text,true);
 perform public.sispro_mni_notice_assign_v1('standard',jsonb_build_object('id',notice,'revision',0,'assignee',pgm,'due',''));
 perform set_config('request.jwt.claim.sub',pgm::text,true);
 begin
  perform public.sispro_mni_notice_receive_v1('standard',jsonb_build_object('id',notice,'revision',1,'due',''));
  raise exception 'Created deadline without date';
 exception when invalid_parameter_value then null;end;
 if public.sispro_mni_notice_receive_v1('standard',jsonb_build_object('id',notice,'revision',1,'due','2026-12-29'))->>'deadlineId' is distinct from 'communication-'||notice::text then
  raise exception 'Native receipt without manually creating case failed';end if;

 r:=public.sispro_mni_case_read_v1('standard',num);
 if r#>>'{sources,0,state}' is distinct from 'ready' or r#>>'{sources,0,documents,a,id}' is distinct from 'drive:abc' or r#>>'{sources,0,documents,b,id}' is distinct from 'drive:def' then
  raise exception 'Catalog read or merge failed: %',r;end if;
 if jsonb_array_length(public.sispro_mni_catalog_v1('standard',''))<>1 then raise exception 'Catalog row missing';end if;
 perform set_config('request.jwt.claim.sub',other::text,true);
 if public.sispro_mni_case_read_v1('standard',num) is not null then raise exception 'Cross institution read';end if;
 if public.sispro_mni_catalog_v1('standard','')<>'[]'::jsonb then raise exception 'Cross institution catalog';end if;
end $$;
rollback;
