-- Etapa 3 candidate: additive metadata only; never accept judicial secrets.
create table sispro_private.professional_profile (
 context_key text primary key,
 owner_uid uuid not null references auth.users(id) on delete cascade,
 profile jsonb not null default '{}'::jsonb,
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 check(jsonb_typeof(profile)='object' and octet_length(profile::text)<=2048)
);
create table sispro_private.judicial_grants (
 context_key text primary key,
 owner_uid uuid not null references auth.users(id) on delete cascade,
 can_sign boolean not null default false,
 can_protocol boolean not null default false,
 revision uuid not null default gen_random_uuid(),
 updated_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now()
);
alter table sispro_private.professional_profile enable row level security;
alter table sispro_private.judicial_grants enable row level security;
revoke all on sispro_private.professional_profile,sispro_private.judicial_grants from public,anon,authenticated;
create index professional_owner_idx on sispro_private.professional_profile(owner_uid);
create function sispro_private.professional_call(mode_arg text,action_arg text,entry_arg jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); iid uuid; cid uuid; mid uuid; rid uuid; cnt integer; pl integer; pr integer; ctx text; profile_row sispro_private.professional_profile%rowtype; grants sispro_private.judicial_grants%rowtype; p jsonb; v text;
begin
 if uid is null or not sispro_private.session_valid() then raise exception 'Access denied' using errcode='42501';end if;
 if mode_arg='pgm' then
  if not sispro_private.is_ceo() or not exists(select 1 from public.sispro_test_pgm_workspaces where user_id=uid and active) then raise exception 'Access denied' using errcode='42501';end if;
  pl:=3;pr:=3;
 elsif mode_arg='standard' and not sispro_private.is_ceo() then
  select count(*) into cnt from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id=m.institution_id join public.sispro_institutions i on i.id=m.institution_id and i.active and not i.is_test where m.user_id=uid and m.active and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
  if cnt<>1 then raise exception 'Institution context unavailable' using errcode='42501';end if;
  select m.id,m.institution_id,m.cabinet_id,m.role_id into mid,iid,cid,rid from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id=m.institution_id join public.sispro_institutions i on i.id=m.institution_id and i.active and not i.is_test where m.user_id=uid and m.active and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
  select coalesce(max(p.access_level) filter(where p.mechanic_id='processos'),0),coalesce(max(p.access_level) filter(where p.mechanic_id='prazos'),0) into pl,pr from public.sispro_permissions p join public.sispro_institution_mechanics im on im.institution_id=iid and im.mechanic_id=p.mechanic_id and im.enabled where p.role_id=rid;
 else raise exception 'Access denied' using errcode='42501';end if;
 if pl<1 or pr<1 then raise exception 'Access denied' using errcode='42501';end if;
 ctx:=mode_arg||':'||uid::text||':'||coalesce(mid::text,'')||':'||coalesce(iid::text,'')||':'||coalesce(cid::text,'')||':'||coalesce(rid::text,'');
 select * into profile_row from sispro_private.professional_profile where context_key=ctx and owner_uid=uid;
 if action_arg='save' then
  if entry_arg->>'contextKey' is distinct from ctx then raise exception 'Context changed' using errcode='42501';end if;
  p:=entry_arg->'profile';
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>2048 or (p - array['name','position','oab','uf','autoSignature'])<>'{}'::jsonb then raise exception 'Invalid profile';end if;
  foreach v in array array['name','position','oab','uf'] loop
   if jsonb_typeof(p->v) is distinct from 'string' or (p->>v) ~ '[[:cntrl:]]' then raise exception 'Invalid profile';end if;
  end loop;
  if length(p->>'name')>160 or length(p->>'position')>120 or length(p->>'oab')>20 or jsonb_typeof(p->'autoSignature') is distinct from 'boolean' or ((p->>'oab'<>'' or p->>'uf'<>'') and (p->>'oab' !~ '^[0-9]{1,12}[A-Za-z]?$' or p->>'uf' not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'))) or ((p->>'autoSignature')::boolean and btrim(p->>'name')='') then raise exception 'Invalid profile';end if;
  if profile_row.context_key is null then
   if entry_arg->>'revision' is not null then raise exception 'Conflict' using errcode='40001';end if;
   insert into sispro_private.professional_profile(context_key,owner_uid,profile) values(ctx,uid,p) returning * into profile_row;
  else
   update sispro_private.professional_profile set profile=p,revision=gen_random_uuid(),updated_at=now() where context_key=ctx and owner_uid=uid and revision::text=entry_arg->>'revision' returning * into profile_row;
   if not found then raise exception 'Conflict' using errcode='40001';end if;
  end if;
 elsif action_arg<>'read' then raise exception 'Invalid action';end if;
 select * into grants from sispro_private.judicial_grants where context_key=ctx and owner_uid=uid;
 return jsonb_build_object('contextKey',ctx,'revision',profile_row.revision,'profile',coalesce(profile_row.profile,'{}'::jsonb),'canSign',pr>=2 and coalesce(grants.can_sign,false),'canProtocol',pr>=2 and coalesce(grants.can_protocol,false),'operationsEnabled',false);
end $$;
revoke all on function sispro_private.professional_call(text,text,jsonb) from public,anon,authenticated;
grant execute on function sispro_private.professional_call(text,text,jsonb) to authenticated;
create function public.sispro_professional_profile(mode_arg text,action_arg text,entry_arg jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select sispro_private.professional_call(mode_arg,action_arg,entry_arg) $$;
revoke all on function public.sispro_professional_profile(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_professional_profile(text,text,jsonb) to authenticated;

-- Explicit individual grants; only the currently authorized platform CEO may manage them.
-- No profile content or credential material is returned. Real operations remain disabled.
create function sispro_private.judicial_grants_call(member_arg uuid,action_arg text,entry_arg jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); target_uid uuid; iid uuid; cid uuid; rid uuid; ctx text; g sispro_private.judicial_grants%rowtype; pl integer; pr integer;
begin
 if uid is null or not sispro_private.session_valid() or not sispro_private.is_ceo() then raise exception 'Access denied' using errcode='42501';end if;
 select m.user_id,m.institution_id,m.cabinet_id,m.role_id into target_uid,iid,cid,rid
 from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id=m.institution_id
 join public.sispro_institutions i on i.id=m.institution_id and i.active and not i.is_test
 join public.sispro_profiles p on p.user_id=m.user_id and p.active
 where m.id=member_arg and m.active and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
 if target_uid is null then raise exception 'Membership unavailable' using errcode='42501';end if;
 if (select count(*) from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id=m.institution_id join public.sispro_institutions i on i.id=m.institution_id and i.active and not i.is_test where m.user_id=target_uid and m.active and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active)))<>1 then raise exception 'Institution context unavailable' using errcode='42501';end if;
 ctx:='standard:'||target_uid::text||':'||member_arg::text||':'||iid::text||':'||coalesce(cid::text,'')||':'||rid::text;
 select coalesce(max(p.access_level) filter(where p.mechanic_id='processos'),0),coalesce(max(p.access_level) filter(where p.mechanic_id='prazos'),0) into pl,pr from public.sispro_permissions p join public.sispro_institution_mechanics im on im.institution_id=iid and im.mechanic_id=p.mechanic_id and im.enabled where p.role_id=rid;
 select * into g from sispro_private.judicial_grants where context_key=ctx and owner_uid=target_uid;
 if action_arg='save' then
  if entry_arg->>'contextKey' is distinct from ctx or jsonb_typeof(entry_arg->'canSign') is distinct from 'boolean' or jsonb_typeof(entry_arg->'canProtocol') is distinct from 'boolean' then raise exception 'Invalid grant';end if;
  if ((entry_arg->>'canSign')::boolean or (entry_arg->>'canProtocol')::boolean) and (pl<1 or pr<2) then raise exception 'Insufficient operational access' using errcode='42501';end if;
  if g.context_key is null then
   if entry_arg->>'revision' is not null then raise exception 'Conflict' using errcode='40001';end if;
   insert into sispro_private.judicial_grants(context_key,owner_uid,can_sign,can_protocol,updated_by) values(ctx,target_uid,(entry_arg->>'canSign')::boolean,(entry_arg->>'canProtocol')::boolean,uid) returning * into g;
  else
   update sispro_private.judicial_grants set can_sign=(entry_arg->>'canSign')::boolean,can_protocol=(entry_arg->>'canProtocol')::boolean,revision=gen_random_uuid(),updated_by=uid,updated_at=now() where context_key=ctx and owner_uid=target_uid and revision::text=entry_arg->>'revision' returning * into g;
   if not found then raise exception 'Conflict' using errcode='40001';end if;
  end if;
 elsif action_arg<>'read' then raise exception 'Invalid action';end if;
 return jsonb_build_object('contextKey',ctx,'revision',g.revision,'canSign',coalesce(g.can_sign,false),'canProtocol',coalesce(g.can_protocol,false),'eligible',pl>=1 and pr>=2,'operationsEnabled',false);
end $$;
revoke all on function sispro_private.judicial_grants_call(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function sispro_private.judicial_grants_call(uuid,text,jsonb) to authenticated;
create function public.sispro_judicial_grants(member_arg uuid,action_arg text,entry_arg jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select sispro_private.judicial_grants_call(member_arg,action_arg,entry_arg) $$;
revoke all on function public.sispro_judicial_grants(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_judicial_grants(uuid,text,jsonb) to authenticated;
