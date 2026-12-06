-- Explicit metadata-only binding. Only an administrator can populate this table.
-- Apply before updated context SQL. Do not assign an owner by email or by unordered LIMIT.
create table if not exists sispro_private.productivity_test_drive_binding (
 institution_id uuid primary key references public.sispro_institutions(id) on delete restrict,
 owner_id uuid not null unique references auth.users(id) on delete restrict
);
alter table sispro_private.productivity_test_drive_binding enable row level security;
revoke all on sispro_private.productivity_test_drive_binding from public,anon,authenticated,service_role;

-- Exposed only to the authenticated Edge service role. No browser sees connection credentials.
create or replace function public.sispro_productivity_legacy_drive(target_institution uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select public.sispro_drive_test_secret_read(b.owner_id) || jsonb_build_object('ownerId',b.owner_id)
 from sispro_private.productivity_test_drive_binding b
 join public.sispro_institutions i on i.id=b.institution_id and i.is_test and i.active
 join public.sispro_profiles p on p.user_id=b.owner_id and p.active and p.role='admin' and p.platform_role='ceo'
 join public.sispro_test_pgm_workspaces w on w.user_id=b.owner_id and w.active
 where b.institution_id=target_institution and exists (
   select 1 from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.institution_id=m.institution_id and r.active
   where m.user_id=b.owner_id and m.institution_id=b.institution_id and m.active
 )
$$;
revoke all on function public.sispro_productivity_legacy_drive(uuid) from public,anon,authenticated,service_role;
grant execute on function public.sispro_productivity_legacy_drive(uuid) to service_role;
