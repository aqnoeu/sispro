-- Candidate only. Apply only after compatible web build and complete endpoint review.
begin;
create table if not exists sispro_private.mfa_policy(
 scope text primary key check(scope='administration' or scope ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 required boolean not null default false,
 changed_by uuid not null,
 changed_at timestamptz not null default now()
);
alter table sispro_private.mfa_policy enable row level security;
revoke all on sispro_private.mfa_policy from public,anon,authenticated;
create or replace function sispro_private.mfa_base_session_valid() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not coalesce(auth.jwt()->>'is_anonymous'='true',false) and exists(
 select 1 from auth.sessions s join public.sispro_profiles p on p.user_id=s.user_id
 where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id' and p.active and (s.not_after is null or s.not_after>now())
 and (p.sessions_revoked_before is null or s.created_at>p.sessions_revoked_before)
 -- A signed AAL2 token may outlive a deleted factor. Recheck its live session binding.
 and (auth.jwt()->>'aal' is distinct from 'aal2' or (
  s.aal='aal2' and exists(select 1 from auth.mfa_factors f where f.id=s.factor_id and f.user_id=s.user_id and f.status='verified')
 )))
$$;
create or replace function sispro_private.mfa_required() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from sispro_private.mfa_policy p where p.required and (
 (p.scope='administration' and (exists(select 1 from public.sispro_profiles a where a.user_id=auth.uid() and a.active and a.role='admin' and a.platform_role='ceo')
 or exists(select 1 from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id is null where m.user_id=auth.uid() and m.active and m.institution_id is null)))
 or exists(select 1 from public.sispro_members m join public.sispro_institutions i on i.id=m.institution_id and i.active join public.sispro_roles r on r.id=m.role_id and r.institution_id=i.id and r.active where m.user_id=auth.uid() and m.active and p.scope=i.id::text)))
$$;
create or replace function sispro_private.session_valid() returns boolean language sql stable security definer set search_path='' as $$
 select sispro_private.mfa_base_session_valid() and (not sispro_private.mfa_required() or coalesce(auth.jwt()->>'aal'='aal2',false))
$$;
-- AAL1 bootstrap can learn only its own requirement, never any institutional data.
create or replace function sispro_private.mfa_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not sispro_private.mfa_base_session_valid() then raise exception 'Access denied' using errcode='42501';end if;
 return jsonb_build_object('required',sispro_private.mfa_required(),'aal2',coalesce(auth.jwt()->>'aal'='aal2',false));
end $$;
create or replace function sispro_private.mfa_policy_call(action_arg text,scope_arg text,required_arg boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not sispro_private.session_valid() or not sispro_private.is_ceo() then raise exception 'Access denied' using errcode='42501';end if;
 if action_arg='set' then
  if not coalesce(auth.jwt()->>'aal'='aal2',false) then raise exception 'MFA required' using errcode='42501';end if;
  if required_arg is null or scope_arg is null or (scope_arg<>'administration' and not exists(select 1 from public.sispro_institutions where id::text=scope_arg and active)) then raise exception 'Invalid scope' using errcode='22023';end if;
  insert into sispro_private.mfa_policy(scope,required,changed_by) values(scope_arg,required_arg,auth.uid())
   on conflict(scope) do update set required=excluded.required,changed_by=excluded.changed_by,changed_at=now();
 elsif action_arg is distinct from 'list' or scope_arg is not null or required_arg is not null then raise exception 'Invalid action' using errcode='22023';
 end if;
 return jsonb_build_object('administration',coalesce((select required from sispro_private.mfa_policy where scope='administration'),false),
 'institutions',coalesce((select jsonb_object_agg(p.scope,p.required) from sispro_private.mfa_policy p join public.sispro_institutions i on i.id::text=p.scope),'{}'::jsonb),
 'aal2',coalesce(auth.jwt()->>'aal'='aal2',false));
end $$;
create or replace function public.sispro_mfa_status() returns jsonb language sql security invoker set search_path='' as $$select sispro_private.mfa_status()$$;
create or replace function public.sispro_mfa_policy(action_arg text,scope_arg text,required_arg boolean) returns jsonb language sql security invoker set search_path='' as $$select sispro_private.mfa_policy_call(action_arg,scope_arg,required_arg)$$;
revoke all on function sispro_private.mfa_base_session_valid(),sispro_private.mfa_required(),sispro_private.mfa_status(),sispro_private.mfa_policy_call(text,text,boolean),public.sispro_mfa_status(),public.sispro_mfa_policy(text,text,boolean),sispro_private.session_valid() from public,anon,authenticated;
grant execute on function sispro_private.mfa_status(),sispro_private.mfa_policy_call(text,text,boolean),public.sispro_mfa_status(),public.sispro_mfa_policy(text,text,boolean),sispro_private.session_valid() to authenticated;
-- Restrictive guards complement existing RLS; service-role routes must still verify the user's JWT.
do $$declare t text;begin
 foreach t in array array['sispro_profiles','sispro_workspaces','sispro_test_pgm_workspaces','sispro_institutions','sispro_roles','sispro_sectors','sispro_cabinets','sispro_members','sispro_mechanics','sispro_permissions','sispro_institution_mechanics'] loop
  if to_regclass('public.'||t) is not null then
   execute format('drop policy if exists sispro_mfa_guard on public.%I',t);
   execute format('create policy sispro_mfa_guard on public.%I as restrictive for all to authenticated using ((select sispro_private.session_valid())) with check ((select sispro_private.session_valid()))',t);
  end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
