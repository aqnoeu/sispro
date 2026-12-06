-- Somente o PostgreSQL fictício do CI. Identidades, vínculos e sessões são revertidos.
begin;
do $$
declare ia uuid; ib uuid; ca uuid; cb uuid; ua uuid:=gen_random_uuid(); ub uuid:=gen_random_uuid();
        s1 uuid:=gen_random_uuid(); s2 uuid:=gen_random_uuid(); rid1 uuid; rid2 uuid; ra uuid; context_a jsonb; result jsonb; denied boolean;
begin
 if has_function_privilege('anon','public.sispro_productivity_context()','EXECUTE') then raise exception 'Anon can execute';end if;
 insert into public.sispro_institutions(name) values('QA produtividade A '||gen_random_uuid()) returning id into ia;
 insert into public.sispro_institutions(name) values('QA produtividade B '||gen_random_uuid()) returning id into ib;
 insert into public.sispro_cabinets(institution_id,name) values(ia,'Cabinet A') returning id into ca;
 insert into public.sispro_cabinets(institution_id,name) values(ib,'Cabinet B') returning id into cb;
 select id into strict rid1 from public.sispro_roles where institution_id=ia and name='Assessor';
 select id into strict rid2 from public.sispro_roles where institution_id=ib and name='Assessor do PGM';
 select id into strict ra from public.sispro_roles where institution_id=ia and name='PGM';
 insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled)
 select i,m,true from unnest(array[ia,ib]) i cross join unnest(array['processos','prazos']) m
 on conflict(institution_id,mechanic_id) do update set enabled=true;
 insert into public.sispro_permissions(role_id,mechanic_id,access_level)
 select r,m,2 from unnest(array[rid1,rid2,ra]) r cross join unnest(array['processos','prazos']) m
 on conflict(role_id,mechanic_id) do update set access_level=2;
 insert into auth.users(id,email,created_at,is_anonymous,encrypted_password)
 values(ua,'a-'||ua||'@example.invalid',now(),false,'ficticio'),(ub,'b-'||ub||'@example.invalid',now(),false,'ficticio');
 insert into auth.sessions(id,user_id,created_at) values(s1,ua,clock_timestamp()),(s2,ub,clock_timestamp());
 insert into public.sispro_profiles(user_id,display_name,role,active) values(ua,'QA A','user',true),(ub,'QA B','user',true);
 insert into public.sispro_members(institution_id,user_id,role_id,cabinet_id) values(ia,ua,rid1,ca),(ib,ub,rid2,cb);
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ua,'role','authenticated','session_id',s1,'is_anonymous',false)::text,true);
 context_a:=public.sispro_productivity_context();
 if context_a->>'institutionId' is distinct from ia::text or context_a->>'cabinetId' is distinct from ca::text or context_a->>'institutionReports' is distinct from 'false' then raise exception 'Cabinet-only scope';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ub,'role','authenticated','session_id',s2,'is_anonymous',false)::text,true);
 result:=public.sispro_productivity_context();
 if result->>'institutionId' is distinct from ib::text or result->>'cabinetId' is distinct from cb::text or result->>'institutionReports' is distinct from 'true' then raise exception 'Leadership can only consolidate own institution';end if;
 execute 'reset role';
 update public.sispro_members set role_id=ra,cabinet_id=null where user_id=ua;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ua,'role','authenticated','session_id',s1,'is_anonymous',false)::text,true);
 result:=public.sispro_productivity_context();
 if result->>'cabinetId' is not null or result->>'institutionReports' is distinct from 'true' or result->>'scopeVersion'=context_a->>'scopeVersion' then raise exception 'Role/lotacao invalidation';end if;
 execute 'reset role';
 update public.sispro_permissions set access_level=0 where role_id=ra and mechanic_id='prazos';
 execute 'set local role authenticated';
 result:=public.sispro_productivity_context();
 if result->>'level' is distinct from '1' or result->>'scopeVersion'=context_a->>'scopeVersion' then raise exception 'Lost operational grant must become read only';end if;
 execute 'reset role';
 update public.sispro_members set role_id=rid1,cabinet_id=null where user_id=ua;
 update public.sispro_institution_mechanics set enabled=false where institution_id=ia and mechanic_id in ('processos','prazos');
 execute 'set local role authenticated';
 result:=public.sispro_productivity_context();
 if result->>'cabinetId' is not null or result->>'level' is distinct from '1' or result->>'institutionReports' is distinct from 'false' then raise exception 'Cabinetless institution member must have no cabinet/report access';end if;
 execute 'reset role';
 update public.sispro_institutions set is_test=true where id=ib;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ub,'role','authenticated','session_id',s2,'is_anonymous',false)::text,true);
 result:=public.sispro_productivity_context();
 if result->>'testInstitution' is distinct from 'true' or result->>'institutionId' is distinct from ib::text then raise exception 'Test institution not identified';end if;
 execute 'reset role';
 if has_function_privilege('authenticated','public.sispro_productivity_legacy_drive(uuid)','EXECUTE') then raise exception 'Legacy source exposed';end if;
 insert into sispro_private.productivity_test_drive_binding(institution_id,owner_id) values(ib,ub);
 update public.sispro_profiles set role='admin',platform_role='ceo' where user_id=ub;
 insert into public.sispro_test_pgm_workspaces(user_id) values(ub);
 execute 'set local role authenticated';
 denied:=false;begin perform public.sispro_productivity_context();exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'CEO must opt into institutional context';end if;
 result:=public.sispro_productivity_context_for_mode('pgm');
 if result->>'cabinetId' is distinct from cb::text or result->>'institutionId' is distinct from ib::text or result->>'driveAdmin' is distinct from 'false' then raise exception 'PGM mode did not preserve real membership';end if;
 execute 'reset role';
 update public.sispro_test_pgm_workspaces set active=false where user_id=ub;
 execute 'set local role authenticated';
 denied:=false;begin perform public.sispro_productivity_context_for_mode('pgm');exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Revoked test-workspace grant accepted';end if;
 execute 'reset role';
 update public.sispro_profiles set active=false where user_id=ub;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',ub,'role','authenticated','session_id',s2,'is_anonymous',false)::text,true);
 denied:=false;begin perform public.sispro_productivity_context();exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Revoked account accepted';end if;
 execute 'reset role';
end $$;
select 'Produtividade: vínculo, papéis, lotação, permissões e revogação validados' as result;
rollback;
