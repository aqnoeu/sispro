create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema sispro_private;
grant usage on schema auth,sispro_private to authenticated;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create table public.sispro_profiles(user_id uuid primary key,display_name text,role text,platform_role text,active boolean);
create table public.sispro_institutions(id uuid primary key,active boolean);
create table public.sispro_cabinets(id uuid primary key,institution_id uuid,name text,active boolean);
create table public.sispro_members(user_id uuid,institution_id uuid,active boolean);
create table public.sispro_workspaces(user_id uuid primary key,data jsonb not null);
create table public.sispro_test_pgm_workspaces(user_id uuid primary key,data jsonb not null,active boolean);
create function sispro_private.session_valid() returns boolean language sql stable as $$
 select coalesce((auth.jwt()->>'active')::boolean,false)
$$;
create function sispro_private.is_ceo() returns boolean language sql stable as $$
 select auth.uid()='00000000-0000-0000-0000-000000000003'
$$;
create function sispro_private.mechanic_level(m text) returns integer language sql stable as $$
 select case when m='processos' then 1 when m='autos' then coalesce((auth.jwt()->>'autos')::int,0) else 0 end
$$;
create function sispro_private.institutional_context_for_mode(mode_arg text) returns jsonb language plpgsql stable as $$
declare institution uuid;
begin
 if (mode_arg='pgm') is distinct from sispro_private.is_ceo() then raise exception 'Access denied' using errcode='42501';end if;
 select m.institution_id into strict institution from public.sispro_members m where m.user_id=auth.uid() and m.active;
 return jsonb_build_object('institutionId',institution,'institutionName','Exemplo','roleName','Procurador Municipal',
 'cabinetId','00000000-0000-0000-0000-000000000021','levels',jsonb_build_object('processos',1,'autos',sispro_private.mechanic_level('autos')));
end $$;
insert into public.sispro_profiles values
 ('00000000-0000-0000-0000-000000000001','Ana Fictícia','user',null,true),
 ('00000000-0000-0000-0000-000000000002','Otávio Fictício','user',null,true),
 ('00000000-0000-0000-0000-000000000003','PGM Fictício','admin','ceo',true);
insert into public.sispro_institutions values ('00000000-0000-0000-0000-000000000011',true),('00000000-0000-0000-0000-000000000012',true);
insert into public.sispro_cabinets values
 ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000011','Gabinete Exemplo',true);
insert into public.sispro_members values
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',true),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000012',true),
 ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000011',true);
insert into public.sispro_workspaces values
 ('00000000-0000-0000-0000-000000000001','{"processos":{"caso":{"numero":"001","ownerName":"ANA FICTICIA"},"vedado":{"numero":"002","ownerName":"Outra pessoa"}},"prazos":{}}'),
 ('00000000-0000-0000-0000-000000000002','{"processos":{"caso":{"numero":"001","ownerUid":"00000000-0000-0000-0000-000000000002"}}}');
insert into public.sispro_test_pgm_workspaces values
 ('00000000-0000-0000-0000-000000000003','{"processos":{"caso":{"numero":"001","setorId":"00000000-0000-0000-0000-000000000021"}}}',true);
