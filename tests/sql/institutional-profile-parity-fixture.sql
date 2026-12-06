-- Isolated CI only.
alter table public.sispro_test_pgm_workspaces add column if not exists data jsonb not null default '{}'::jsonb;
alter table public.sispro_test_pgm_workspaces add column if not exists revision bigint not null default 1;
create function sispro_private.collection_mechanic(k text) returns text language sql immutable as $$ select case when k in ('processos','prazos','agenda') then k else null end $$;
alter table public.sispro_profiles add column if not exists display_name text not null default 'Pessoa fictícia';
alter table public.sispro_cabinets add constraint institutional_fixture_cabinet_institution_key unique(institution_id,id);
alter table public.sispro_institutions add column if not exists name text not null default 'Instituição fictícia';
alter table public.sispro_institutions add column if not exists acronym text not null default 'PGM';
alter table public.sispro_roles add column if not exists name text not null default 'Procurador';
insert into auth.users(id) values ('ffffffff-0000-4000-8000-000000000001'),('ffffffff-0000-4000-8000-000000000002');
insert into public.sispro_profiles(user_id,platform_role) values ('ffffffff-0000-4000-8000-000000000001','ceo'),('ffffffff-0000-4000-8000-000000000002',null);
insert into public.sispro_test_pgm_workspaces(user_id,active) values ('ffffffff-0000-4000-8000-000000000001',true);
insert into public.sispro_institutions(id,name,is_test) values ('ffffffff-0000-4000-8000-000000000101','Procuradoria de Teste fictícia',true),('ffffffff-0000-4000-8000-000000000102','Outra instituição fictícia',false);
insert into public.sispro_roles(id,institution_id) values ('ffffffff-0000-4000-8000-000000000201','ffffffff-0000-4000-8000-000000000101'),('ffffffff-0000-4000-8000-000000000202','ffffffff-0000-4000-8000-000000000102');
insert into public.sispro_members(id,user_id,institution_id,role_id) values ('ffffffff-0000-4000-8000-000000000301','ffffffff-0000-4000-8000-000000000001','ffffffff-0000-4000-8000-000000000101','ffffffff-0000-4000-8000-000000000201'),('ffffffff-0000-4000-8000-000000000302','ffffffff-0000-4000-8000-000000000002','ffffffff-0000-4000-8000-000000000101','ffffffff-0000-4000-8000-000000000201');
insert into public.sispro_institution_mechanics select 'ffffffff-0000-4000-8000-000000000101',m,true from unnest(array['processos','prazos']) m;
insert into public.sispro_permissions select 'ffffffff-0000-4000-8000-000000000201',m,2 from unnest(array['processos','prazos']) m;
insert into sispro_private.professional_profile(context_key,owner_uid,profile)
values ('pgm:ffffffff-0000-4000-8000-000000000001::::','ffffffff-0000-4000-8000-000000000001','{"name":"Ana Fictícia","oab":"123"}');
