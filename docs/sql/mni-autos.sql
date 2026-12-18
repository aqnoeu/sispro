-- Apply after mni-comunicacoes.sql. PDFs are never stored in Postgres.
begin;
create table sispro_private.mni_cases (
 institution uuid not null references public.sispro_institutions(id),
 number text not null check(number ~ '^[0-9]{20}$'),
 id uuid not null default gen_random_uuid() unique,
 class_code text not null check(class_code ~ '^[0-9]{1,10}$'),
 primary key(institution,number)
);
create table sispro_private.mni_case_sources (
 institution uuid not null,
 number text not null,
 degree text not null check(degree in ('1','2')),
 state text not null default 'pending' check(state in ('pending','ready','partial')),
 blocked boolean not null default false,
 lease uuid,
 lease_until timestamptz,
 movements jsonb not null default '{}',
 documents jsonb not null default '{}',
 touched_at timestamptz not null default now(),
 primary key(institution,number,degree),
 foreign key(institution,number) references sispro_private.mni_cases(institution,number)
);
alter table sispro_private.mni_cases enable row level security;
alter table sispro_private.mni_case_sources enable row level security;
revoke all on sispro_private.mni_cases,sispro_private.mni_case_sources from public,anon,authenticated,service_role;

create function sispro_private.mni_register_case() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.source='mni-aviso' then
  insert into sispro_private.mni_cases(institution,number,class_code)
   values(new.institution,new.process_number,substring(new.process_class from '[0-9]+$'))
   on conflict (institution,number) do nothing;
  insert into sispro_private.mni_case_sources(institution,number,degree)
   values(new.institution,new.process_number,split_part(new.reference,':',2))
   on conflict (institution,number,degree) do update set state='pending',touched_at=clock_timestamp();
 end if;
 return new;
end $$;
create trigger mni_register_case after insert on sispro_private.comms_items
for each row execute function sispro_private.mni_register_case();

-- Run the trigger once for notices already stored, without altering their state or assignment.
insert into sispro_private.mni_cases(institution,number,class_code)
 select distinct on (institution,process_number) institution,process_number,substring(process_class from '[0-9]+$')
 from sispro_private.comms_items where source='mni-aviso'
 order by institution,process_number,id on conflict do nothing;
insert into sispro_private.mni_case_sources(institution,number,degree)
 select distinct institution,process_number,split_part(reference,':',2)
 from sispro_private.comms_items where source='mni-aviso' on conflict do nothing;

