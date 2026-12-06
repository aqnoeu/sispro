alter table public.sispro_profiles add column display_name text not null default 'Pessoa fictícia';
create table public.sispro_mechanics(id text primary key);
create table public.sispro_workspaces(user_id uuid primary key references auth.users,data jsonb not null,revision bigint not null);
create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
create function sispro_private.mechanic_level(m text) returns integer language sql stable as $$select 2$$;
create function sispro_private.collection_mechanic(k text) returns text language sql stable as $$select k$$;
create function sispro_private.is_active() returns boolean language sql stable as $$select sispro_private.session_valid()$$;
alter table public.sispro_institutions add column name text not null default 'Instituição fictícia';

alter table public.sispro_roles add column name text not null default 'Cargo fictício';
alter table public.sispro_test_pgm_workspaces add column data jsonb not null default '{}';
alter table public.sispro_test_pgm_workspaces add column revision bigint not null default 0;
