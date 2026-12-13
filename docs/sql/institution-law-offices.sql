-- Existing institutions retain their type, access and data. The type is selected on creation.
begin;
alter table public.sispro_institutions drop constraint if exists sispro_institutions_institution_type_check;
alter table public.sispro_institutions add constraint sispro_institutions_institution_type_check
 check(institution_type in ('municipal','estadual','outra','escritorio'));

create function sispro_private.keep_office_type() returns trigger language plpgsql set search_path='' as $$
begin
 if (old.institution_type is not distinct from 'escritorio') is distinct from (new.institution_type is not distinct from 'escritorio')
 then raise exception 'O tipo Escritório deve ser escolhido no cadastro da instituição.' using errcode='22023';end if;
 return new;
end $$;
revoke all on function sispro_private.keep_office_type() from public,anon,authenticated;
create trigger sispro_keep_office_type before update of institution_type on public.sispro_institutions
for each row execute function sispro_private.keep_office_type();

-- PGM remains the permission role; the office UI shows Titular do escritório.
create or replace function sispro_private.seed_institution_roles() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.institution_type is distinct from 'escritorio' then
  insert into public.sispro_roles(institution_id,name)
   select new.id,v.name from (values ('PGM'),('Assessor do PGM'),('Procurador'),('Assessor'),('Estagiário')) v(name)
   on conflict do nothing;
 else
  insert into public.sispro_roles(institution_id,name)
   select new.id,v.name from (values ('PGM'),('Assessor'),('Estagiário')) v(name) on conflict do nothing;
  insert into public.sispro_cabinets(institution_id,name,active) values(new.id,'Equipe do escritório',true);
  insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled)
   select new.id,id,true from public.sispro_mechanics;
  insert into public.sispro_permissions(role_id,mechanic_id,access_level)
   select r.id,m.id,case when r.name='PGM' then 3 when r.name='Assessor' and m.id='prazos' then 2 else 1 end
    from public.sispro_roles r cross join public.sispro_mechanics m
    where r.institution_id=new.id and (r.name='PGM' or m.id in ('processos','autos','prazos','agenda','jurisprudencia'));
 end if;
 return new;
end $$;

drop trigger if exists sispro_seed_institution_roles on public.sispro_institutions;
create trigger sispro_seed_institution_roles after insert on public.sispro_institutions
for each row execute function sispro_private.seed_institution_roles();
revoke all on function sispro_private.seed_institution_roles() from public,anon,authenticated;

create function sispro_private.check_office_member() returns trigger
language plpgsql security definer set search_path='' as $$
declare kind text; selected_role text;
begin
 select institution_type into kind from public.sispro_institutions where id=new.institution_id;
 if kind is distinct from 'escritorio' then return new;end if;
 -- Serialize appointments for one institution, including concurrent initial registrations.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('sispro-office:'||new.institution_id::text,0));
 select r.name into selected_role from public.sispro_roles r
  where r.id=new.role_id and r.institution_id=new.institution_id and r.active;
 if selected_role is null or selected_role not in ('PGM','Assessor','Estagiário')
 then raise exception 'O escritório admite apenas titular, assessor e estagiário.' using errcode='23514';end if;
 if not exists(select 1 from public.sispro_cabinets c where c.id=new.cabinet_id and c.institution_id=new.institution_id
   and c.name='Equipe do escritório' and c.active)
 then raise exception 'Vincule o perfil à equipe deste escritório.' using errcode='23514';end if;
 if not new.active then return new;end if;
 if selected_role='PGM' then
  if exists(select 1 from public.sispro_members m join public.sispro_roles r on r.id=m.role_id
   where m.institution_id=new.institution_id and m.id is distinct from new.id and m.active and r.name='PGM')
  then raise exception 'Já existe um titular ativo no escritório.' using errcode='23514';end if;
 elsif not exists(select 1 from public.sispro_members m join public.sispro_roles r on r.id=m.role_id
    where m.institution_id=new.institution_id and m.id is distinct from new.id and m.active and r.active and r.name='PGM')
 then raise exception 'Cadastre primeiro o titular do escritório.' using errcode='23514';end if;
 return new;
end $$;
revoke all on function sispro_private.check_office_member() from public,anon,authenticated;
create trigger sispro_office_member_guard before insert or update of active,role_id,institution_id,cabinet_id on public.sispro_members
for each row execute function sispro_private.check_office_member();

-- A role cannot be silently renamed to grant distributor or platform privileges.
create function sispro_private.keep_office_roles() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.institution_id is not null and exists(select 1 from public.sispro_institutions i
    where i.id=new.institution_id and i.institution_type='escritorio') and new.name not in ('PGM','Assessor','Estagiário')
 then raise exception 'Cargo não previsto para escritório.' using errcode='23514';end if;
 if tg_op='UPDATE' then
  if exists(select 1 from public.sispro_institutions i where i.id=old.institution_id and i.institution_type='escritorio')
   and (old.name,old.institution_id) is distinct from (new.name,new.institution_id)
  then raise exception 'O cargo do escritório não pode mudar de tipo ou instituição.' using errcode='23514';end if;
 end if;
 return new;
end $$;
revoke all on function sispro_private.keep_office_roles() from public,anon,authenticated;
create trigger sispro_keep_office_roles before insert or update of name,institution_id on public.sispro_roles
for each row execute function sispro_private.keep_office_roles();

-- Metadata for the signed-in member only. Does not change the underlying role or session mode.
create function public.sispro_office_identity_v1() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c jsonb; name_ text;
begin
 if auth.uid() is null or not sispro_private.session_valid() or sispro_private.is_ceo() then return null;end if;
 begin c:=sispro_private.institutional_context_for_mode('standard');exception when insufficient_privilege then return null;end;
 select i.name into name_ from public.sispro_institutions i where i.id=(c->>'institutionId')::uuid and i.active and i.institution_type='escritorio';
 if not found then return null;end if;
 return jsonb_build_object('name',name_,'role',case c->>'roleName' when 'PGM' then 'Titular do escritório'
 when 'Assessor' then 'Assessor' when 'Estagiário' then 'Estagiário' end);
end $$;
revoke all on function public.sispro_office_identity_v1() from public,anon,authenticated;
grant execute on function public.sispro_office_identity_v1() to authenticated;
commit;
