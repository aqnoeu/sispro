-- Fictitious records only; transaction is rolled back.
begin;
do $$
declare i1 uuid; i2 uuid; c1 uuid; c2 uuid; u uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()]; s uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()]; roles uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()]; k integer; j jsonb; a jsonb; b jsonb; d jsonb; n integer; denied boolean;
begin
 if has_table_privilege('authenticated','sispro_private.minuta_library','SELECT') or has_table_privilege('authenticated','sispro_private.minuta_library','INSERT') or has_function_privilege('anon','public.sispro_minuta_library(text,text,jsonb)','EXECUTE') then raise exception 'Direct access regression';end if;
 insert into public.sispro_institutions(name) values('QA library '||gen_random_uuid()) returning id into i1;
 insert into public.sispro_institutions(name) values('QA library '||gen_random_uuid()) returning id into i2;
 insert into public.sispro_cabinets(institution_id,name) values(i1,'QA cabinet A') returning id into c1;
 insert into public.sispro_cabinets(institution_id,name) values(i1,'QA cabinet B') returning id into c2;
 insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled) select i,m,true from unnest(array[i1,i2]) i cross join unnest(array['processos','prazos']) m on conflict(institution_id,mechanic_id) do update set enabled=true;
 for k in 1..4 loop
  insert into auth.users(id,email,created_at,is_sso_user,is_anonymous,encrypted_password) values(u[k],'qa-library-'||u[k]||'@example.invalid',now(),false,false,'fixture');
  insert into auth.sessions(id,user_id,created_at) values(s[k],u[k],clock_timestamp());
  insert into public.sispro_profiles(user_id,display_name,role,active) values(u[k],'QA biblioteca','user',true);
  insert into public.sispro_roles(id,institution_id,name) values(roles[k],case when k=4 then i2 else i1 end,'QA library '||k);
  insert into public.sispro_members(institution_id,user_id,role_id,cabinet_id) values(case when k=4 then i2 else i1 end,u[k],roles[k],case when k<=2 then c1 when k=3 then c2 else null end);
  insert into public.sispro_permissions(role_id,mechanic_id,access_level) values(roles[k],'processos',3),(roles[k],'prazos',case when k=1 then 3 else 2 end);
 end loop;
 perform set_config('request.jwt.claims',json_build_object('sub',u[1],'role','authenticated','session_id',s[1])::text,true);
 j:= '{"kind":"snippet","title":"QA","payload":{"text":"Fictício"}}'::jsonb;
 j:=j||jsonb_build_object('contextKey',public.sispro_minuta_library('standard','list')->'context'->>'key');
 a:=public.sispro_minuta_library('standard','save',j||'{"scope":"personal"}');
 b:=public.sispro_minuta_library('standard','save',j||'{"scope":"cabinet"}');
 d:=public.sispro_minuta_library('standard','save',j||'{"scope":"institution"}');
 if jsonb_array_length(public.sispro_minuta_library('standard','list')->'entries')<>3 then raise exception 'Owner read';end if;
 for k in 2..4 loop
  perform set_config('request.jwt.claims',json_build_object('sub',u[k],'role','authenticated','session_id',s[k])::text,true);
  n:=jsonb_array_length(public.sispro_minuta_library('standard','list')->'entries');
  if n<>(case k when 2 then 2 when 3 then 1 else 0 end) then raise exception 'Scope isolation %',k;end if;
  denied:=false;begin perform public.sispro_minuta_library('standard','save',j||jsonb_build_object('scope','institution','contextKey',public.sispro_minuta_library('standard','list')->'context'->>'key'));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Unauthorized sharing';end if;
  denied:=false;begin perform public.sispro_minuta_library('standard','delete',d||jsonb_build_object('contextKey',public.sispro_minuta_library('standard','list')->'context'->>'key'));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Unauthorized deletion';end if;
 end loop;
 perform set_config('request.jwt.claims',json_build_object('sub',u[1],'role','authenticated','session_id',s[1])::text,true);
 perform public.sispro_minuta_library('standard','save',a||jsonb_build_object('title','Atualizado','contextKey',j->>'contextKey'));
 denied:=false;begin perform public.sispro_minuta_library('standard','save',a||jsonb_build_object('contextKey',j->>'contextKey'));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Stale revision accepted';end if;
 update public.sispro_members set cabinet_id=c2 where user_id=u[1];
 if jsonb_array_length(public.sispro_minuta_library('standard','list')->'entries')<>1 then raise exception 'Cabinet transfer isolation';end if;
 denied:=false;begin perform public.sispro_minuta_library('standard','save',j||'{"scope":"personal"}');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Stale institution context accepted';end if;
 update public.sispro_permissions set access_level=1 where role_id=roles[1] and mechanic_id='prazos';
 denied:=false;begin perform public.sispro_minuta_library('standard','save',j||jsonb_build_object('scope','personal','contextKey',public.sispro_minuta_library('standard','list')->'context'->>'key'));exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Read only writes';end if;
 update public.sispro_profiles set active=false where user_id=u[1];
 denied:=false;begin perform public.sispro_minuta_library('standard','list');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked session accepted';end if;
end $$;
select 'library isolation, permissions, revision and revocation passed' as result;
rollback;