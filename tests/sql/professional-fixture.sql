-- Isolated PostgreSQL CI only. No connection to Supabase production.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema sispro_private;
grant usage on schema auth,sispro_private,public to authenticated;
create table auth.users(id uuid primary key);
create table public.sispro_profiles(user_id uuid primary key references auth.users,active boolean not null default true,platform_role text);
create table public.sispro_institutions(id uuid primary key default gen_random_uuid(),active boolean not null default true,is_test boolean not null default false);
create table public.sispro_roles(id uuid primary key default gen_random_uuid(),institution_id uuid references public.sispro_institutions,active boolean not null default true);
create table public.sispro_cabinets(id uuid primary key default gen_random_uuid(),institution_id uuid references public.sispro_institutions,active boolean not null default true);
create table public.sispro_members(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users,institution_id uuid references public.sispro_institutions,cabinet_id uuid references public.sispro_cabinets,role_id uuid references public.sispro_roles,active boolean not null default true);
create table public.sispro_permissions(role_id uuid references public.sispro_roles,mechanic_id text,access_level integer);
create table public.sispro_institution_mechanics(institution_id uuid references public.sispro_institutions,mechanic_id text,enabled boolean);
create table public.sispro_test_pgm_workspaces(user_id uuid references auth.users,active boolean);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function sispro_private.session_valid() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.sispro_profiles where user_id=auth.uid() and active) $$;
create function sispro_private.is_ceo() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.sispro_profiles where user_id=auth.uid() and active and platform_role='ceo') $$;
