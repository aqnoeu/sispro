-- Definition of existing authorization helper, captured from read-only pg_get_functiondef; test fixture only.
CREATE OR REPLACE FUNCTION sispro_private.mechanic_level(m text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select case when not sispro_private.is_active() then 0 when sispro_private.is_ceo() then 3 else coalesce((select max(p.access_level) from public.sispro_members u join public.sispro_roles r on r.id=u.role_id and r.active and r.institution_id is not distinct from u.institution_id join public.sispro_permissions p on p.role_id=r.id and p.mechanic_id=m where u.user_id=auth.uid() and u.active and (u.institution_id is null or exists(select 1 from public.sispro_institutions i join public.sispro_institution_mechanics im on im.institution_id=i.id where i.id=u.institution_id and i.active and im.mechanic_id=m and im.enabled))),0) end $function$;
revoke all on function sispro_private.mechanic_level(text) from public,anon;
grant execute on function sispro_private.mechanic_level(text) to authenticated;