create function public.sispro_mni_autos_worker_v1(
 institution_arg uuid,degree_arg text,distributor_arg uuid,actor_arg uuid,session_arg uuid,aal_arg text,
 mode_arg text,action_arg text,entry_arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare z jsonb; row_value sispro_private.mni_case_sources; ref uuid;
 old_claims text:=current_setting('request.jwt.claims',true);
 old_sub text:=current_setting('request.jwt.claim.sub',true);
begin
 if actor_arg is null or session_arg is null or aal_arg is null or aal_arg not in ('aal1','aal2')
    or degree_arg is null or degree_arg not in ('1','2') or mode_arg is null or mode_arg not in ('standard','pgm')
    or jsonb_typeof(entry_arg) is distinct from 'object' or octet_length(entry_arg::text)>2000000
 then raise exception 'Operação MNI inválida' using errcode='22023';end if;
 perform set_config('request.jwt.claim.sub',actor_arg::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor_arg,'session_id',session_arg,'aal',aal_arg,'is_anonymous',false)::text,true);
 z:=public.sispro_communication_v3(mode_arg,'access','{}');
 perform set_config('request.jwt.claims',coalesce(old_claims,''),true);
 perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
 if not exists(select 1 from jsonb_array_elements(z->'triageInstitutions') i where i->>'id'=institution_arg::text)
 or not exists(select 1 from sispro_private.comms_institution_roles g where g.institution=institution_arg and g.uid=distributor_arg and g.role='distributor')
 then raise exception 'Acesso a autos MNI negado' using errcode='42501';end if;
 if action_arg='claim' then
   select s.* into row_value from sispro_private.mni_case_sources s
    where s.institution=institution_arg and s.degree=degree_arg and s.state in ('pending','partial')
      and not (coalesce(entry_arg->'exclude','[]'::jsonb) ? s.number)
      and (s.lease_until is null or s.lease_until<clock_timestamp())
    order by s.touched_at,s.number for update skip locked limit 1;
   if not found then return null;end if;
   update sispro_private.mni_case_sources s set lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '3 minutes'
    where (s.institution,s.number,s.degree)=(institution_arg,row_value.number,degree_arg) returning * into row_value;
   select id into strict ref from sispro_private.mni_cases c where (c.institution,c.number)=(institution_arg,row_value.number);
   return jsonb_build_object('number',row_value.number,'lease',row_value.lease,'id',ref,'documents',row_value.documents,
     'testDrive',(select i.is_test from public.sispro_institutions i where i.id=institution_arg),'claimedAt',clock_timestamp());
 end if;
 if action_arg is null or action_arg not in ('commit','release') then raise exception 'Operação MNI inválida';end if;
 select * into row_value from sispro_private.mni_case_sources s
  where s.institution=institution_arg and s.degree=degree_arg and s.number=entry_arg->>'number'
   and s.lease=(entry_arg->>'lease')::uuid and s.lease_until>clock_timestamp() for update;
 if not found then raise exception 'Reserva MNI expirada' using errcode='40001';end if;
 if action_arg='release' then
  update sispro_private.mni_case_sources s set lease=null,lease_until=null,state='partial',blocked=s.blocked or coalesce(entry_arg->>'restricted'='true',false),touched_at=clock_timestamp()
   where (s.institution,s.number,s.degree)=(institution_arg,row_value.number,degree_arg);
  return jsonb_build_object('released',true);
 end if;
 if jsonb_typeof(entry_arg->'documents') is distinct from 'object' or jsonb_typeof(entry_arg->'movements') is distinct from 'object'
    or jsonb_typeof(entry_arg->'partial') is distinct from 'boolean' or coalesce(entry_arg->>'classCode','') !~ '^[0-9]{1,10}$'
    or (select count(*) from jsonb_object_keys(row_value.documents||(entry_arg->'documents')))>4000
    or (select count(*) from jsonb_object_keys(row_value.movements||(entry_arg->'movements')))>10000
 then raise exception 'Metadados MNI inválidos' using errcode='22023';end if;
 update sispro_private.mni_cases c set class_code=entry_arg->>'classCode' where (c.institution,c.number)=(institution_arg,row_value.number);
 update sispro_private.mni_case_sources s set lease=null,lease_until=null,blocked=false,
   state=case when (entry_arg->>'partial')::boolean or s.touched_at>(entry_arg->>'claimedAt')::timestamptz then 'partial' else 'ready' end,
   movements=(s.movements||(entry_arg->'movements'))-array(select jsonb_array_elements_text(coalesce(entry_arg->'withdrawnMovements','[]'))),
   documents=(s.documents||(entry_arg->'documents'))-array(select jsonb_array_elements_text(coalesce(entry_arg->'withdrawnDocuments','[]'))),touched_at=clock_timestamp()
  where (s.institution,s.number,s.degree)=(institution_arg,row_value.number,degree_arg);
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.sispro_mni_autos_worker_v1(uuid,text,uuid,uuid,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_mni_autos_worker_v1(uuid,text,uuid,uuid,uuid,text,text,text,jsonb) to service_role;

-- Access follows the communication assignment and the live institutional role, not a browser-supplied institution.
create function sispro_private.mni_case_allowed(inst uuid,number_arg text,actor_uid uuid,actor_cabinet uuid)
returns boolean language plpgsql stable set search_path='' as $$
begin
 return (
    exists(select 1 from sispro_private.comms_institution_leadership l where l.institution=inst and l.uid=actor_uid)
    or exists(select 1 from sispro_private.comms_items n where (n.institution,n.process_number)=(inst,number_arg) and n.source='mni-aviso' and (
      (n.distributor=actor_uid and exists(select 1 from sispro_private.comms_institution_roles g where g.institution=inst and g.uid=actor_uid and g.role='distributor'))
      or (n.status in ('assigned','received') and exists(select 1 from sispro_private.comms_institution_memberships m
       where m.institution=inst and m.uid=n.assignee and (m.uid=actor_uid or (actor_cabinet is not null and m.cabinet_id=actor_cabinet))))
    ))
 );
end $$;
revoke all on function sispro_private.mni_case_allowed(uuid,text,uuid,uuid) from public,anon,authenticated;

create function public.sispro_mni_case_read_v1(mode_arg text,number_arg text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb; inst uuid; c sispro_private.mni_cases; actor_uid uuid:=auth.uid(); cabinet uuid;
begin
 if number_arg is null or number_arg !~ '^[0-9]{20}$' then return null;end if;
 a:=sispro_private.institutional_context_for_mode(mode_arg);
 inst:=(a->>'institutionId')::uuid; cabinet:=(a->>'cabinetId')::uuid;
 if not exists(select 1 from sispro_private.comms_institution_memberships m where m.institution=inst and m.uid=actor_uid)
  or coalesce((a->'levels'->>'processos')::int,0)<1 or coalesce((a->'levels'->>'autos')::int,0)<1 then return null;end if;
 select * into c from sispro_private.mni_cases p where (p.institution,p.number)=(inst,number_arg);
 if not found or not sispro_private.mni_case_allowed(inst,number_arg,actor_uid,cabinet) then return null;end if;
 return jsonb_build_object('id',c.id,'institution',inst,'number',c.number,'classCode',c.class_code,
  'testDrive',(select i.is_test from public.sispro_institutions i where i.id=inst),
  'sources',coalesce((select jsonb_agg(jsonb_build_object('degree',s.degree,'state',s.state,'documents',case when s.blocked then '{}'::jsonb else s.documents end,'movements',case when s.blocked then '{}'::jsonb else s.movements end) order by s.degree)
      from sispro_private.mni_case_sources s where (s.institution,s.number)=(inst,c.number)),'[]'));
end $$;
revoke all on function public.sispro_mni_case_read_v1(text,text) from public,anon;
grant execute on function public.sispro_mni_case_read_v1(text,text) to authenticated;
create function public.sispro_mni_catalog_v1(mode_arg text,after_arg text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb; inst uuid; actor_uid uuid:=auth.uid(); cabinet uuid;
begin
 a:=sispro_private.institutional_context_for_mode(mode_arg);
 inst:=(a->>'institutionId')::uuid; cabinet:=(a->>'cabinetId')::uuid;
 if not exists(select 1 from sispro_private.comms_institution_memberships m where m.institution=inst and m.uid=actor_uid)
  or coalesce((a->'levels'->>'processos')::int,0)<1 or coalesce((a->'levels'->>'autos')::int,0)<1 then return '[]';end if;
 if after_arg is null or (after_arg<>'' and after_arg !~ '^[0-9]{20}$') then return '[]';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'number',c.number,'classCode',c.class_code) order by c.number),'[]')
  from (select * from sispro_private.mni_cases p where p.institution=inst and p.number>after_arg
    and sispro_private.mni_case_allowed(inst,p.number,actor_uid,cabinet) order by p.number limit 200) c);
