-- Registro institucional Web, aditivo. Não aplicar antes da autorização de publicação.
begin;
create table sispro_private.process_history (
 id bigint generated always as identity primary key,
 workspace_user uuid not null,
 workspace_mode text not null check (workspace_mode in ('standard','pgm')),
 institution_id uuid,
 process_id text not null,
 actor_id uuid not null,
 actor_name text not null,
 role_name text,
 cabinet_name text,
 action text not null check (action in ('autos_opened','draft_created','draft_saved','draft_completed',
  'deadline_created','deadline_changed','deadline_closed','deadline_removed')),
 occurred_at timestamptz not null default clock_timestamp(),
 opening_id uuid unique
);
alter table sispro_private.process_history enable row level security;
revoke all on table sispro_private.process_history from public,anon,authenticated;
create index process_history_case on sispro_private.process_history(workspace_user,workspace_mode,institution_id,process_id,id desc);

-- Scope and historical labels come from authenticated records, never from the browser.
create function sispro_private.process_history_actor(mode_arg text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare ctx jsonb; actor record; cabinet text; institutional boolean;
begin
 if not coalesce(sispro_private.session_valid(),false) or mode_arg not in ('standard','pgm') or mode_arg is null
 then raise exception 'Access denied' using errcode='42501'; end if;
 select p.display_name,p.role,p.platform_role into strict actor from public.sispro_profiles p
  where p.user_id=auth.uid() and p.active;
 select exists(select 1 from public.sispro_members m join public.sispro_institutions i on i.id=m.institution_id and i.active
  where m.user_id=auth.uid() and m.active) into institutional;
 if mode_arg='pgm' or institutional then
  ctx:=sispro_private.institutional_context_for_mode(mode_arg);
  select c.name into cabinet from public.sispro_cabinets c where c.active
    and c.id=(ctx->>'cabinetId')::uuid and c.institution_id=(ctx->>'institutionId')::uuid;
 else
  if coalesce(sispro_private.is_ceo(),false) then raise exception 'Access denied' using errcode='42501'; end if;
  ctx:=jsonb_build_object('levels',jsonb_build_object('processos',sispro_private.mechanic_level('processos'),'autos',sispro_private.mechanic_level('autos')));
 end if;
 return ctx||jsonb_build_object('display',actor.display_name,'actorRole',coalesce(ctx->>'roleName',case when actor.role='admin' then 'Administrador' else null end),
  'actorCabinet',cabinet,'admin',mode_arg='standard' and actor.role='admin',
  'rowWorkspace',case when mode_arg='pgm' then (ctx->>'institutionName')||' · '||(ctx->>'roleName') else 'Ambiente individual' end,
  'rowSector',case when mode_arg='pgm' then coalesce(ctx->>'cabinetId',ctx->>'institutionId') else 'web' end);
end $$;

create function sispro_private.history_label(arg text) returns text
language sql immutable set search_path='' as $$
 select lower(regexp_replace(normalize(btrim(coalesce(arg,'')),NFD),U&'[\0300-\036F]','','g'))
$$;

-- Mirror the row visibility used by Autos and Processos, within the server-authorized workspace.
create function sispro_private.process_history_visible(p jsonb,a jsonb) returns boolean
language sql stable set search_path='' as $$
 select jsonb_typeof(p)='object' and coalesce((a->'levels'->>'processos')::int,0)>=1 and (
  coalesce((a->>'admin')::boolean,false)
  or btrim(p->>'ownerId')=auth.uid()::text or btrim(p->>'ownerUid')=auth.uid()::text
  or (sispro_private.history_label(a->>'display')<>'' and
    (sispro_private.history_label(p->>'ownerName')=sispro_private.history_label(a->>'display')
     or sispro_private.history_label(p->>'responsavel')=sispro_private.history_label(a->>'display')))
  or (sispro_private.history_label(a->>'rowWorkspace')<>'' and
      sispro_private.history_label(coalesce(p->>'workspaceCompartilhado',p->>'lotacao'))=sispro_private.history_label(a->>'rowWorkspace'))
  or (nullif(btrim(p->>'ownerId'),'') is null and lower(btrim(p->>'setorId'))=lower(a->>'rowSector')))
$$;

create function sispro_private.process_history_call(mode_arg text, process_arg text, operation_arg text,
 opening_arg uuid, before_arg bigint, filter_arg text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a jsonb; p jsonb; uid uuid:=auth.uid(); inst uuid; result jsonb;
begin
 if process_arg is null or length(process_arg) not between 1 and 200 then raise exception 'Access denied' using errcode='42501'; end if;
 a:=sispro_private.process_history_actor(mode_arg);
 inst:=(a->>'institutionId')::uuid;
 if mode_arg='pgm' then
  select w.data->'processos'->process_arg into p from public.sispro_test_pgm_workspaces w where w.user_id=uid and w.active;
 else
  select w.data->'processos'->process_arg into p from public.sispro_workspaces w where w.user_id=uid;
 end if;
 if not coalesce(sispro_private.process_history_visible(p,a),false)
 then raise exception 'Access denied' using errcode='42501'; end if;
 if operation_arg='open' and opening_arg is not null and before_arg is null and filter_arg is null
    and coalesce((a->'levels'->>'autos')::int,0)>=1 then
  insert into sispro_private.process_history(workspace_user,workspace_mode,institution_id,process_id,actor_id,actor_name,role_name,cabinet_name,action,opening_id)
  values(uid,mode_arg,inst,process_arg,uid,a->>'display',a->>'actorRole',a->>'actorCabinet','autos_opened',opening_arg)
  on conflict (opening_id) do nothing;
  return '{"recorded":true}';
 elsif operation_arg='list' and opening_arg is null and (before_arg is null or before_arg>0)
     and filter_arg in ('all','access','drafts','deadlines') then
  select coalesce(jsonb_agg(jsonb_build_object('id',h.id::text,'action',h.action,'name',h.actor_name,
   'role',h.role_name,'cabinet',h.cabinet_name,'date',h.occurred_at) order by h.id desc),'[]') into result
  from (select x.* from sispro_private.process_history x where x.workspace_user=uid and x.workspace_mode=mode_arg
    and x.institution_id is not distinct from inst and x.process_id=process_arg and (before_arg is null or x.id<before_arg)
    and (filter_arg='all' or (filter_arg='access' and x.action='autos_opened') or
     (filter_arg='drafts' and x.action like 'draft_%') or (filter_arg='deadlines' and x.action like 'deadline_%'))
    order by x.id desc limit 51) h;
  return result;
 end if;
 raise exception 'Access denied' using errcode='42501';
end $$;

create function public.sispro_process_history(mode_arg text,process_arg text,operation_arg text,opening_arg uuid,before_arg bigint,filter_arg text)
returns jsonb language sql security invoker set search_path='' as $$
 select sispro_private.process_history_call(mode_arg,process_arg,operation_arg,opening_arg,before_arg,filter_arg)
$$;

-- Record only committed changes. Do not copy the draft or deadline contents into history.
create function sispro_private.process_history_on_write() returns trigger
language plpgsql security definer set search_path='' as $$
declare mode_value text:=case when tg_table_name='sispro_test_pgm_workspaces' then 'pgm' else 'standard' end;
 a jsonb; old_data jsonb; new_data jsonb:=new.data; od jsonb; nd jsonb; case_num text; process_key text;
 changes record; actions text[]; action_value text; was_closed boolean; is_closed boolean; uid uuid:=auth.uid();
begin
 if uid is null or uid is distinct from new.user_id or (mode_value='standard' and sispro_private.is_ceo()) then return new; end if;
 old_data:=case when tg_op='UPDATE' then old.data else '{}'::jsonb end;
 if (old_data->'prazos') is not distinct from (new_data->'prazos') then return new; end if;
 begin
  a:=sispro_private.process_history_actor(mode_value);
 exception when insufficient_privilege then
  -- Existing maintenance or ambiguous institutional profiles do not create an attribution.
  return new;
 end;
 for changes in
  select coalesce(o.key,n.key) as key,o.value as previous,n.value as next
  from jsonb_each(case when jsonb_typeof(old_data->'prazos')='object' then old_data->'prazos' else '{}' end) o full join
       jsonb_each(case when jsonb_typeof(new_data->'prazos')='object' then new_data->'prazos' else '{}' end) n using(key)
  where o.value is distinct from n.value
 loop
  od:=changes.previous; nd:=changes.next;
  case_num:=coalesce(nd->>'processo',nd->>'numeroProcesso',od->>'processo',od->>'numeroProcesso');
  if nullif(case_num,'') is null then continue; end if;
  select case when count(*)=1 then min(p.key) else null end into process_key
  from jsonb_each(case when jsonb_typeof(new_data->'processos')='object' then new_data->'processos' else '{}' end) p
  where p.value->>'numero'=case_num;
  if process_key is null or not coalesce(sispro_private.process_history_visible(new_data->'processos'->process_key,a),false) then continue; end if;
  actions:=array[]::text[];
  if nd is null then actions:=array_append(actions,'deadline_removed');
  elsif od is null then actions:=array_append(actions,'deadline_created');
  elsif (od-'minuta') is distinct from (nd-'minuta') then
   was_closed:=coalesce(lower(od->>'status') in ('protocolado','concluído','concluido') or od->>'andamentoIntimacao'='Protocolado',false);
   is_closed:=coalesce(lower(nd->>'status') in ('protocolado','concluído','concluido') or nd->>'andamentoIntimacao'='Protocolado',false);
   actions:=array_append(actions,case when is_closed and not was_closed then 'deadline_closed' else 'deadline_changed' end);
  end if;
  if jsonb_typeof(nd->'minuta')='object' and (od->'minuta') is distinct from (nd->'minuta') then
   actions:=array_append(actions,case when nd->'minuta'->>'status'='concluida' and (od->'minuta'->>'status') is distinct from 'concluida'
    then 'draft_completed' when jsonb_typeof(od->'minuta') is distinct from 'object' then 'draft_created' else 'draft_saved' end);
  end if;
  foreach action_value in array actions loop
   insert into sispro_private.process_history(workspace_user,workspace_mode,institution_id,process_id,actor_id,actor_name,role_name,cabinet_name,action)
   values(uid,mode_value,(a->>'institutionId')::uuid,process_key,uid,a->>'display',a->>'actorRole',a->>'actorCabinet',action_value);
  end loop;
 end loop;
 return new;
end $$;

create trigger sispro_process_history_changes after insert or update on public.sispro_workspaces
 for each row execute function sispro_private.process_history_on_write();
create trigger sispro_process_history_changes after insert or update on public.sispro_test_pgm_workspaces
 for each row execute function sispro_private.process_history_on_write();

revoke all on function sispro_private.process_history_actor(text),sispro_private.history_label(text),
 sispro_private.process_history_visible(jsonb,jsonb),sispro_private.process_history_on_write(),
 sispro_private.process_history_call(text,text,text,uuid,bigint,text),
 public.sispro_process_history(text,text,text,uuid,bigint,text) from public,anon,authenticated;
grant execute on function sispro_private.process_history_call(text,text,text,uuid,bigint,text),
 public.sispro_process_history(text,text,text,uuid,bigint,text) to authenticated;
commit;
