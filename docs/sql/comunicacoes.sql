-- Candidate only. No institution or user is enabled by this migration.
create table sispro_private.comms_enabled(institution uuid primary key references public.sispro_institutions, active boolean not null default false);
create table sispro_private.comms_grants(
 institution uuid not null references sispro_private.comms_enabled,
 uid uuid not null references auth.users,
 role text not null check(role in ('distributor','procurador')), active boolean not null default false,
 primary key(institution,uid)
);
create table sispro_private.comms_items(
 id uuid primary key default gen_random_uuid(), institution uuid not null references sispro_private.comms_enabled,
 distributor uuid not null, assignee uuid, process_number text not null check(length(process_number) between 1 and 80),
 kind text not null check(length(kind) between 1 and 100), subject text not null check(length(subject) between 1 and 300),
 due date, source text, reference text, existing_deadline text,
 constraint comms_source_reference_unique unique(institution,source,reference),
 check((source is null)=(reference is null)),
 check(source is null or (source in ('oficio','comunicacao-interna','documento-recebido') and due is not null and length(reference) between 1 and 120)),
 deadline_id text, status text not null default 'new' check(status in ('new','assigned','returned','received')),
 revision bigint not null default 0, history jsonb not null default '[]' check(jsonb_typeof(history)='array'),
 foreign key(institution,distributor) references sispro_private.comms_grants,
 foreign key(institution,assignee) references sispro_private.comms_grants,
 check((assignee is null)=(status in ('new','returned'))), check((deadline_id is not null)=(status='received'))
);
create index comms_distributor_queue on sispro_private.comms_items(institution,distributor,status);
create index comms_personal_queue on sispro_private.comms_items(institution,assignee,status);
alter table sispro_private.comms_enabled enable row level security;
alter table sispro_private.comms_grants enable row level security;
alter table sispro_private.comms_items enable row level security;
revoke all on sispro_private.comms_enabled,sispro_private.comms_grants,sispro_private.comms_items from public,anon,authenticated;

