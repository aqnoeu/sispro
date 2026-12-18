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
do $$
declare d uuid:='00000000-0000-4000-8500-000000000001'; pgm uuid:='00000000-0000-4000-8500-000000000002';
 assessor uuid:='00000000-0000-4000-8500-000000000003'; other uuid:='00000000-0000-4000-8500-000000000004';
 inst uuid:='10000000-0000-4000-8500-000000000001'; session_id uuid:='40000000-0000-4000-8500-000000000001';
 payload jsonb:='[{"id":"200001010000001","process":"00000018020000000000","type":"INT","classCode":"1","availableAt":"20261211000100"}]';
 item text; v jsonb;
begin
 if has_function_privilege('authenticated','public.sispro_mni_notice_ingest_v1(uuid,uuid,uuid,uuid,text,text,text,text,jsonb)','EXECUTE')
    or has_function_privilege('anon','public.sispro_mni_notice_ingest_v1(uuid,uuid,uuid,uuid,text,text,text,text,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.sispro_mni_notice_ingest_v1(uuid,uuid,uuid,uuid,text,text,text,text,jsonb)','EXECUTE') then
  raise exception 'Ingest permission incorrect';end if;
 begin perform public.sispro_mni_notice_ingest_v1(inst,d,assessor,session_id,'aal1','standard','TJES','1',payload);
  raise exception 'Assessor imported';exception when insufficient_privilege then null;end;
 begin perform public.sispro_mni_notice_ingest_v1(inst,other,d,session_id,'aal1','standard','TJES','1',payload);
  raise exception 'Import into another distributor';exception when insufficient_privilege then null;end;
 v:=public.sispro_mni_notice_ingest_v1(inst,d,d,session_id,'aal1','standard','TJES','1',payload);
 if v->>'added' is distinct from '1' then raise exception 'MNI not imported';end if;
 if public.sispro_mni_notice_ingest_v1(inst,d,pgm,session_id,'aal1','standard','TJES','1',payload)->>'added' is distinct from '0' then
  raise exception 'MNI duplicated';end if;
 perform set_config('request.jwt.claim.sub',other::text,true);
 if public.sispro_communication_v3('standard','list','{}')->'rows' is distinct from '[]'::jsonb then raise exception 'Other institution sees MNI';end if;
 perform set_config('request.jwt.claim.sub',d::text,true);
 v:=public.sispro_communication_v3('standard','list','{}');
 item:=v#>>'{rows,0,id}';
 if v#>>'{rows,0,origin}' is distinct from 'mni-aviso' or v#>>'{rows,0,due}' is not null then raise exception 'Invalid MNI row';end if;
 begin perform public.sispro_communication_v3('standard','assign',jsonb_build_object('id',item,'revision',0,'assignee',pgm));
  raise exception 'Assigned without confirmed date';exception when check_violation then null;end;
 begin perform public.sispro_mni_notice_assign_v1('standard',jsonb_build_object('id',item,'revision',0,'assignee',other,'due','2026-12-29'));
  raise exception 'Cross-institution assignment';exception when others then
   if sqlerrm='Cross-institution assignment' then raise;end if;end;
 if (select due from sispro_private.comms_items where id=item::uuid) is not null then raise exception 'Date was not rolled back';end if;
 perform public.sispro_mni_notice_assign_v1('standard',jsonb_build_object('id',item,'revision',0,'assignee',pgm,'due','2026-12-29'));
 if public.sispro_mni_notice_ingest_v1(inst,d,d,session_id,'aal1','standard','TJES','1',payload)->>'added' is distinct from '0' then
  raise exception 'Reimport changed assignment';end if;
 perform set_config('request.jwt.claim.sub',pgm::text,true);
 v:=public.sispro_communication_v3('standard','list','{}');
 if v#>>'{rows,0,status}' is distinct from 'assigned' or v#>>'{rows,0,due}' is distinct from '2026-12-29' then raise exception 'Missing assigned notice/date';end if;
end $$;
rollback;
