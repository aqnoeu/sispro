-- Additive institutional parity after comunicacoes-acesso.sql. No row or deadline is migrated or seeded.
begin;
create view sispro_private.comms_institution_memberships as
select m.id,m.institution_id as institution,m.user_id as uid,m.role_id,m.cabinet_id,
 lower(btrim(r.name)) as role_name,i.name as institution_name,i.is_test
from public.sispro_members m
join public.sispro_institutions i on i.id=m.institution_id and i.active
join public.sispro_roles r on r.id=m.role_id and r.institution_id=m.institution_id and r.active
join public.sispro_profiles p on p.user_id=m.user_id and p.active
where m.active and (
 p.platform_role is distinct from 'ceo' or (
  i.is_test and (select count(*) from public.sispro_institutions t where t.is_test and t.active)=1
  and exists(select 1 from public.sispro_test_pgm_workspaces w where w.user_id=m.user_id and w.active)
 )
) and (m.cabinet_id is null or exists(
 select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=m.institution_id and c.active));
revoke all on sispro_private.comms_institution_memberships from public,anon,authenticated;

create view sispro_private.comms_institution_leadership as
select m.institution,m.uid from sispro_private.comms_institution_memberships m
where m.role_name in ('pgm','procurador-geral') or (
 m.cabinet_id is not null and exists(select 1 from sispro_private.comms_institution_memberships leader
  where leader.institution=m.institution and leader.cabinet_id=m.cabinet_id
   and leader.role_name in ('pgm','procurador-geral'))
);
revoke all on sispro_private.comms_institution_leadership from public,anon,authenticated;

create or replace view sispro_private.comms_institution_roles as
with candidates as (
 select g.institution,g.uid,g.role,false as restrict_navigation
 from sispro_private.comms_grants g join sispro_private.comms_institution_memberships m using(institution,uid)
 join sispro_private.comms_enabled e using(institution) where g.active and e.active
 union all
 select b.institution,m.uid,'distributor',false
 from sispro_private.comms_distributor_roles b join sispro_private.comms_institution_memberships m using(institution,role_id)
 join sispro_private.comms_enabled e using(institution) where b.active and e.active
 union all
 select m.institution,m.uid,'distributor',false from sispro_private.comms_institution_memberships m
 where role_name='distribuidor'
 union all
 select l.institution,l.uid,'distributor',false from sispro_private.comms_institution_leadership l
 union all
 select m.institution,m.uid,'procurador',false from sispro_private.comms_institution_memberships m
 where role_name in ('pgm','procurador-geral','procurador')
)
select institution,uid,role,bool_or(restrict_navigation) as restrict_navigation
from candidates group by institution,uid,role;
revoke all on sispro_private.comms_institution_roles from public,anon,authenticated;