create function sispro_private.sispro_communication(operation text, entry jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid_arg uuid:=auth.uid(); q sispro_private.comms_items; actor_role text; actor_display text; target_id uuid; target_display text;
 workspace jsonb; deadlines jsonb; existing jsonb; linked text; note text; hist jsonb; who jsonb;
 manual_institution uuid; manual_source text; manual_reference text; manual_process text; manual_kind text; manual_subject text; manual_due date; created_id uuid;
begin
 if not coalesce(sispro_private.session_valid(),false) or uid_arg is null or jsonb_typeof(entry) is distinct from 'object' then
  raise exception 'Comunicação indisponível' using errcode='42501';
 end if;
 select p.display_name into actor_display from public.sispro_profiles p where p.user_id=uid_arg and p.active;
 if actor_display is null then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if operation='access' then
  if entry <> '{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  select jsonb_build_object('roles',coalesce(jsonb_agg(g.role order by g.institution),'[]'::jsonb))
     into who
  from sispro_private.comms_grants g
  join sispro_private.comms_enabled e on e.institution=g.institution and e.active
  join public.sispro_institutions i on i.id=g.institution and i.active
  join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
  join public.sispro_roles r on r.id=m.role_id and r.active
  where g.uid=uid_arg and g.active;
  return who;
 end if;
 if operation='list' then
  if entry <> '{}' then raise exception 'Parâmetros inválidos' using errcode='22023'; end if;
  with roles as (
   select g.institution,g.role,i.name as institution_name from sispro_private.comms_grants g
   join sispro_private.comms_enabled e on e.institution=g.institution and e.active
   join public.sispro_institutions i on i.id=g.institution and i.active
   join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
   join public.sispro_roles r on r.id=m.role_id and r.active
   where g.uid=uid_arg and g.active
  ), recipients as (
   select g.institution,g.uid,p.display_name from sispro_private.comms_grants g
   join roles own on own.institution=g.institution and own.role='distributor'
   join public.sispro_profiles p on p.user_id=g.uid and p.active
   join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
   join public.sispro_roles r on r.id=m.role_id and r.active
   where g.role='procurador' and g.active
  )
  select jsonb_build_object(
   'roles',coalesce((select jsonb_agg(role order by institution) from roles),'[]'::jsonb),
   'manualInstitutions',coalesce((select jsonb_agg(jsonb_build_object('id',institution,'name',institution_name) order by institution_name) from roles where role='distributor'),'[]'::jsonb),
   'recipients',coalesce((select jsonb_agg(jsonb_build_object('id',uid,'name',display_name,'institution',institution) order by display_name) from recipients),'[]'::jsonb),
   'rows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'institution',a.institution,'status',a.status,'process',a.process_number,'type',a.kind,'subject',a.subject,'due',a.due,'origin',a.source,'reference',a.reference,'revision',a.revision,'history',a.history,'viewerRole',roles.role) order by a.due nulls last,a.id)
    from sispro_private.comms_items a join roles on roles.institution=a.institution
    where (roles.role='distributor' and a.distributor=uid_arg and a.status in ('new','returned'))
       or (roles.role='procurador' and a.assignee=uid_arg and a.status='assigned')),'[]'::jsonb)) into who;
  return who;
 end if;
 if operation='register' then
  if octet_length(entry::text)>4096 or exists(select 1 from jsonb_object_keys(entry) k where k not in ('institution','origin','reference','process','type','subject','due'))
    or not (entry ?& array['institution','origin','reference','process','type','subject','due'])
    or exists(select 1 from jsonb_each(entry) a where jsonb_typeof(a.value)<>'string')
  then raise exception 'Dados de cadastro inválidos' using errcode='22023'; end if;
  manual_institution:=(entry->>'institution')::uuid;
  perform 1 from sispro_private.comms_grants g
   join sispro_private.comms_enabled e on e.institution=g.institution and e.active
   join public.sispro_institutions i on i.id=g.institution and i.active
   join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
   join public.sispro_roles r on r.id=m.role_id and r.active
   where g.institution=manual_institution and g.uid=uid_arg and g.role='distributor' and g.active;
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
 select g.role into actor_role from sispro_private.comms_grants g
 join sispro_private.comms_enabled e on e.institution=g.institution and e.active
   join public.sispro_institutions i on i.id=g.institution and i.active
 join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
 join public.sispro_roles r on r.id=m.role_id and r.active
 where g.institution=q.institution and g.uid=uid_arg and g.active;
 if not found or not coalesce((
  (operation in ('assign','triage') and actor_role='distributor' and q.distributor=uid_arg and q.status in ('new','returned')) or
  (operation in ('receive','return') and actor_role='procurador' and q.assignee=uid_arg and (q.status='assigned' or operation='receive' and q.status='received'))
 ),false) then raise exception 'Comunicação indisponível' using errcode='42501'; end if;
 if operation='receive' and q.status='received' then return jsonb_build_object('deadlineId',q.deadline_id); end if;
 if q.revision is distinct from (entry->>'revision')::bigint then raise exception 'Comunicação alterada' using errcode='40001'; end if;
 if operation='triage' then
  -- Reuse the exact standard professional profile for the eligible membership.
  -- Only the name and bar registration are released, not the profile, signature or cofre.
  select jsonb_build_object('institutionId',q.institution,'procuradores',coalesce(jsonb_agg(jsonb_build_object(
   'id',g.uid,'nome',btrim(pp.profile->>'name'),'oab',pp.profile->>'oab','uf',pp.profile->>'uf','institutionId',q.institution,'ativo',true)
   order by g.uid),'[]'::jsonb)) into who
  from sispro_private.comms_grants g
  join public.sispro_profiles p on p.user_id=g.uid and p.active
  join public.sispro_institutions i on i.id=g.institution and i.active and not i.is_test
  join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
  join public.sispro_roles r on r.id=m.role_id and r.institution_id=g.institution and r.active
  join sispro_private.professional_profile pp on pp.owner_uid=g.uid and pp.context_key=
   'standard:'||g.uid::text||':'||m.id::text||':'||m.institution_id::text||':'||coalesce(m.cabinet_id::text,'')||':'||m.role_id::text
  where g.institution=q.institution and g.role='procurador' and g.active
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
  select p.display_name into target_display from sispro_private.comms_grants g
  join public.sispro_members m on m.institution_id=g.institution and m.user_id=g.uid and m.active
  join public.sispro_roles r on r.id=m.role_id and r.active
  join public.sispro_profiles p on p.user_id=g.uid and p.active
  where g.institution=q.institution and g.uid=target_id and g.role='procurador' and g.active;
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
revoke all on function sispro_private.sispro_communication(text,jsonb) from public,anon,authenticated;
grant execute on function sispro_private.sispro_communication(text,jsonb) to authenticated;
create function public.sispro_communication(operation text,entry jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select sispro_private.sispro_communication(operation,entry)
$$;
revoke all on function public.sispro_communication(text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_communication(text,jsonb) to authenticated;
