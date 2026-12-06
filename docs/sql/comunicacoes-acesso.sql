-- Additive extension after comunicacoes-cargos.sql. Does not seed institutions or accounts.
begin;
create view sispro_private.comms_memberships as
select m.id,m.institution_id as institution,m.user_id as uid,m.role_id,m.cabinet_id,
 lower(btrim(r.name)) as role_name,i.name as institution_name,i.is_test
from public.sispro_members m
join public.sispro_institutions i on i.id=m.institution_id and i.active
join public.sispro_roles r on r.id=m.role_id and r.institution_id=m.institution_id and r.active
join public.sispro_profiles p on p.user_id=m.user_id and p.active and p.platform_role is distinct from 'ceo'
where m.active and (m.cabinet_id is null or exists(
 select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=m.institution_id and c.active));
revoke all on sispro_private.comms_memberships from public,anon,authenticated;

create view sispro_private.comms_pgm_leadership as
select m.institution,m.uid from sispro_private.comms_memberships m
where m.role_name in ('pgm','procurador-geral') or (
 m.cabinet_id is not null and exists(select 1 from sispro_private.comms_memberships leader
  where leader.institution=m.institution and leader.cabinet_id=m.cabinet_id
   and leader.role_name in ('pgm','procurador-geral'))
);
revoke all on sispro_private.comms_pgm_leadership from public,anon,authenticated;

create or replace view sispro_private.comms_effective_roles as
with candidates as (
 select g.institution,g.uid,g.role,false as restrict_navigation
 from sispro_private.comms_grants g join sispro_private.comms_memberships m using(institution,uid)
 join sispro_private.comms_enabled e using(institution) where g.active and e.active
 union all
 select b.institution,m.uid,'distributor',false
 from sispro_private.comms_distributor_roles b join sispro_private.comms_memberships m using(institution,role_id)
 join sispro_private.comms_enabled e using(institution) where b.active and e.active
 union all
 select m.institution,m.uid,'distributor',false from sispro_private.comms_memberships m
 where role_name='distribuidor'
 union all
 select l.institution,l.uid,'distributor',false from sispro_private.comms_pgm_leadership l
 union all
 select m.institution,m.uid,'procurador',false from sispro_private.comms_memberships m
 where role_name in ('pgm','procurador-geral','procurador')
)
select institution,uid,role,bool_or(restrict_navigation) as restrict_navigation
from candidates group by institution,uid,role;
revoke all on sispro_private.comms_effective_roles from public,anon,authenticated;

