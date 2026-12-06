-- Broker release is opt-in. Use a transaction on an administrative, existing Vault connection.
begin;
do $$
begin
  if not exists(select 1 from vault.secrets where name='sispro_drive_broker_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'sispro_drive_broker_secret','Shared server-only key for the official web OAuth broker.');
  end if;
  if not exists(select 1 from vault.secrets where name='sispro_drive_broker_enabled') then
    perform vault.create_secret('false','sispro_drive_broker_enabled','Explicit release switch for the official web OAuth broker.');
  end if;
end;
$$;
create or replace function public.sispro_drive_broker_config() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'secret',(select decrypted_secret from vault.decrypted_secrets where name='sispro_drive_broker_secret'),
    'enabled',coalesce((select decrypted_secret='true' from vault.decrypted_secrets where name='sispro_drive_broker_enabled'),false))
$$;
revoke all on function public.sispro_drive_broker_config() from public, anon, authenticated, service_role;
grant execute on function public.sispro_drive_broker_config() to service_role;
commit;
