-- Isolated CI metadata only (no Drive tokens or connection).
alter table public.sispro_institutions add column acronym text not null default 'PGM';
create table sispro_private.productivity_test_drive_binding (
 institution_id uuid primary key references public.sispro_institutions(id),
 owner_id uuid unique not null references auth.users(id)
);