create or replace function sispro_private.sispro_communication(operation text, entry jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid_arg uuid:=auth.uid(); q sispro_private.comms_items; actor_display text; target_id uuid; target_display text;
 workspace jsonb; deadlines jsonb; existing jsonb; linked text; note text; hist jsonb; who jsonb;
 manual_institution uuid; manual_source text; manual_reference text; manual_process text; manual_kind text; manual_subject text; manual_due date; created_id uuid;
begin
 if not coalesce(sispro_private.session_valid(),false) or coalesce(sispro_private.is_ceo(),false) or uid_arg is null or jsonb_typeof(entry) is distinct from 'object' then
  raise exception 'Comunicação indisponível' using errcode='42501';
 end if;
 select p.display_name into actor_display from public.sispro_profiles p where p.user_id=uid_arg and p.active;
 if actor_display is null then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if operation='access' then
  if entry <> '{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  select jsonb_build_object('roles',coalesce(jsonb_agg(distinct g.role),'[]'::jsonb),
    'distributorOnly',coalesce(bool_or(g.restrict_navigation),false))
   into who from sispro_private.comms_effective_roles g where g.uid=uid_arg;
  return who;
 end if;
 if operation='list' then
  if entry <> '{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  with roles as (
   select g.institution,g.role,i.name as institution_name from sispro_private.comms_effective_roles g
   join public.sispro_institutions i on i.id=g.institution
   where g.uid=uid_arg
  ), recipients as (
   select g.institution,g.uid,p.display_name from sispro_private.comms_effective_roles g
   join roles own on own.institution=g.institution and own.role='distributor'
   join public.sispro_profiles p on p.user_id=g.uid
   where g.role='procurador'
  )
  select jsonb_build_object(
   'roles',coalesce((select jsonb_agg(role order by institution) from roles),'[]'::jsonb),
   'manualInstitutions',coalesce((select jsonb_agg(jsonb_build_object('id',institution,'name',institution_name) order by institution_name) from roles where role='distributor'),'[]'::jsonb),
   'recipients',coalesce((select jsonb_agg(jsonb_build_object('id',uid,'name',display_name,'institution',institution) order by display_name) from recipients),'[]'::jsonb),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'institution',a.institution,'status',a.status,'process',a.process_number,'type',a.kind,'subject',a.subject,'due',a.due,'origin',a.source,'reference',a.reference,'revision',a.revision,'history',a.history,'viewerRole',roles.role) order by a.due nulls last,a.id)
    from sispro_private.comms_items a join roles on roles.institution=a.institution
    where (roles.role='distributor' and (a.distributor=uid_arg or exists(select 1 from sispro_private.comms_pgm_leadership l where l.uid=uid_arg and l.institution=a.institution)) and a.status in ('new','returned'))
       or (roles.role='procurador' and a.assignee=uid_arg and a.status='assigned')),'[]'::jsonb)) into who;
  return who;
 end if;
 if operation='register' then
  if octet_length(entry::text)>4096 or exists(select 1 from jsonb_object_keys(entry) k where k not in ('institution','origin','reference','process','type','subject','due'))
    or not (entry ?& array['institution','origin','reference','process','type','subject','due'])
    or exists(select 1 from jsonb_each(entry) a where jsonb_typeof(a.value)<>'string')
  then raise exception 'Dados de cadastro inválidos' using errcode='22023'; end if;
  manual_institution:=(entry->>'institution')::uuid;
  perform 1 from sispro_private.comms_effective_roles g
   where g.institution=manual_institution and g.uid=uid_arg and g.role='distributor';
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
 select * into q from sispro_private.comms_items where id=(entry->>'id')::uuid for update;
 if not exists(select 1 from sispro_private.comms_effective_roles g
  where g.institution=q.institution and g.uid=uid_arg and (
   (operation in ('assign','triage') and g.role='distributor' and (q.distributor=uid_arg or exists(select 1 from sispro_private.comms_pgm_leadership l where l.uid=uid_arg and l.institution=q.institution)) and q.status in ('new','returned')) or
   (operation in ('receive','return') and g.role='procurador' and q.assignee=uid_arg and (q.status='assigned' or operation='receive' and q.status='received'))
  )) then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if operation='receive' and q.status='received' then return jsonb_build_object('deadlineId',q.deadline_id); end if;
 if q.revision is distinct from (entry->>'revision')::bigint then raise exception 'Comunicação alterada' using errcode='40001'; end if;
 if operation='triage' then
  -- Reuse the exact standard professional profile for the eligible membership.
  -- Only the name and bar registration are released, not the profile, signature or cofre.
  select jsonb_build_object('institutionId',q.institution,'procuradores',coalesce(jsonb_agg(jsonb_build_object(
   'id',g.uid,'nome',btrim(pp.profile->>'name'),'oab',pp.profile->>'oab','uf',pp.profile->>'uf','institutionId',q.institution,'ativo',true)
   order by g.uid),'[]'::jsonb)) into who
  from sispro_private.comms_effective_roles g
  join public.sispro_profiles p on p.user_id=g.uid and p.active
  join public.sispro_institutions i on i.id=g.institution and i.active and not i.is_test
  join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
  join public.sispro_roles r on r.id=m.role_id and r.institution_id=g.institution and r.active
  join sispro_private.professional_profile pp on pp.owner_uid=g.uid and pp.context_key=
   'standard:'||g.uid::text||':'||m.id::text||':'||m.institution_id::text||':'||coalesce(m.cabinet_id::text,'')||':'||m.role_id::text
  where g.institution=q.institution and g.role='procurador'
   and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active))
   and (select count(*) from public.sispro_members other
        join public.sispro_roles ro on ro.id=other.role_id and ro.institution_id=other.institution_id and ro.active
        join public.sispro_institutions io on io.id=other.institution_id and io.active and not io.is_test
        where other.user_id=g.uid and other.active and (other.cabinet_id is null or exists(
         select 1 from public.sispro_cabinets c where c.id=other.cabinet_id and c.institution_id=io.id and c.active)))=1
   and btrim(pp.profile->>'name')<>'' and pp.profile->>'oab' ~ '^[0-9]{1,12}[A-Za-z]?$'
   and pp.profile->>'uf' in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PE','PI','PR','RJ','RN','RS','RO','RR','SC','SP','SE','TO');
  return who;
 end if;
 hist:=jsonb_build_object('actor',actor_display,'at',now());
 if operation='assign' then
  target_id:=(entry->>'assignee')::uuid;
  select p.display_name into target_display from sispro_private.comms_effective_roles g
  join public.sispro_profiles p on p.user_id=g.uid
  where g.institution=q.institution and g.uid=target_id and g.role='procurador';
  if not found then raise exception 'Destinatário indisponível' using errcode='42501'; end if;
  update sispro_private.comms_items set assignee=target_id,status='assigned',revision=revision+1,
    history=history||jsonb_build_array(hist||jsonb_build_object('action','Encaminhada','destination',target_display)) where id=q.id;
 elsif operation='return' then
  note:=btrim(coalesce(entry->>'reason',''));
  if length(note) not between 1 and 500 then raise exception 'Informe um motivo válido' using errcode='22023'; end if;
  update sispro_private.comms_items set assignee=null,status='returned',revision=revision+1,
    history=history||jsonb_build_array(hist||jsonb_build_object('action','Devolvida','note',note)) where id=q.id;
 else
  if coalesce(sispro_private.mechanic_level('processos'),0)<1 or coalesce(sispro_private.mechanic_level('prazos'),0)<2
   or (select count(distinct p.mechanic_id) from public.sispro_members m
    join public.sispro_permissions p on p.role_id=m.role_id
    join public.sispro_institution_mechanics f on f.institution_id=m.institution_id and f.mechanic_id=p.mechanic_id and f.enabled
    where m.user_id=uid_arg and m.institution_id=q.institution and m.active
      and (p.mechanic_id='processos' and p.access_level>=1 or p.mechanic_id='prazos' and p.access_level>=2))<>2
  then raise exception 'Prazo indisponível' using errcode='42501'; end if;
  workspace:=public.sispro_read_workspace();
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
   perform public.sispro_write_workspace((workspace->>'revision')::bigint,jsonb_build_object('prazos',deadlines));
  end if;
  update sispro_private.comms_items set deadline_id=linked,status='received',revision=revision+1,
   history=history||jsonb_build_array(hist||jsonb_build_object('action','Recebida','destination','Minutas')) where id=q.id;
  return jsonb_build_object('deadlineId',linked);
 end if;
 return '{}'::jsonb;
