-- Exercise actual RLS and RPC as authenticated, two independent fictitious institutions.
begin;
insert into auth.users(id,email,created_at,is_anonymous,encrypted_password) values
 ('00000000-0000-4000-8000-000000000001','a@example.invalid',now(),false,'fake'),
 ('00000000-0000-4000-8000-000000000002','b@example.invalid',now(),false,'fake');
insert into auth.sessions(id,user_id,created_at) values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',clock_timestamp()),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',clock_timestamp());
insert into public.sispro_profiles(user_id,display_name,role,active) values
 ('00000000-0000-4000-8000-000000000001','A','user',true),
 ('00000000-0000-4000-8000-000000000002','B','user',true);
insert into public.sispro_institutions(id,name) values
 ('20000000-0000-4000-8000-000000000001','QA A'),('20000000-0000-4000-8000-000000000002','QA B');
insert into public.sispro_roles(id,institution_id,name) values
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','A'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','B');
insert into public.sispro_members(institution_id,user_id,role_id) values
 ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002');
insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled) values
 ('20000000-0000-4000-8000-000000000001','processos',true),('20000000-0000-4000-8000-000000000002','processos',true);
insert into public.sispro_permissions(role_id,mechanic_id,access_level) values
 ('30000000-0000-4000-8000-000000000001','processos',1),('30000000-0000-4000-8000-000000000002','processos',3);
insert into public.sispro_workspaces(user_id,data,revision) values
 ('00000000-0000-4000-8000-000000000001','{"processos":{"a":{"numero":"QA-A"}}}',1),
 ('00000000-0000-4000-8000-000000000002','{"processos":{"b":{"numero":"QA-B"}}}',1);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","session_id":"10000000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false}',true);
do $$ declare d jsonb; begin
 d:=public.sispro_read_workspace();
 if d->'data'->'processos'->'a'->>'numero'<>'QA-A' or d->'data'->'processos'?'b' or (d->'levels'->>'processos')::int<>1 then raise exception 'Institution A scope failed';end if;
 if (select count(*) from public.sispro_profiles)<>1 then raise exception 'Profile RLS leak';end if;
 begin perform public.sispro_write_workspace(1,'{"processos":{}}'); raise exception 'Unauthorized write accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","session_id":"10000000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false}',true);
do $$ declare d jsonb; begin
 d:=public.sispro_read_workspace();
 if d->'data'->'processos'->'b'->>'numero'<>'QA-B' or d->'data'->'processos'?'a' or (d->'levels'->>'processos')::int<>3 then raise exception 'Institution B scope failed';end if;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","session_id":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$ begin
 begin perform public.sispro_read_workspace(); raise exception 'Forged session accepted'; exception when insufficient_privilege then null; end;
 if (select count(*) from public.sispro_profiles)<>0 then raise exception 'Revoked/forged profile visible';end if;
end $$;
reset role;
delete from auth.sessions where id='10000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","session_id":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ begin
 begin perform public.sispro_read_workspace(); raise exception 'Revoked session accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
 begin perform public.sispro_read_workspace(); raise exception 'Anon RPC accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'Lab isolated institution, role, revocation and RLS passed' as result;
rollback;
