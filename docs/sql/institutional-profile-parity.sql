-- Operational membership is verified; the CEO role never becomes a tenant-wide role.
begin;
create function sispro_private.institutional_context_for_mode(target_mode text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); membership record; matching integer; levels jsonb;
begin
 if actor is null or not coalesce(sispro_private.session_valid(),false) then
  raise exception 'Access denied' using errcode='42501';
 end if;
 if target_mode='pgm' then
  if not coalesce(sispro_private.is_ceo(),false) or not exists(
   select 1 from public.sispro_test_pgm_workspaces w where w.user_id=actor and w.active
  ) or (select count(*) from public.sispro_institutions i where i.active and i.is_test)<>1 then raise exception 'Access denied' using errcode='42501'; end if;
 elsif target_mode is distinct from 'standard' or coalesce(sispro_private.is_ceo(),false) then
  raise exception 'Access denied' using errcode='42501';
 end if;
 select count(*) into matching
 from public.sispro_members m
 join public.sispro_institutions i on i.id=m.institution_id and i.active
 join public.sispro_roles r on r.id=m.role_id and r.institution_id=i.id and r.active
 where m.user_id=actor and m.active and (target_mode='standard' or i.is_test)
 and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
 if matching<>1 then raise exception 'Institution context unavailable' using errcode='42501'; end if;
 select m.id,m.cabinet_id,i.id as institution_id,i.name as institution_name,i.acronym,r.id as role_id,r.name as role_name
 into strict membership from public.sispro_members m
 join public.sispro_institutions i on i.id=m.institution_id and i.active
 join public.sispro_roles r on r.id=m.role_id and r.institution_id=i.id and r.active
 where m.user_id=actor and m.active and (target_mode='standard' or i.is_test)
 and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
 select coalesce(jsonb_object_agg(p.mechanic_id,p.access_level),'{}'::jsonb)
 into levels from public.sispro_permissions p
 join public.sispro_institution_mechanics f on f.institution_id=membership.institution_id and f.mechanic_id=p.mechanic_id and f.enabled
 where p.role_id=membership.role_id;
 return jsonb_build_object('institutionId',membership.institution_id,'institutionName',membership.institution_name,
  'acronym',coalesce(membership.acronym,'PGM'),'memberId',membership.id,'cabinetId',membership.cabinet_id,
  'roleId',membership.role_id,'roleName',membership.role_name,'levels',levels);
end $$;
revoke all on function sispro_private.institutional_context_for_mode(text) from public,anon,authenticated;
create function public.sispro_institutional_context(target_mode text) returns jsonb
language sql stable security definer set search_path='' as $$
 select sispro_private.institutional_context_for_mode(target_mode)
$$;
revoke all on function public.sispro_institutional_context(text) from public,anon,authenticated;
grant execute on function public.sispro_institutional_context(text) to authenticated;

-- Preserve the linked person's own professional record without overwriting a canonical one.
with linked as (
 select m.user_id,m.id as member_id,m.cabinet_id,m.role_id,i.id as institution_id,
 count(*) over(partition by m.user_id) as matches
 from public.sispro_members m
 join public.sispro_institutions i on i.id=m.institution_id and i.active and i.is_test
 join public.sispro_roles r on r.id=m.role_id and r.institution_id=i.id and r.active
 join public.sispro_profiles p on p.user_id=m.user_id and p.active and p.platform_role='ceo'
 join public.sispro_test_pgm_workspaces w on w.user_id=m.user_id and w.active
 where m.active and (select count(*) from public.sispro_institutions where active and is_test)=1 and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active))
)
insert into sispro_private.professional_profile(context_key,owner_uid,profile,revision,updated_at)
select 'standard:'||l.user_id::text||':'||l.member_id::text||':'||l.institution_id::text||':'||coalesce(l.cabinet_id::text,'')||':'||l.role_id::text,
 p.owner_uid,p.profile,p.revision,p.updated_at
from linked l join sispro_private.professional_profile p on p.owner_uid=l.user_id and p.context_key='pgm:'||l.user_id::text||'::::'
where l.matches=1
on conflict (context_key) do nothing;

create or replace function sispro_private.professional_call(mode_arg text,action_arg text,entry_arg jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); iid uuid; cid uuid; mid uuid; rid uuid; scope jsonb; pl integer; pr integer; ctx text; profile_row sispro_private.professional_profile%rowtype; grants sispro_private.judicial_grants%rowtype; p jsonb; v text;
begin
 if uid is null or not sispro_private.session_valid() then raise exception 'Access denied' using errcode='42501';end if;
 scope:=sispro_private.institutional_context_for_mode(mode_arg);
 mid:=(scope->>'memberId')::uuid; iid:=(scope->>'institutionId')::uuid;
 cid:=(scope->>'cabinetId')::uuid; rid:=(scope->>'roleId')::uuid;
 pl:=coalesce((scope->'levels'->>'processos')::int,0);
 pr:=coalesce((scope->'levels'->>'prazos')::int,0);
 if pl<1 or pr<1 then raise exception 'Access denied' using errcode='42501';end if;
 ctx:='standard:'||uid::text||':'||coalesce(mid::text,'')||':'||coalesce(iid::text,'')||':'||coalesce(cid::text,'')||':'||coalesce(rid::text,'');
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

commit;
