-- Run only in isolated CI after the communication and institutional migrations.
begin;
insert into auth.users values
 ('00000000-0000-4000-8400-000000000001'),('00000000-0000-4000-8400-000000000002'),('00000000-0000-4000-8400-000000000003');
insert into public.sispro_profiles(user_id,platform_role)
select id,case when right(id::text,1)='1' then 'ceo' else null end
from auth.users where id::text like '00000000-0000-4000-8400-%';
insert into public.sispro_institutions(id,name,is_test) values
 ('10000000-0000-4000-8400-000000000001','PGM Teste fictícia',true),
 ('10000000-0000-4000-8400-000000000002','PGM oficial fictícia',false);
insert into public.sispro_roles(id,institution_id,name) values
 ('20000000-0000-4000-8400-000000000001','10000000-0000-4000-8400-000000000001','PGM'),
 ('20000000-0000-4000-8400-000000000002','10000000-0000-4000-8400-000000000002','Procurador-Geral'),
 ('20000000-0000-4000-8400-000000000003','10000000-0000-4000-8400-000000000002','Assessor do Procurador-Geral');
insert into public.sispro_members(user_id,institution_id,role_id)
select u.id,r.institution_id,r.id from auth.users u join public.sispro_roles r
 on r.id=('20000000-0000-4000-8400-00000000000'||right(u.id::text,1))::uuid
 where u.id::text like '00000000-0000-4000-8400-%';
insert into public.sispro_institution_mechanics
select id,m,k from public.sispro_institutions cross join (values ('processos',true),('prazos',true),('autos',true),('agenda',false),('jurisprudencia',true),('usuarios',true)) a(m,k)
where id::text like '10000000-0000-4000-8400-%';
insert into public.sispro_permissions values ('20000000-0000-4000-8400-000000000003','processos',1);
insert into public.sispro_test_pgm_workspaces(user_id,active,data,revision)
values ('00000000-0000-4000-8400-000000000001',true,'{"processos":{"p":{"numero":"9/2026","ownerUid":"00000000-0000-4000-8400-000000000001"}},"agenda":{"original":{}}}',1);
insert into public.sispro_workspaces values
 ('00000000-0000-4000-8400-000000000002','{"processos":{"p":{"numero":"9/2026","ownerUid":"00000000-0000-4000-8400-000000000002"}}}',1);
insert into sispro_private.productivity_test_drive_binding(institution_id,owner_id)
values ('10000000-0000-4000-8400-000000000001','00000000-0000-4000-8400-000000000001');
set local role authenticated;
do $$
declare uid text; mode text; loc text; context jsonb; q text; n integer;
 payload jsonb:='{"origin":"oficio","reference":"pgm","process":"9/2026","type":"Ofício","subject":"PGM fictício","due":"2026-12-23"}';
begin
 if has_table_privilege('authenticated','sispro_private.effective_role_permissions','SELECT') then raise exception 'Effective levels exposed'; end if;
 for n in 1..2 loop
  uid:='00000000-0000-4000-8400-00000000000'||n;
  loc:='10000000-0000-4000-8400-00000000000'||n;
  mode:=case when n=1 then 'pgm' else 'standard' end;
  perform set_config('request.jwt.claim.sub',uid,true);
  context:=public.sispro_institutional_context(mode);
  if context->>'institutionId' is distinct from loc
   or context->'levels' is distinct from '{"processos":3,"prazos":3,"autos":3,"jurisprudencia":3}'::jsonb
   then raise exception 'Operational or institution scope differs: %',context; end if;
  if n=1 then
   if not ((public.sispro_pgm_read_workspace()->'data') ? 'processos')
    or (public.sispro_pgm_read_workspace()->'data') ? 'agenda' then raise exception 'Test workspace not scoped';end if;
   perform public.sispro_pgm_write_workspace(1,'{"prazos":{}}');
  else
   if public.sispro_read_workspace()#>>'{data,processos,p,numero}' is distinct from '9/2026'
    or sispro_private.mechanic_level('usuarios')<>0 then raise exception 'Standard workspace scope';end if;
   perform public.sispro_write_workspace(1,'{"prazos":{}}');
  end if;
  if public.sispro_professional_profile(mode,'read','{}') ? 'contextKey' is not true then raise exception 'Professional profile inaccessible';end if;
  context:=public.sispro_productivity_context_for_mode(mode);
  if context->>'level' is distinct from '3' or context->>'driveAdmin' is distinct from 'true' then raise exception 'Productivity level missing';end if;
  q:=public.sispro_communication_v3(mode,'register',payload||jsonb_build_object('institution',loc))->>'id';
  perform public.sispro_communication_v3(mode,'assign',jsonb_build_object('id',q,'revision',0,'assignee',uid));
  if public.sispro_communication_v3(mode,'receive',jsonb_build_object('id',q,'revision',1))->>'deadlineId' is distinct from 'communication-'||q then raise exception 'PGM cannot receive as Procurador';end if;
  begin
   perform public.sispro_communication_v3(mode,'register',payload||jsonb_build_object('institution','10000000-0000-4000-8400-00000000000'||(3-n)));
   raise exception 'PGM entered another institution';
  exception when insufficient_privilege then null;
  end;
 end loop;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8400-000000000003',true);
 if public.sispro_institutional_context('standard')->'levels' is distinct from '{"processos":1}'::jsonb
 or sispro_private.mechanic_level('prazos')<>0 then raise exception 'Assessor became Procurador';end if;
end $$;
reset role;
update public.sispro_members set active=false where user_id='00000000-0000-4000-8400-000000000002';
set local role authenticated;
do $$begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8400-000000000002',true);
 if sispro_private.mechanic_level('processos')<>0 then raise exception 'Revoked membership retained permissions';end if;
end$$;
rollback;
