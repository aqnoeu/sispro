begin;
insert into auth.users values
 ('ad000000-0000-4000-8500-000000000001'),('ad000000-0000-4000-8500-000000000002'),
 ('ad000000-0000-4000-8500-000000000003'),('ad000000-0000-4000-8500-000000000004');
insert into public.sispro_profiles(user_id) select id from auth.users where id::text like 'ad000000-%';
insert into public.sispro_institutions(id,name) values
 ('bd000000-0000-4000-8500-000000000001','Fila automática A'),('bd000000-0000-4000-8500-000000000002','Fila automática B');
insert into public.sispro_roles(id,institution_id,name) values
 ('ed000000-0000-4000-8500-000000000001','bd000000-0000-4000-8500-000000000001','PGM'),
 ('ed000000-0000-4000-8500-000000000002','bd000000-0000-4000-8500-000000000001','Procurador'),
 ('ed000000-0000-4000-8500-000000000003','bd000000-0000-4000-8500-000000000002','PGM'),
 ('ed000000-0000-4000-8500-000000000004','bd000000-0000-4000-8500-000000000002','Advogado');
insert into public.sispro_members(user_id,institution_id,role_id)
select u.id,r.institution_id,r.id from auth.users u join public.sispro_roles r
 on r.id=('ed000000-0000-4000-8500-00000000000'||right(u.id::text,1))::uuid where u.id::text like 'ad000000-%';
insert into public.sispro_institution_mechanics values
 ('bd000000-0000-4000-8500-000000000001','processos',true),('bd000000-0000-4000-8500-000000000002','processos',true);
insert into public.sispro_permissions values
 ('ed000000-0000-4000-8500-000000000002','processos',2),('ed000000-0000-4000-8500-000000000004','processos',2);
insert into sispro_private.mni_vault_credentials(institution,owner_uid,court,degree,operation,sealed,verified_at)
 select institution_id,user_id,'TJES','1','consultarAvisosPendentes','v1.'||repeat('A',16)||'.'||repeat('B',22)||'.'||repeat('C',22),now()
 from public.sispro_members where user_id in ('ad000000-0000-4000-8500-000000000002','ad000000-0000-4000-8500-000000000004');
do $$
declare
 i_a uuid:='bd000000-0000-4000-8500-000000000001'; i_b uuid:='bd000000-0000-4000-8500-000000000002';
 la uuid:='ad000000-0000-4000-8500-000000000001'; oa uuid:='ad000000-0000-4000-8500-000000000002';
 lb uuid:='ad000000-0000-4000-8500-000000000003'; ob uuid:='ad000000-0000-4000-8500-000000000004';
 ga uuid; gb uuid; ra uuid; rb uuid; ja jsonb; jb jsonb; result jsonb;
 payload jsonb:='[{"id":"200001010000001","process":"00000018020000000000","type":"INT","classCode":"1","availableAt":"20261211000100"}]';