-- Caller must authorize institution before using this private roster. Use the same membership key in every institution.
create function sispro_private.comms_institution_roster(inst uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('institutionId',inst,'procuradores',coalesce((
  select jsonb_agg(jsonb_build_object('id',m.uid,'nome',btrim(p.profile->>'name'),'oab',p.profile->>'oab','uf',p.profile->>'uf',
   'institutionId',inst,'ativo',true) order by m.uid)
  from sispro_private.comms_institution_memberships m
  join sispro_private.comms_institution_roles r on r.institution=m.institution and r.uid=m.uid and r.role='procurador'
  join sispro_private.professional_profile p on p.owner_uid=m.uid and p.context_key=
   'standard:'||m.uid::text||':'||m.id::text||':'||m.institution::text||':'||coalesce(m.cabinet_id::text,'')||':'||m.role_id::text
  where m.institution=inst and btrim(p.profile->>'name')<>'' and p.profile->>'oab' ~ '^[0-9]{1,12}[A-Za-z]?$'
   and p.profile->>'uf' in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO')
 ),'[]'::jsonb))
$$;
revoke all on function sispro_private.comms_institution_roster(uuid) from public,anon,authenticated;

create function public.sispro_communication_v3(mode_arg text, operation text, entry jsonb)returns jsonb language plpgsql security definer set search_path='' as $$
declare uid_arg uuid:=auth.uid(); allowed_institutions uuid[]; is_pgm boolean:=mode_arg='pgm';
 scope_inst uuid; registry jsonb; legacy jsonb; workspace_row jsonb; q sispro_private.comms_items; actor_display text; target_id uuid; target_display text;
 workspace jsonb; deadlines jsonb; existing jsonb; linked text; note text; hist jsonb; who jsonb;
 manual_institution uuid; manual_source text; manual_reference text; manual_process text; manual_kind text; manual_subject text; manual_due date; created_id uuid;
begin
 if not coalesce(sispro_private.session_valid(),false) or uid_arg is null or jsonb_typeof(entry) is distinct from 'object' then
  raise exception 'Comunicação indisponível' using errcode='42501';
 end if;
 if mode_arg is null or not ((mode_arg='standard' and not sispro_private.is_ceo()) or (mode_arg='pgm' and sispro_private.is_ceo())) then
  raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 select coalesce(array_agg(distinct m.institution),'{}') into allowed_institutions
  from sispro_private.comms_institution_memberships m where m.uid=uid_arg;
 if is_pgm and cardinality(allowed_institutions)<>1 then
  raise exception 'Associação institucional da Procuradoria de Teste indisponível' using errcode='42501'; end if;
 registry:=(select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name) order by i.name),'[]')
   from public.sispro_institutions i where i.id=any(allowed_institutions));
 select p.display_name into actor_display from public.sispro_profiles p where p.user_id=uid_arg and p.active;
 if actor_display is null then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if operation='access' then
  if entry <> '{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  select jsonb_build_object('available',cardinality(allowed_institutions)>0,'roles',
    (case when cardinality(allowed_institutions)>0 then '["member"]'::jsonb else '[]'::jsonb end)
    ||coalesce(jsonb_agg(distinct g.role),'[]'::jsonb),'distributorOnly',false,'triageInstitutions',registry)
   into who from sispro_private.comms_institution_roles g where g.uid=uid_arg and g.institution=any(allowed_institutions);
  return who;
 end if;
 if operation='list' then
  if entry <> '{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  with roles as (
   select g.institution,g.role,i.name as institution_name from sispro_private.comms_institution_roles g
   join public.sispro_institutions i on i.id=g.institution
   where g.uid=uid_arg and g.institution=any(allowed_institutions)
  ), recipients as (
   select g.institution,g.uid,p.display_name from sispro_private.comms_institution_roles g
   join roles own on own.institution=g.institution and own.role='distributor'
   join public.sispro_profiles p on p.user_id=g.uid
   where g.role='procurador'
  )
  select jsonb_build_object(
   'available',cardinality(allowed_institutions)>0,'triageInstitutions',registry,
   'roles',(case when cardinality(allowed_institutions)>0 then '["member"]'::jsonb else '[]'::jsonb end)
      ||coalesce((select jsonb_agg(distinct role) from roles),'[]'::jsonb),
   'manualInstitutions',coalesce((select jsonb_agg(jsonb_build_object('id',institution,'name',institution_name) order by institution_name) from roles where role='distributor'),'[]'::jsonb),
   'recipients',coalesce((select jsonb_agg(jsonb_build_object('id',uid,'name',display_name,'institution',institution) order by display_name) from recipients),'[]'::jsonb),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'institution',a.institution,'status',a.status,'process',a.process_number,'type',a.kind,'subject',a.subject,'due',a.due,'origin',a.source,'reference',a.reference,'revision',a.revision,'history',a.history,'viewerRole',roles.role) order by a.due nulls last,a.id)
    from sispro_private.comms_items a join roles on roles.institution=a.institution
    where (roles.role='distributor' and (a.distributor=uid_arg or exists(select 1 from sispro_private.comms_institution_leadership l where l.uid=uid_arg and l.institution=a.institution)) and a.status in ('new','returned'))
       or (roles.role='procurador' and a.assignee=uid_arg and a.status='assigned')),'[]'::jsonb)) into who;
  if is_pgm then
   select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'status',a.status,'process',a.process_number,
     'type',a.kind,'subject',a.subject,'due',a.due,'origin',a.source,'reference',a.reference,'history',a.history,
     'deadlineId',case when a.status='received' then 'communication-test-'||a.id::text else null end)
     order by a.due desc,a.id),'[]') into legacy
    from sispro_private.comms_pgm_test_items a where a.owner=uid_arg;
   who:=who||jsonb_build_object('archivedRows',legacy);
  end if;
  return who;
 end if;
 if operation='triage-roster' then
  if (entry-'institution')<>'{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  scope_inst:=(entry->>'institution')::uuid;
  if not coalesce(scope_inst=any(allowed_institutions),false) then raise exception 'Instituição indisponível' using errcode='42501'; end if;
  return sispro_private.comms_institution_roster(scope_inst);
 end if;
 if operation='register' then
  if octet_length(entry::text)>4096 or exists(select 1 from jsonb_object_keys(entry) k where k not in ('institution','origin','reference','process','type','subject','due'))
    or not (entry ?& array['institution','origin','reference','process','type','subject','due'])
    or exists(select 1 from jsonb_each(entry) a where jsonb_typeof(a.value)<>'string')
  then raise exception 'Dados de cadastro inválidos' using errcode='22023'; end if;
  manual_institution:=(entry->>'institution')::uuid;
  perform 1 from sispro_private.comms_institution_roles g
   where g.institution=manual_institution and g.institution=any(allowed_institutions) and g.uid=uid_arg and g.role='distributor';
  if not found then raise exception 'Cadastro indisponível para este perfil' using errcode='42501'; end if;
  manual_source:=entry->>'origin';
  manual_reference:=lower(btrim(regexp_replace(entry->>'reference','[[:space:]]+',' ','g')));
  manual_process:=btrim(entry->>'process');
  manual_kind:=btrim(entry->>'type');
  manual_subject:=btrim(entry->>'subject');
  if manual_source not in ('oficio','comunicacao-interna','documento-recebido')
     or length(manual_reference) not between 1 and 120
     or manual_process !~ '^([0-9]{7}-[0-9]{2}[.][0-9]{4}[.][0-9][.][0-9]{2}[.][0-9]{4}|[0-9]{20}|[0-9]{1,10}/[0-9]{4})$'
     or length(manual_kind) not between 1 and 100 or length(manual_subject) not between 1 and 300
     or (entry->>'due') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then raise exception 'Dados de cadastro inválidos' using errcode='22023'; end if;
  manual_due:=(entry->>'due')::date;
  -- FK provenance only: the disabled row never grants access by itself.
  insert into sispro_private.comms_enabled(institution,active) values(manual_institution,false) on conflict (institution) do nothing;
  insert into sispro_private.comms_grants(institution,uid,role,active)
   values(manual_institution,uid_arg,'distributor',false)
   on conflict (institution,uid) do nothing;
  insert into sispro_private.comms_items(institution,distributor,process_number,kind,subject,due,source,reference,history)
   values(manual_institution,uid_arg,manual_process,manual_kind,manual_subject,manual_due,manual_source,manual_reference,
     jsonb_build_array(jsonb_build_object('actor',actor_display,'at',now(),'action','Cadastrada manualmente')))
   on conflict on constraint comms_source_reference_unique do nothing returning id into created_id;
  if created_id is not null then return jsonb_build_object('id',created_id,'created',true); end if;
  select * into q from sispro_private.comms_items
   where institution=manual_institution and source=manual_source and reference=manual_reference;
  if not found or q.distributor is distinct from uid_arg or q.process_number is distinct from manual_process
    or q.kind is distinct from manual_kind or q.subject is distinct from manual_subject or q.due is distinct from manual_due
  then raise exception 'Referência indisponível para este cadastro' using errcode='23505'; end if;
  return jsonb_build_object('id',q.id,'created',false);
 end if;
 if operation is null or operation not in ('assign','receive','return','triage') or exists (
  select 1 from jsonb_object_keys(entry) k where k not in ('id','revision',case operation when 'assign' then 'assignee' when 'return' then 'reason' else 'id' end)
 ) then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
 select * into q from sispro_private.comms_items where id=(entry->>'id')::uuid and institution=any(allowed_institutions) for update;
 if not exists(select 1 from sispro_private.comms_institution_roles g
  where g.institution=q.institution and g.uid=uid_arg and (
   (operation in ('assign','triage') and g.role='distributor' and (q.distributor=uid_arg or exists(select 1 from sispro_private.comms_institution_leadership l where l.uid=uid_arg and l.institution=q.institution)) and q.status in ('new','returned')) or
   (operation in ('receive','return') and g.role='procurador' and q.assignee=uid_arg and (q.status='assigned' or operation='receive' and q.status='received'))
  )) then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if operation='receive' and q.status='received' then return jsonb_build_object('deadlineId',q.deadline_id); end if;
 if q.revision is distinct from (entry->>'revision')::bigint then raise exception 'Comunicação alterada' using errcode='40001'; end if;
 if operation='triage' then return sispro_private.comms_institution_roster(q.institution); end if;
 hist:=jsonb_build_object('actor',actor_display,'at',now());
 if operation='assign' then
  target_id:=(entry->>'assignee')::uuid;
  select p.display_name into target_display from sispro_private.comms_institution_roles g
  join public.sispro_profiles p on p.user_id=g.uid
  where g.institution=q.institution and g.uid=target_id and g.role='procurador';
  if not found then raise exception 'Destinatário indisponível' using errcode='42501'; end if;
  insert into sispro_private.comms_grants(institution,uid,role,active)
    values(q.institution,target_id,'procurador',false) on conflict (institution,uid) do nothing;
  update sispro_private.comms_items set assignee=target_id,status='assigned',revision=revision+1,
    history=history||jsonb_build_array(hist||jsonb_build_object('action','Encaminhada','destination',target_display)) where id=q.id;
 elsif operation='return' then
  note:=btrim(coalesce(entry->>'reason',''));
  if length(note) not between 1 and 500 then raise exception 'Informe um motivo válido' using errcode='22023'; end if;
  update sispro_private.comms_items set assignee=null,status='returned',revision=revision+1,
    history=history||jsonb_build_array(hist||jsonb_build_object('action','Devolvida','note',note)) where id=q.id;
 else
  if cardinality(allowed_institutions)<>1 or (select count(distinct p.mechanic_id) from sispro_private.comms_institution_memberships m
    join public.sispro_permissions p on p.role_id=m.role_id
    join public.sispro_institution_mechanics f on f.institution_id=m.institution and f.mechanic_id=p.mechanic_id and f.enabled
    where m.uid=uid_arg and m.institution=q.institution
      and (p.mechanic_id='processos' and p.access_level>=1 or p.mechanic_id='prazos' and p.access_level>=2))<>2
  then raise exception 'Prazo indisponível' using errcode='42501'; end if;
  if is_pgm then
   select coalesce(w.data,'{}') into workspace_row
    from public.sispro_test_pgm_workspaces w where w.user_id=uid_arg and w.active for update;
   if not found then raise exception 'Associação institucional indisponível' using errcode='42501'; end if;
   workspace:=jsonb_build_object('data',workspace_row);
  else
   if coalesce(sispro_private.mechanic_level('processos'),0)<1 or coalesce(sispro_private.mechanic_level('prazos'),0)<2 then
    raise exception 'Prazo indisponível' using errcode='42501'; end if;
   workspace:=public.sispro_read_workspace();
  end if;
  if not exists(select 1 from jsonb_each(coalesce(workspace#>'{data,processos}','{}')) p
    where p.value->>'numero'=q.process_number and uid_arg::text in (p.value->>'ownerUid',p.value->>'ownerId'))
  then raise exception 'Processo não encontrado no espaço autorizado' using errcode='42501'; end if;
  deadlines:=coalesce(workspace#>'{data,prazos}','{}');
  linked:=coalesce(q.existing_deadline,'communication-'||q.id::text); existing:=deadlines->linked;
  if existing is not null then
   if coalesce(existing->>'processo',existing->>'numeroProcesso') is distinct from q.process_number
      or not coalesce(uid_arg::text in (existing->>'ownerUid',existing->>'ownerId'),false)
      or (q.existing_deadline is null and existing->>'communicationId' is distinct from q.id::text)
   then raise exception 'Prazo vinculado indisponível' using errcode='42501'; end if;
  elsif q.existing_deadline is not null or q.due is null then
   raise exception 'Prazo vinculado ou vencimento indisponível' using errcode='22023';
  else
   deadlines:=deadlines||jsonb_build_object(linked,jsonb_build_object('processo',q.process_number,'item',q.subject,
    'communicationId',q.id,'vencimento',to_char(q.due,'DD/MM/YYYY'),'status','Planejado','ownerUid',uid_arg,'ownerId',uid_arg,'responsavel',actor_display));
   if is_pgm then
    update public.sispro_test_pgm_workspaces set data=workspace_row||jsonb_build_object('prazos',deadlines),revision=revision+1
     where user_id=uid_arg and active;
   else
    perform public.sispro_write_workspace((workspace->>'revision')::bigint,jsonb_build_object('prazos',deadlines));
   end if;
  end if;
  update sispro_private.comms_items set deadline_id=linked,status='received',revision=revision+1,
   history=history||jsonb_build_array(hist||jsonb_build_object('action','Recebida','destination','Minutas')) where id=q.id;
  return jsonb_build_object('deadlineId',linked);
 end if;
 return '{}'::jsonb;
end $$;

revoke all on function public.sispro_communication_v3(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_communication_v3(text,text,jsonb) to authenticated;

-- An already-open authenticated client must not retain the retired self-distribution path.
create or replace function public.sispro_communication_v2(mode_arg text,operation text,entry jsonb) returns jsonb
language sql security definer set search_path='' as $$
 select public.sispro_communication_v3(mode_arg,operation,entry)
$$;
commit;
