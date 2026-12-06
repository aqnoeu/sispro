-- Credenciais de conexão apenas. Lançamentos e índice de competências ficam no Drive.
create table if not exists sispro_private.institution_drive_connection (
 institution_id uuid primary key references public.sispro_institutions(id) on delete restrict,
 secret_id uuid not null unique references vault.secrets(id),
 revision bigint not null default 1
);
alter table sispro_private.institution_drive_connection enable row level security;
revoke all on sispro_private.institution_drive_connection from public,anon,authenticated;
create or replace function sispro_private.institution_drive_read(target_institution uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',c.revision,'value',v.decrypted_secret::jsonb)
 from sispro_private.institution_drive_connection c join vault.decrypted_secrets v on v.id=c.secret_id
 join public.sispro_institutions i on i.id=c.institution_id and i.active and (not i.is_test or exists(select 1 from sispro_private.productivity_test_drive_binding b where b.institution_id=i.id))
 where c.institution_id=target_institution
$$;
create or replace function sispro_private.institution_drive_write(target_institution uuid,expected_revision bigint,new_value jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare current_row sispro_private.institution_drive_connection%rowtype; sid uuid;
begin
 if new_value is null or jsonb_typeof(new_value)<>'object' or length(new_value::text)>16000 or
    not exists(select 1 from public.sispro_institutions i where i.id=target_institution and i.active and not i.is_test) then
   raise exception 'Invalid value' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('institution-drive:'||target_institution::text,0));
 select * into current_row from sispro_private.institution_drive_connection where institution_id=target_institution for update;
 if current_row.revision is distinct from expected_revision then raise sqlstate 'PT409' using message='Revision conflict';end if;
 if current_row.revision is null then
  sid:=vault.create_secret(new_value::text);
  insert into sispro_private.institution_drive_connection(institution_id,secret_id) values(target_institution,sid);
  return 1;
 end if;
 perform vault.update_secret(current_row.secret_id,new_value::text);
 update sispro_private.institution_drive_connection set revision=revision+1 where institution_id=target_institution;
 return current_row.revision+1;
end $$;
create or replace function public.sispro_institution_drive_read(target_institution uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select sispro_private.institution_drive_read(target_institution)
$$;
create or replace function public.sispro_institution_drive_write(target_institution uuid,expected_revision bigint,new_value jsonb) returns bigint
language sql security invoker set search_path='' as $$
 select sispro_private.institution_drive_write(target_institution,expected_revision,new_value)
$$;
revoke all on function sispro_private.institution_drive_read(uuid),sispro_private.institution_drive_write(uuid,bigint,jsonb),
 public.sispro_institution_drive_read(uuid),public.sispro_institution_drive_write(uuid,bigint,jsonb) from public,anon,authenticated;
grant usage on schema sispro_private to service_role;
grant execute on function sispro_private.institution_drive_read(uuid),sispro_private.institution_drive_write(uuid,bigint,jsonb),
 public.sispro_institution_drive_read(uuid),public.sispro_institution_drive_write(uuid,bigint,jsonb) to service_role;
