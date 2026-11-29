-- Isolated CI fixture: no Supabase project or credentials.
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth to anon,authenticated;
create table auth.users(id uuid primary key,email text,created_at timestamptz,is_sso_user boolean,is_anonymous boolean,encrypted_password text);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users,created_at timestamptz,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