end $$;

create table sispro_private.comms_pgm_test_items(
 owner uuid not null references auth.users(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 source text not null check(source in ('oficio','comunicacao-interna','documento-recebido')),
 reference text not null check(length(reference) between 1 and 120),
 process_number text not null check(length(process_number) between 1 and 80),
 kind text not null check(length(kind) between 1 and 100),
 subject text not null check(length(subject) between 1 and 300),
 due date not null, status text not null default 'new' check(status in ('new','returned','assigned','received')),
 revision bigint not null default 0, history jsonb not null default '[]',
 primary key(owner,id),unique(owner,source,reference)
);
alter table sispro_private.comms_pgm_test_items enable row level security;
revoke all on sispro_private.comms_pgm_test_items from public,anon,authenticated;

create function sispro_private.comms_pgm_test(operation text,entry jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare actor uuid:=auth.uid(); workspace jsonb; q sispro_private.comms_pgm_test_items;
 label constant text:='Procurador fictício'; subject_value text; reference_value text; record_id uuid;
 due_value date; event jsonb; deadline text; reason text;
begin
 if not sispro_private.is_ceo() or actor is null then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 -- This path never calls the standard RPC or reads any ordinary institution/account roster.
 if operation in ('access','list','triage-roster','triage') then
  select data into workspace from public.sispro_test_pgm_workspaces where user_id=actor and active;
 else
  select data into workspace from public.sispro_test_pgm_workspaces where user_id=actor and active for update;
 end if;
 if not found then raise exception 'Subperfil PGM indisponível' using errcode='42501'; end if;
 if operation='access' and entry='{}' then
  return '{"available":true,"roles":["member","distributor","procurador"],"distributorOnly":false}'::jsonb;
 end if;
 if operation='list' and entry='{}' then
  return jsonb_build_object('available',true,'roles','["member","distributor","procurador"]'::jsonb,
   'triageInstitutions',jsonb_build_array(jsonb_build_object('id',actor,'name','Procuradoria de Teste')),
   'manualInstitutions',jsonb_build_array(jsonb_build_object('id',actor,'name','Procuradoria de Teste')),
   'recipients',jsonb_build_array(jsonb_build_object('id',actor,'name',label,'institution',actor)),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'institution',actor,'status',a.status,
    'process',a.process_number,'type',a.kind,'subject',a.subject,'due',a.due,'origin',a.source,'reference',a.reference,
    'revision',a.revision,'history',a.history,'viewerRole',case when a.status='assigned' then 'procurador' else 'distributor' end)
    order by a.due,a.id) from sispro_private.comms_pgm_test_items a where a.owner=actor and a.status<>'received'),'[]'::jsonb));
 end if;
 if operation='register' then
  if (entry->>'institution') is distinct from actor::text or octet_length(entry::text)>4096
   or not (entry ?& array['institution','origin','reference','process','type','subject','due'])
   or (entry-array['institution','origin','reference','process','type','subject','due'])<>'{}'
   or exists(select 1 from jsonb_each(entry) a where jsonb_typeof(a.value)<>'string')
  then raise exception 'Dados de teste inválidos' using errcode='22023'; end if;
  reference_value:=lower(btrim(regexp_replace(entry->>'reference','[[:space:]]+',' ','g')));
  subject_value:=btrim(entry->>'subject');
  if (entry->>'process') !~ '^([0-9]{7}-[0-9]{2}[.][0-9]{4}[.][0-9][.][0-9]{2}[.][0-9]{4}|[0-9]{20}|[0-9]{1,10}/[0-9]{4})$'
    or (entry->>'due') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Dados de teste inválidos' using errcode='22023'; end if;
  due_value:=(entry->>'due')::date;
  insert into sispro_private.comms_pgm_test_items(owner,source,reference,process_number,kind,subject,due,history)
   values(actor,entry->>'origin',reference_value,entry->>'process',btrim(entry->>'type'),subject_value,due_value,
    jsonb_build_array(jsonb_build_object('actor','Distribuidor fictício','at',now(),'action','Cadastrada manualmente')))
    on conflict (owner,source,reference) do nothing returning id into record_id;
  if record_id is not null then return jsonb_build_object('id',record_id,'created',true); end if;
  select * into q from sispro_private.comms_pgm_test_items where owner=actor and source=entry->>'origin' and reference=reference_value;
  if not found or (q.process_number,q.kind,q.subject,q.due) is distinct from (entry->>'process',btrim(entry->>'type'),subject_value,due_value)
  then raise exception 'Referência indisponível para este cadastro' using errcode='23505'; end if;
  return jsonb_build_object('id',q.id,'created',false);
 end if;
 if operation='triage-roster' and entry=jsonb_build_object('institution',actor) then
  return jsonb_build_object('institutionId',actor,'procuradores',jsonb_build_array(jsonb_build_object(
   'id',actor,'nome',label,'oab','1001','uf','ES','ativo',true,'institutionId',actor)));
 end if;
 if operation is null or operation not in ('assign','return','receive','triage') or
  (entry-array['id','revision',case operation when 'assign' then 'assignee' when 'return' then 'reason' else 'id' end])<>'{}'
 then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
 select * into q from sispro_private.comms_pgm_test_items where owner=actor and id=(entry->>'id')::uuid for update;
 if not found or not ((operation in ('assign','triage') and q.status in ('new','returned'))
  or (operation in ('return','receive') and q.status='assigned') or (operation='receive' and q.status='received'))
 then raise exception 'Comunicação de teste indisponível' using errcode='42501'; end if;
 deadline:='communication-test-'||q.id::text;
 if operation='receive' and q.status='received' then return jsonb_build_object('deadlineId',deadline); end if;
 if q.revision is distinct from (entry->>'revision')::bigint then raise exception 'Comunicação alterada' using errcode='40001'; end if;
 event:=jsonb_build_object('actor',label,'at',now());
 case operation
 when 'triage' then return sispro_private.comms_pgm_test('triage-roster',jsonb_build_object('institution',actor));
 when 'assign' then
  if (entry->>'assignee') is distinct from actor::text then raise exception 'Destinatário indisponível' using errcode='42501'; end if;
  update sispro_private.comms_pgm_test_items set status='assigned',revision=revision+1,
   history=history||jsonb_build_array(event||jsonb_build_object('actor','Distribuidor fictício','action','Encaminhada','destination',label))
   where owner=actor and id=q.id;
 when 'return' then
  reason:=btrim(coalesce(entry->>'reason',''));
  if length(reason) not between 1 and 500 then raise exception 'Informe um motivo válido' using errcode='22023'; end if;
  update sispro_private.comms_pgm_test_items set status='returned',revision=revision+1,
   history=history||jsonb_build_array(event||jsonb_build_object('action','Devolvida','note',reason))
   where owner=actor and id=q.id;
 when 'receive' then
  if not exists(select 1 from jsonb_each(coalesce(workspace->'processos','{}')) p where p.value->>'numero'=q.process_number)
  then raise exception 'Cadastre primeiro o processo na Procuradoria de Teste' using errcode='42501'; end if;
  if coalesce(workspace->'prazos','{}')?deadline then raise exception 'Identificador de prazo indisponível' using errcode='23505'; end if;
  update public.sispro_test_pgm_workspaces set data=coalesce(workspace,'{}')||
    jsonb_build_object('prazos',coalesce(workspace->'prazos','{}')||jsonb_build_object(deadline,jsonb_build_object(
    'processo',q.process_number,'item',q.subject,'communicationId',q.id,'vencimento',to_char(q.due,'DD/MM/YYYY'),
    'status','Planejado','ownerUid',actor,'ownerId',actor,'responsavel',label))),revision=revision+1
   where user_id=actor and active;
  update sispro_private.comms_pgm_test_items set status='received',revision=revision+1,
   history=history||jsonb_build_array(event||jsonb_build_object('action','Recebida','destination','Minutas'))
   where owner=actor and id=q.id;
  return jsonb_build_object('deadlineId',deadline);
 end case;
 return '{}'::jsonb;
