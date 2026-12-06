-- Fixture only: minimal Vault interface, no real secret, no hosted migration.
create role service_role nologin;
create schema vault;
create table vault.secrets(id uuid primary key default gen_random_uuid(), secret text not null);
create view vault.decrypted_secrets as select id,secret as decrypted_secret from vault.secrets;
create function vault.create_secret(value text) returns uuid language sql as $$
 insert into vault.secrets(secret) values(value) returning id
$$;
create function vault.update_secret(target uuid,value text) returns void language sql as $$
 update vault.secrets set secret=value where id=target
$$;

-- Synthetic legacy credential only; cannot invoke any provider in PostgreSQL.
create function public.sispro_drive_test_secret_read(target_user uuid) returns jsonb language sql as $$
 select jsonb_build_object('revision',1,'value',jsonb_build_object('client_id','fixture.apps.googleusercontent.com','refresh_token','only-fixture'))
$$;
revoke all on function public.sispro_drive_test_secret_read(uuid) from public,anon,authenticated;
grant execute on function public.sispro_drive_test_secret_read(uuid) to service_role;
