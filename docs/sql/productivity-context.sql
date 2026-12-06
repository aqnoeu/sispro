-- Candidata não provisionada. A autorização é derivada do JWT ativo, sem argumentos de lotação.
-- Valide apenas no banco fictício do CI até haver autorização de migração.
create or replace function sispro_private.productivity_context_for_mode(target_mode text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); member_id uuid; institution_id_value uuid; cabinet_id_value uuid;
        role_id_value uuid; role_name_value text; matches integer; access_level_value integer; is_leadership boolean; test_institution boolean;
begin
 if actor is null or not sispro_private.session_valid() or target_mode is null or target_mode not in ('standard','pgm') or
    (target_mode='standard' and sispro_private.is_ceo()) or
    (target_mode='pgm' and (not sispro_private.is_ceo() or not exists(
      select 1 from public.sispro_test_pgm_workspaces w where w.user_id=actor and w.active
    ))) then
  raise exception 'Access denied' using errcode='42501';
 end if;
 select count(*) into matches
 from public.sispro_members m
 join public.sispro_roles r on r.id=m.role_id and r.institution_id=m.institution_id and r.active
 join public.sispro_institutions i on i.id=m.institution_id and i.active
 where m.user_id=actor and m.active
   and (target_mode='standard' or (i.is_test and exists(select 1 from sispro_private.productivity_test_drive_binding b where b.institution_id=i.id and b.owner_id=actor)))
   and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
 if matches<>1 then raise exception 'Access denied' using errcode='42501';end if;
 select m.id,i.id,m.cabinet_id,r.id,r.name,i.is_test into strict member_id,institution_id_value,cabinet_id_value,role_id_value,role_name_value,test_institution
 from public.sispro_members m
 join public.sispro_roles r on r.id=m.role_id and r.institution_id=m.institution_id and r.active
 join public.sispro_institutions i on i.id=m.institution_id and i.active
 where m.user_id=actor and m.active
   and (target_mode='standard' or (i.is_test and exists(select 1 from sispro_private.productivity_test_drive_binding b where b.institution_id=i.id and b.owner_id=actor)))
   and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
 select least(coalesce(max(p.access_level) filter(where p.mechanic_id='processos'),0),
              coalesce(max(p.access_level) filter(where p.mechanic_id='prazos'),0))
 into access_level_value
 from public.sispro_permissions p join public.sispro_institution_mechanics im
   on im.institution_id=institution_id_value and im.mechanic_id=p.mechanic_id and im.enabled
 where p.role_id=role_id_value;
 -- Cargos canônicos fixos do catálogo institucional, nunca um texto enviado pelo navegador.
 is_leadership:=role_name_value in ('Procurador-Geral','Assessor do Procurador-Geral','PGM','Assessor do PGM','Assessor do PGE');
 -- Todos os vínculos institucionais ativos têm acesso à tela. A lotação e o cargo
 -- continuam limites de dados, e os níveis existentes continuam limites de escrita.
 access_level_value:=greatest(access_level_value,1);
 return jsonb_build_object('uid',actor,'institutionId',institution_id_value,'cabinetId',cabinet_id_value,
  'level',access_level_value,'testInstitution',coalesce(test_institution,false),'institutionReports',is_leadership,
  'driveAdmin',role_name_value in ('Procurador-Geral','PGM'),
  'activeCabinets',case when is_leadership then coalesce((select jsonb_agg(a.id order by a.id) from public.sispro_cabinets a where a.institution_id=institution_id_value and a.active),'[]'::jsonb) else '[]'::jsonb end,
  'scopeVersion',concat_ws(':',actor,member_id,institution_id_value,coalesce(cabinet_id_value::text,'-'),role_id_value,access_level_value,is_leadership,coalesce(test_institution,false),target_mode));
end;
$$;
revoke all on function sispro_private.productivity_context_for_mode(text) from public,anon,authenticated;
grant execute on function sispro_private.productivity_context_for_mode(text) to authenticated;
create or replace function public.sispro_productivity_context_for_mode(target_mode text) returns jsonb
language sql stable security invoker set search_path='' as $$
 select sispro_private.productivity_context_for_mode(target_mode)
$$;
revoke all on function public.sispro_productivity_context_for_mode(text) from public,anon,authenticated;
grant execute on function public.sispro_productivity_context_for_mode(text) to authenticated;

create or replace function sispro_private.productivity_context() returns jsonb
language sql stable security definer set search_path='' as $$
 select sispro_private.productivity_context_for_mode('standard')
$$;
revoke all on function sispro_private.productivity_context() from public,anon,authenticated;
grant execute on function sispro_private.productivity_context() to authenticated;
create or replace function public.sispro_productivity_context() returns jsonb
language sql stable security invoker set search_path='' as $$
 select sispro_private.productivity_context()
$$;
revoke all on function public.sispro_productivity_context() from public,anon,authenticated;
grant execute on function public.sispro_productivity_context() to authenticated;
