-- Only for the disposable PostgreSQL service in the MFA Auth integration job.
create role anon nologin;
create role authenticated nologin;
create role authenticator login password 'fixture-rest' noinherit;
grant anon, authenticated to authenticator;
create schema auth;
create schema sispro_private;
create function auth.jwt() returns jsonb language sql stable set search_path='' as $$
 select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable set search_path='' as $$
 select (auth.jwt()->>'sub')::uuid
$$;
grant usage on schema auth,sispro_private to authenticated;
create table public.sispro_profiles (user_id uuid primary key, display_name text, role text,
 platform_role text, active boolean, sessions_revoked_before timestamptz);
create table public.sispro_institutions (id uuid primary key,active boolean);
create table public.sispro_roles (id uuid primary key,institution_id uuid,active boolean);
create table public.sispro_members (user_id uuid,institution_id uuid,role_id uuid,active boolean);
create table public.sispro_test_pgm_workspaces (user_id uuid,active boolean);
grant select on public.sispro_profiles, public.sispro_test_pgm_workspaces to authenticated;
alter table public.sispro_profiles enable row level security;
alter table public.sispro_test_pgm_workspaces enable row level security;
create policy own_profile on public.sispro_profiles to authenticated using (user_id=auth.uid());
create policy own_test_workspace on public.sispro_test_pgm_workspaces to authenticated using (user_id=auth.uid());
create function sispro_private.session_valid() returns boolean language sql stable as $$select true$$;
create function sispro_private.is_ceo() returns boolean language sql stable security definer set search_path='' as $$
 select sispro_private.session_valid() and exists (select 1 from public.sispro_profiles
 where user_id=auth.uid() and active and role='admin' and platform_role='ceo')
$$;
create function public.sispro_read_workspace() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('levels',jsonb_build_object())
$$;
revoke all on function public.sispro_read_workspace() from public;
grant execute on function public.sispro_read_workspace() to authenticated;
insert into public.sispro_institutions values ('00000000-0000-0000-0000-000000000011',true), ('00000000-0000-0000-0000-000000000012',true);
insert into public.sispro_roles values ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000011',true), ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000012',true);