end $$;
revoke all on function public.sispro_mni_catalog_v1(text,text) from public,anon;
grant execute on function public.sispro_mni_catalog_v1(text,text) to authenticated;


-- A missing court deadline is not a reason to hold back distribution.
alter table sispro_private.comms_items drop constraint comms_source_data_check;
alter table sispro_private.comms_items add constraint comms_source_data_check check(
 source is null or (source in ('oficio','comunicacao-interna','documento-recebido') and due is not null and length(reference) between 1 and 120)
 or (source='mni-aviso' and reference ~ '^TJES:[12]:[0-9]{15}$' and (status<>'received' or due is not null)));
create or replace function public.sispro_mni_notice_assign_v1(mode_arg text,entry_arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q sispro_private.comms_items; uid_arg uuid:=auth.uid(); authz jsonb; d date;
begin
 authz:=public.sispro_communication_v3(mode_arg,'access','{}'::jsonb);
 if jsonb_typeof(entry_arg) is distinct from 'object' or (entry_arg - array['id','revision','assignee','due'])<>'{}'::jsonb
   or not(entry_arg ?& array['id','revision','assignee','due']) or (coalesce(entry_arg->>'due','')<>'' and (entry_arg->>'due') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
 then raise exception 'Informe o vencimento confirmado' using errcode='22023';end if;
 d:=nullif(entry_arg->>'due','')::date;
 select * into q from sispro_private.comms_items where id=(entry_arg->>'id')::uuid and source='mni-aviso' for update;
 if not found or not exists(select 1 from jsonb_array_elements(authz->'triageInstitutions') x where x->>'id'=q.institution::text)
   or (q.distributor is distinct from uid_arg and not exists(
     select 1 from sispro_private.comms_institution_leadership l where l.institution=q.institution and l.uid=uid_arg))
   or q.status not in ('new','returned') then raise exception 'Comunicação indisponível' using errcode='42501';end if;
 if q.revision is distinct from (entry_arg->>'revision')::bigint then
   raise exception 'Comunicação alterada. Atualize a fila.' using errcode='40001';end if;
 update sispro_private.comms_items set due=coalesce(q.due,d) where id=q.id;
 return public.sispro_communication_v3(mode_arg,'assign',entry_arg-'due');
end $$;
revoke all on function public.sispro_mni_notice_assign_v1(text,jsonb) from public,anon;
grant execute on function public.sispro_mni_notice_assign_v1(text,jsonb) to authenticated;
-- Receive is an internal handoff only. No prazo is created until a real date has been confirmed.
create function public.sispro_mni_notice_receive_v1(mode_arg text,entry_arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb; uid_arg uuid:=auth.uid(); inst uuid; q sispro_private.comms_items; workspace jsonb; deadline_row jsonb;
 rev bigint; workspace_data jsonb; ds jsonb; deadline_key text; deadline_iso date; actor_name text;
begin
 a:=sispro_private.institutional_context_for_mode(mode_arg); inst:=(a->>'institutionId')::uuid;
 if coalesce((a->'levels'->>'processos')::int,0)<1 or coalesce((a->'levels'->>'prazos')::int,0)<2
    or jsonb_typeof(entry_arg) is distinct from 'object' or (entry_arg-array['id','revision','due'])<>'{}'
    or not(entry_arg ?& array['id','revision'])
 then raise exception 'Comunicação indisponível' using errcode='42501';end if;
 select * into q from sispro_private.comms_items where id=(entry_arg->>'id')::uuid and source='mni-aviso'
   and institution=inst and assignee=uid_arg and status in ('assigned','received') for update;
 if not found or not exists(select 1 from sispro_private.comms_institution_roles g where g.institution=inst and g.uid=uid_arg and g.role='procurador')
    or not exists(select 1 from sispro_private.mni_cases c where (c.institution,c.number)=(inst,q.process_number))
 then raise exception 'Comunicação indisponível' using errcode='42501';end if;
 if q.status='received' then return jsonb_build_object('deadlineId',q.deadline_id);end if;
 if q.revision is distinct from (entry_arg->>'revision')::bigint then raise exception 'Comunicação alterada' using errcode='40001';end if;
 deadline_iso:=q.due;
 if deadline_iso is null then
   if coalesce(entry_arg->>'due','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
     raise exception 'Prazo a confirmar. A intimação permanece na sua caixa.' using errcode='22023';end if;
   deadline_iso:=(entry_arg->>'due')::date;
 end if;
 select display_name into strict actor_name from public.sispro_profiles where user_id=uid_arg and active;
 deadline_key:='communication-'||q.id::text;
 if mode_arg='pgm' then
   select data into strict workspace_data from public.sispro_test_pgm_workspaces where user_id=uid_arg and active for update;
 else
   workspace:=public.sispro_read_workspace();workspace_data:=workspace->'data';rev:=(workspace->>'revision')::bigint;
 end if;
 ds:=coalesce(workspace_data->'prazos','{}');
 deadline_row:=ds->deadline_key;
 if deadline_row is not null and (deadline_row->>'communicationId' is distinct from q.id::text or
    deadline_row->>'ownerUid' is distinct from uid_arg::text or deadline_row->>'processo' is distinct from q.process_number) then
    raise exception 'Prazo em conflito' using errcode='40001';end if;
 if deadline_row is null then
   ds:=ds||jsonb_build_object(deadline_key,jsonb_build_object('processo',q.process_number,'item',q.subject,
      'communicationId',q.id,'vencimento',to_char(deadline_iso,'DD/MM/YYYY'),'status','Planejado','ownerUid',uid_arg,'ownerId',uid_arg,'responsavel',actor_name));
   if mode_arg='pgm' then
     update public.sispro_test_pgm_workspaces set data=workspace_data||jsonb_build_object('prazos',ds),revision=revision+1 where user_id=uid_arg and active;
   else
     perform public.sispro_write_workspace(rev,jsonb_build_object('prazos',ds));
   end if;
 end if;
 update sispro_private.comms_items set due=deadline_iso,deadline_id=deadline_key,status='received',revision=revision+1,
   history=history||jsonb_build_array(jsonb_build_object('actor',actor_name,'at',now(),'action','Recebida','destination','Minutas')) where id=q.id;
 return jsonb_build_object('deadlineId',deadline_key);
end $$;
revoke all on function public.sispro_mni_notice_receive_v1(text,jsonb) from public,anon;
grant execute on function public.sispro_mni_notice_receive_v1(text,jsonb) to authenticated;
commit;
