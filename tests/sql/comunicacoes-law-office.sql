begin;
ALTER TABLE public.sispro_cabinets ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT 'Gabinete fictício';
insert into public.sispro_mechanics(id) values('processos'),('prazos'),('autos'),('agenda'),('jurisprudencia'),('usuarios'),('gabinetes'),('setores') on conflict do nothing;
insert into auth.users values ('ae000000-0000-4000-8500-000000000001'),('ae000000-0000-4000-8500-000000000002'),
 ('ae000000-0000-4000-8500-000000000003'),('ae000000-0000-4000-8500-000000000004');
insert into public.sispro_profiles(user_id) select id from auth.users where id::text like 'ae000000-%';
insert into public.sispro_institutions(id,name,acronym,institution_type) values
 ('be000000-0000-4000-8500-000000000001','Escritório fictício','ESC','escritorio'),
 ('be000000-0000-4000-8500-000000000002','Procuradoria fictícia','PGM','municipal');
do $$
declare
 i uuid:='be000000-0000-4000-8500-000000000001'; j uuid:='be000000-0000-4000-8500-000000000002';
 a uuid:='ae000000-0000-4000-8500-000000000001'; b uuid:='ae000000-0000-4000-8500-000000000002';
 c uuid:='ae000000-0000-4000-8500-000000000003'; d uuid:='ae000000-0000-4000-8500-000000000004';
 cab uuid; titular uuid; assessor uuid; trainee uuid; access jsonb;
begin
 select id into strict cab from public.sispro_cabinets where institution_id=i and name='Equipe do escritório';
 select id into strict titular from public.sispro_roles where institution_id=i and name='PGM';
 select id into strict assessor from public.sispro_roles where institution_id=i and name='Assessor';
 select id into strict trainee from public.sispro_roles where institution_id=i and name='Estagiário';
 if (select count(*) from public.sispro_roles where institution_id=i)<>3
    or (select count(*) from public.sispro_roles where institution_id=j)<>5
    or not exists(select 1 from sispro_private.mni_cabinet_vaults where institution=i and cabinet=cab)
    or exists(select 1 from sispro_private.mni_vault_credentials where institution=i)
  then raise exception 'Incorreta provisionação de cargos e cofre';end if;
 begin insert into public.sispro_members(user_id,institution_id,role_id,cabinet_id) values(b,i,assessor,cab);
  raise exception 'Team without titular allowed'; exception when check_violation then null;end;
 insert into public.sispro_members(user_id,institution_id,role_id,cabinet_id) values
   (a,i,titular,cab),(b,i,assessor,cab),(c,i,trainee,cab);
 begin insert into public.sispro_members(user_id,institution_id,role_id,cabinet_id) values(d,i,titular,cab);
  raise exception 'Duplicate titular';exception when check_violation then null;end;
 begin insert into public.sispro_roles(institution_id,name) values(i,'Distribuidor');
  raise exception 'Extra distribution role allowed';exception when check_violation then null;end;
 begin update public.sispro_institutions set institution_type='escritorio' where id=j;
  raise exception 'Legacy type changed';exception when invalid_parameter_value then null;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 access:=public.sispro_communication_v3('standard','access','{}');
 if not exists(select 1 from jsonb_array_elements(access->'triageInstitutions') x where x->>'id'=i::text)
   or exists(select 1 from jsonb_array_elements(access->'triageInstitutions') x where x->>'id'=j::text)
   or sispro_private.is_ceo() or public.sispro_office_identity_v1()->>'role' is distinct from 'Titular do escritório'
   or exists(select 1 from jsonb_each_text(sispro_private.institutional_context_for_mode('standard')->'levels') x where x.value<>'3')
  then raise exception 'Titular must operate and distribute only in own office: %',access;end if;
 if (select count(*) from jsonb_each(sispro_private.institutional_context_for_mode('standard')->'levels'))<>8 then
  raise exception 'Full default office access missing';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 access:=public.sispro_communication_v3('standard','access','{}');
 if jsonb_array_length(access->'triageInstitutions')<>0 or sispro_private.mechanic_level('prazos')<>2
  or sispro_private.mechanic_level('usuarios')<>0 or public.sispro_office_identity_v1()->>'role' is distinct from 'Assessor'
 then raise exception 'Assessor role mismatch: %',access;end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 if sispro_private.mechanic_level('prazos')<>1 or public.sispro_office_identity_v1()->>'role' is distinct from 'Estagiário'
  then raise exception 'Estagiário gained excessive permissions';end if;
end $$;
rollback;