begin
 if has_function_privilege('authenticated','public.sispro_mni_poll_worker_v1(text,uuid,uuid,jsonb)','EXECUTE')
 then raise exception 'Worker callable from web';end if;
 if public.sispro_mni_poll_worker_v1('claim') is not null then raise exception 'Vault row alone authorized a poll';end if;
 perform set_config('request.jwt.claim.sub',la::text,true);
 result:=public.sispro_mni_poll_grant_v1('options','1');
 if result#>>'{holders,0,id}' is distinct from oa::text or result#>>'{distributors,0,id}' is distinct from la::text
 or jsonb_array_length(result->'holders')<>1 or result::text like '%sealed%'
 then raise exception 'Invalid nomination options';end if;
 ra:=(result#>>'{holders,0,revision}')::uuid;
 begin
  perform public.sispro_mni_poll_grant_v1('nominate','1',oa,la,'00000000000000',revision_arg=>gen_random_uuid());
  raise exception 'Stale nomination accepted';
 exception when no_data_found then null;end;
 ga:=(public.sispro_mni_poll_grant_v1('nominate','1',oa,la,'00000000000000',revision_arg=>ra)->>'grant')::uuid;
 if public.sispro_mni_poll_worker_v1('claim') is not null then raise exception 'Nomination alone authorized a poll';end if;
 perform set_config('request.jwt.claim.sub',ob::text,true);
 if public.sispro_mni_poll_grant_v1('options','1') is not null then raise exception 'Nonleader saw options';end if;
 if public.sispro_mni_poll_grant_v1('status','1') is not null then raise exception 'Other lane grant visible';end if;
 perform set_config('request.jwt.claim.sub',oa::text,true);
 ra:=(public.sispro_mni_poll_grant_v1('status','1')->>'revision')::uuid;
 perform public.sispro_mni_poll_grant_v1('consent','1',grant_arg=>ga,revision_arg=>ra);
 perform set_config('request.jwt.claim.sub',lb::text,true);
 rb:=(public.sispro_mni_poll_grant_v1('options','1')#>>'{holders,0,revision}')::uuid;
 gb:=(public.sispro_mni_poll_grant_v1('nominate','1',ob,lb,'00000000000000',revision_arg=>rb)->>'grant')::uuid;
 perform set_config('request.jwt.claim.sub',ob::text,true);
 rb:=(public.sispro_mni_poll_grant_v1('status','1')->>'revision')::uuid;
 perform public.sispro_mni_poll_grant_v1('consent','1',grant_arg=>gb,revision_arg=>rb);
 ja:=public.sispro_mni_poll_worker_v1('claim');jb:=public.sispro_mni_poll_worker_v1('claim');
 if ja->>'id' is distinct from ga::text or jb->>'id' is distinct from gb::text or public.sispro_mni_poll_worker_v1('claim') is not null
 then raise exception 'Unexpected concurrent claims';end if;
 if public.sispro_mni_poll_worker_v1('open',ga,(jb->>'lease')::uuid) is not null then raise exception 'Foreign lease accepted';end if;
 result:=public.sispro_mni_poll_worker_v1('open',ga,(ja->>'lease')::uuid);
 if result->>'institution' is distinct from i_a::text or result->>'owner' is distinct from oa::text then raise exception 'Scope mismatch';end if;
 perform public.sispro_mni_poll_worker_v1('retry',ga,(ja->>'lease')::uuid);
 result:=public.sispro_mni_poll_worker_v1('finish',gb,(jb->>'lease')::uuid,payload);
 if result->>'added' is distinct from '1' or exists(select 1 from sispro_private.comms_items where institution=i_a and source='mni-aviso')
 or not exists(select 1 from sispro_private.comms_items where institution=i_b and distributor=lb and source='mni-aviso')
 then raise exception 'Wrong institution or missing notice';end if;
 if not exists(select 1 from sispro_private.mni_notice_poll_grants where id=ga and failures=1 and next_run_at>now()) then raise exception 'Missing backoff';end if;
 update sispro_private.mni_notice_poll_grants set next_run_at=clock_timestamp() where id=gb;
 jb:=public.sispro_mni_poll_worker_v1('claim');
 result:=public.sispro_mni_poll_worker_v1('finish',gb,(jb->>'lease')::uuid,payload);
 if result->>'added' is distinct from '0' then raise exception 'Duplicate notice';end if;
 update sispro_private.mni_notice_poll_grants set next_run_at=clock_timestamp() where id=gb;
 jb:=public.sispro_mni_poll_worker_v1('claim');
 perform public.sispro_mni_poll_grant_v1('revoke','1',grant_arg=>gb,revision_arg=>rb);
 if public.sispro_mni_poll_worker_v1('open',gb,(jb->>'lease')::uuid) is not null
  or public.sispro_mni_poll_worker_v1('finish',gb,(jb->>'lease')::uuid,payload) is not null
 then raise exception 'Revoked lane used';end if;
 update sispro_private.mni_vault_credentials set revision=gen_random_uuid() where owner_uid=oa;
 update sispro_private.mni_notice_poll_grants set next_run_at=clock_timestamp() where id=ga;
 if public.sispro_mni_poll_worker_v1('claim') is not null then raise exception 'Approval followed rotated credential';end if;
end $$;
rollback;
