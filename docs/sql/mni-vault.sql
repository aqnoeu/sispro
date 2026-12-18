-- Provisionação vazia e selos MNI privados. Nenhuma chamada externa, conta ou ativação.
begin;
create unique index sispro_cabinets_mni_institution_id_idx on public.sispro_cabinets(institution_id,id);
create table sispro_private.mni_institution_vaults (
 institution uuid primary key references public.sispro_institutions(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table sispro_private.mni_cabinet_vaults (
 institution uuid not null references sispro_private.mni_institution_vaults(institution) on delete cascade,
 cabinet uuid not null,
 created_at timestamptz not null default now(),
 primary key(institution,cabinet),
 foreign key(institution,cabinet) references public.sispro_cabinets(institution_id,id) on delete cascade
);
create table sispro_private.mni_vault_credentials (
 id uuid primary key default gen_random_uuid(),
 institution uuid not null references sispro_private.mni_institution_vaults(institution) on delete cascade,
 cabinet uuid,
 owner_uid uuid not null references auth.users(id) on delete cascade,
 court text not null check(court='TJES'),
 degree text not null check(degree in ('1','2')),
 operation text not null check(operation='consultarAvisosPendentes'),
 revision uuid not null default gen_random_uuid(),
 sealed text not null check(octet_length(sealed) between 52 and 8192 and sealed ~ '^v1[.][A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]+$'),
 verified_at timestamptz not null,
 unique nulls not distinct(institution,cabinet,owner_uid,court,degree,operation),
 foreign key(institution,cabinet) references sispro_private.mni_cabinet_vaults(institution,cabinet) on delete cascade
);
create index mni_vault_credentials_owner_idx on sispro_private.mni_vault_credentials(owner_uid);
alter table sispro_private.mni_institution_vaults enable row level security;
alter table sispro_private.mni_cabinet_vaults enable row level security;
alter table sispro_private.mni_vault_credentials enable row level security;
revoke all on sispro_private.mni_institution_vaults,sispro_private.mni_cabinet_vaults,sispro_private.mni_vault_credentials from public,anon,authenticated,service_role;

create function sispro_private.provision_mni_vault_scope() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='sispro_institutions' then
  insert into sispro_private.mni_institution_vaults(institution) values(new.id) on conflict do nothing;
 elsif tg_table_name='sispro_cabinets' then
  insert into sispro_private.mni_cabinet_vaults(institution,cabinet) values(new.institution_id,new.id) on conflict do nothing;
 else raise exception 'Invalid provisioning target';
 end if;
 return new;
end $$;
revoke all on function sispro_private.provision_mni_vault_scope() from public,anon,authenticated,service_role;
create trigger provision_mni_institution_vault after insert on public.sispro_institutions
for each row execute function sispro_private.provision_mni_vault_scope();
create trigger provision_mni_cabinet_vault after insert on public.sispro_cabinets
for each row execute function sispro_private.provision_mni_vault_scope();
insert into sispro_private.mni_institution_vaults(institution) select id from public.sispro_institutions on conflict do nothing;
insert into sispro_private.mni_cabinet_vaults(institution,cabinet) select institution_id,id from public.sispro_cabinets on conflict do nothing;
commit;