end $$;
revoke all on function sispro_private.comms_pgm_test(text,jsonb) from public,anon,authenticated;

create function public.sispro_communication_v2(mode_arg text,operation text,entry jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); inst uuid; selected_target uuid; memberships jsonb; data jsonb;
begin
 if actor is null or not coalesce(sispro_private.session_valid(),false) or jsonb_typeof(entry) is distinct from 'object' then
  raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if mode_arg='pgm' then return sispro_private.comms_pgm_test(operation,entry); end if;
 if mode_arg is distinct from 'standard' or sispro_private.is_ceo() then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',institution,'name',institution_name) order by institution_name),'[]') into memberships
  from sispro_private.comms_memberships where uid=actor;
 if operation in ('access','list') and entry='{}' then
  if memberships='[]' then return '{"available":false,"roles":[],"rows":[],"recipients":[],"manualInstitutions":[],"triageInstitutions":[]}'::jsonb; end if;
  data:=sispro_private.sispro_communication(operation,entry);
  return data||jsonb_build_object('available',true,'roles','["member"]'::jsonb||coalesce(data->'roles','[]'),
   'distributorOnly',false,'triageInstitutions',memberships);
 end if;
 if operation='triage-roster' then
  if (entry-'institution')<>'{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  inst:=(entry->>'institution')::uuid;
  if not exists(select 1 from sispro_private.comms_memberships where uid=actor and institution=inst)
  then raise exception 'Instituição indisponível' using errcode='42501'; end if;
  if exists(select 1 from sispro_private.comms_memberships where uid=actor and institution=inst and is_test) then
   return jsonb_build_object('institutionId',inst,'procuradores',jsonb_build_array(jsonb_build_object(
    'id',inst,'nome','Procurador fictício','oab','1001','uf','ES','ativo',true,'institutionId',inst)));
  end if;
  return jsonb_build_object('institutionId',inst,'procuradores',coalesce((
   select jsonb_agg(jsonb_build_object('id',m.uid,'nome',btrim(p.profile->>'name'),'oab',p.profile->>'oab','uf',p.profile->>'uf',
    'institutionId',inst,'ativo',true) order by m.uid)
   from sispro_private.comms_memberships m
   join sispro_private.comms_effective_roles r on r.institution=m.institution and r.uid=m.uid and r.role='procurador'
   join sispro_private.professional_profile p on p.owner_uid=m.uid and p.context_key=
    'standard:'||m.uid::text||':'||m.id::text||':'||m.institution::text||':'||coalesce(m.cabinet_id::text,'')||':'||m.role_id::text
   where m.institution=inst and not m.is_test and btrim(p.profile->>'name')<>'' and p.profile->>'oab' ~ '^[0-9]{1,12}[A-Za-z]?$'
    and p.profile->>'uf' in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO')
  ),'[]'::jsonb));
 end if;
 -- Foreign key provenance, not an activation or grant. The old RPC checks role/status/revision again.
 if operation='register' then
  inst:=(entry->>'institution')::uuid;
  if exists(select 1 from sispro_private.comms_effective_roles where uid=actor and institution=inst and role='distributor') then
   insert into sispro_private.comms_enabled(institution,active) values(inst,false)
    on conflict (institution) do nothing;
  end if;
 elsif operation='assign' then
  select i.institution into inst from sispro_private.comms_items i
   join sispro_private.comms_effective_roles d on d.institution=i.institution and d.uid=actor and d.role='distributor'
   where i.id=(entry->>'id')::uuid and (i.distributor=actor or exists(select 1 from sispro_private.comms_pgm_leadership l where l.uid=actor and l.institution=i.institution)) and i.status in ('new','returned');
  selected_target:=(entry->>'assignee')::uuid;
  if exists(select 1 from sispro_private.comms_effective_roles where uid=selected_target and institution=inst and role='procurador') then
   insert into sispro_private.comms_grants(institution,uid,role,active) values(inst,selected_target,'procurador',false)
    on conflict (institution,uid) do nothing;
  end if;
 end if;
 return sispro_private.sispro_communication(operation,entry);
end $$;
revoke all on function public.sispro_communication_v2(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_communication_v2(text,text,jsonb) to authenticated;
commit;
