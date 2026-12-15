begin;
create table sispro_private.mni_notice_poll_grants (
 id uuid primary key default gen_random_uuid(),
 institution uuid not null references sispro_private.mni_institution_vaults(institution) on delete cascade,
 court text not null check(court='TJES'),
 degree text not null check(degree in ('1','2')),
 credential uuid not null references sispro_private.mni_vault_credentials(id) on delete cascade,
 credential_revision uuid not null,
 leader uuid not null references auth.users(id) on delete cascade,
 distributor uuid not null references auth.users(id) on delete cascade,
 recipient text not null check(recipient ~ '^[0-9A-Z]{14}$'),
 nominated_at timestamptz not null default now(),
 consented_at timestamptz,
 next_run_at timestamptz,
 lease uuid,
 lease_until timestamptz,
 failures integer not null default 0 check(failures between 0 and 8),
 last_result text check(last_result in ('ok','retry')),
 unique(institution,court,degree),
 check((lease is null)=(lease_until is null))
);
create index mni_poll_due_idx on sispro_private.mni_notice_poll_grants(next_run_at) where consented_at is not null;
alter table sispro_private.mni_notice_poll_grants enable row level security;
revoke all on sispro_private.mni_notice_poll_grants from public,anon,authenticated,service_role;

create view sispro_private.mni_poll_eligible as
select g.*,c.owner_uid,c.cabinet,c.sealed
from sispro_private.mni_notice_poll_grants g
join sispro_private.mni_vault_credentials c on c.id=g.credential and c.revision=g.credential_revision
 and c.institution=g.institution and c.court=g.court and c.degree=g.degree and c.operation='consultarAvisosPendentes'
join sispro_private.comms_institution_memberships m on m.institution=g.institution and m.uid=c.owner_uid
 and m.cabinet_id is not distinct from c.cabinet
where g.consented_at is not null and g.next_run_at is not null 
 and m.role_name in ('pgm','procurador-geral','procurador','procuradora','advogado','advogada')
 and exists(select 1 from sispro_private.comms_institution_leadership l where l.institution=g.institution and l.uid=g.leader)
 and exists(select 1 from sispro_private.comms_institution_roles r where r.institution=g.institution and r.uid=g.distributor and r.role='distributor');
revoke all on sispro_private.mni_poll_eligible from public,anon,authenticated,service_role;

-- A live PGM nominates a holder and a distributor; the holder must separately consent.
-- No approval follows a new credential revision. No public read of sealed records.
create function public.sispro_mni_poll_grant_v1(action_arg text,degree_arg text,owner_arg uuid default null,
 distributor_arg uuid default null,recipient_arg text default null,grant_arg uuid default null,revision_arg uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ctx jsonb; inst uuid; cab uuid; actor uuid:=auth.uid(); c sispro_private.mni_vault_credentials%rowtype;
 g sispro_private.mni_notice_poll_grants%rowtype; leader_ok boolean;
begin
 if degree_arg is null or degree_arg not in ('1','2') or action_arg is null or action_arg not in ('options','nominate','status','consent','revoke')
 then raise exception 'Invalid request' using errcode='22023';end if;
 ctx:=sispro_private.institutional_context_for_mode('standard');
 inst:=(ctx->>'institutionId')::uuid; cab:=(ctx->>'cabinetId')::uuid;
 if actor is null or not exists(select 1 from public.sispro_institutions i where i.id=inst and i.active)
 then raise exception 'MNI access denied' using errcode='42501';end if;
 leader_ok:=exists(select 1 from sispro_private.comms_institution_leadership l where l.institution=inst and l.uid=actor);
 if action_arg='options' then
  if not leader_ok then return null;end if;
  return jsonb_build_object(
   'holders',coalesce((select jsonb_agg(jsonb_build_object('id',v.owner_uid,'name',p.display_name,'revision',v.revision) order by p.display_name,v.owner_uid)
    from sispro_private.mni_vault_credentials v
    join sispro_private.comms_institution_memberships m on m.institution=v.institution and m.uid=v.owner_uid
     and m.cabinet_id is not distinct from v.cabinet
    join public.sispro_profiles p on p.user_id=v.owner_uid
    where v.institution=inst and v.court='TJES' and v.degree=degree_arg and v.operation='consultarAvisosPendentes'
     and m.role_name in ('pgm','procurador-geral','procurador','procuradora','advogado','advogada')),'[]'::jsonb),
   'distributors',coalesce((select jsonb_agg(jsonb_build_object('id',r.uid,'name',p.display_name) order by p.display_name,r.uid)
    from sispro_private.comms_institution_roles r join public.sispro_profiles p on p.user_id=r.uid
    where r.institution=inst and r.role='distributor'),'[]'::jsonb));
 end if;
 if action_arg='nominate' then
  if not leader_ok or owner_arg is null or distributor_arg is null or recipient_arg is null or recipient_arg !~ '^[0-9A-Z]{14}$'
   or not exists(select 1 from sispro_private.comms_institution_roles r where r.institution=inst and r.uid=distributor_arg and r.role='distributor')
  then raise exception 'MNI access denied' using errcode='42501';end if;
  select v.* into strict c from sispro_private.mni_vault_credentials v
   join sispro_private.comms_institution_memberships m on m.institution=v.institution and m.uid=v.owner_uid
     and m.cabinet_id is not distinct from v.cabinet
   where v.institution=inst and v.owner_uid=owner_arg and v.court='TJES' and v.degree=degree_arg
     and v.operation='consultarAvisosPendentes' and v.revision=revision_arg
     and m.role_name in ('pgm','procurador-geral','procurador','procuradora','advogado','advogada');
  insert into sispro_private.mni_notice_poll_grants(institution,court,degree,credential,credential_revision,leader,distributor,recipient)
   values(inst,'TJES',degree_arg,c.id,c.revision,actor,distributor_arg,recipient_arg) returning * into g;
  return jsonb_build_object('grant',g.id,'pendingConsent',true);
 end if;
 select q.* into g from sispro_private.mni_notice_poll_grants q where q.institution=inst and q.court='TJES' and q.degree=degree_arg for update;
 if not found then return null;end if;
 select * into c from sispro_private.mni_vault_credentials where id=g.credential;
 if not leader_ok and (c.owner_uid is distinct from actor or c.cabinet is distinct from cab)
 then
  if action_arg='status' then return null;end if;
  raise exception 'MNI access denied' using errcode='42501';
 end if;
 if action_arg='status' then
  return jsonb_build_object('grant',g.id,'revision',g.credential_revision,'role',case when c.owner_uid=actor then 'holder' else 'leader' end,
   'state',case when exists(select 1 from sispro_private.mni_poll_eligible e where e.id=g.id) then 'active'
    when c.revision=g.credential_revision and g.consented_at is null
     and exists(select 1 from sispro_private.comms_institution_leadership l where l.institution=inst and l.uid=g.leader)
     and exists(select 1 from sispro_private.comms_institution_roles r where r.institution=inst and r.uid=g.distributor and r.role='distributor')
     and exists(select 1 from sispro_private.comms_institution_memberships m where m.institution=inst and m.uid=c.owner_uid
       and m.cabinet_id is not distinct from c.cabinet and m.role_name in ('pgm','procurador-geral','procurador','procuradora','advogado','advogada'))
    then 'pendingConsent' else 'inactive' end,'lastResult',g.last_result,'recipient',g.recipient,
    'holderName',(select p.display_name from public.sispro_profiles p where p.user_id=c.owner_uid),
    'distributorName',(select p.display_name from public.sispro_profiles p where p.user_id=g.distributor));
 end if;
 if g.id is distinct from grant_arg or g.credential_revision is distinct from revision_arg
 then raise exception 'Grant changed' using errcode='40001';end if;
 if action_arg='revoke' then
  delete from sispro_private.mni_notice_poll_grants where id=g.id;
  return jsonb_build_object('revoked',true);
 end if;
 if c.owner_uid is distinct from actor or c.cabinet is distinct from cab or c.revision is distinct from revision_arg
  or not exists(select 1 from sispro_private.comms_institution_memberships m where m.institution=inst and m.uid=actor
    and m.cabinet_id is not distinct from c.cabinet and m.role_name in ('pgm','procurador-geral','procurador','procuradora','advogado','advogada'))
  or g.consented_at is not null
  or not exists(select 1 from sispro_private.comms_institution_leadership l where l.institution=inst and l.uid=g.leader)
  or not exists(select 1 from sispro_private.comms_institution_roles r where r.institution=inst and r.uid=g.distributor and r.role='distributor')
 then raise exception 'MNI access denied' using errcode='42501';end if;
 update sispro_private.mni_notice_poll_grants set consented_at=clock_timestamp(),next_run_at=clock_timestamp()
 where id=g.id;
 return jsonb_build_object('consented',true);
end $$;
revoke all on function public.sispro_mni_poll_grant_v1(text,text,uuid,uuid,text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.sispro_mni_poll_grant_v1(text,text,uuid,uuid,text,uuid,uuid) to authenticated;

-- Claims are short, leased, never tied to a fabricated human session, and bounded globally.
create function public.sispro_mni_poll_worker_v1(action_arg text,job_arg uuid default null,lease_arg uuid default null,
 rows_arg jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare g sispro_private.mni_notice_poll_grants%rowtype; e sispro_private.mni_poll_eligible%rowtype;
 inserted integer; failure_count integer; actor_name text; t timestamptz:=clock_timestamp();
begin
 if action_arg is null or action_arg not in ('claim','open','finish','retry') or
  (action_arg='finish') is distinct from (rows_arg is not null)
 then raise exception 'Invalid job request' using errcode='22023';end if;
 if action_arg='claim' then
  if job_arg is not null or lease_arg is not null then raise exception 'Invalid claim' using errcode='22023';end if;
  perform pg_catalog.pg_advisory_xact_lock(822692711,271110);
  if (select count(*) from sispro_private.mni_poll_eligible v where v.lease_until>t)>=4 then return null;end if;
  select q.* into g from sispro_private.mni_notice_poll_grants q
   where q.next_run_at<=t and (q.lease_until is null or q.lease_until<=t)
   and exists(select 1 from sispro_private.mni_poll_eligible v where v.id=q.id)
   and not exists(select 1 from sispro_private.mni_poll_eligible v where v.institution=q.institution and v.lease_until>t)
   order by q.next_run_at,q.id limit 1 for update skip locked;
  if not found then return null;end if;
  update sispro_private.mni_notice_poll_grants set lease=gen_random_uuid(),lease_until=t+interval '60 seconds'
   where id=g.id returning * into g;
  return jsonb_build_object('id',g.id,'lease',g.lease);
 end if;
 select * into g from sispro_private.mni_notice_poll_grants where id=job_arg and lease=lease_arg and lease_until>t for update;
 if not found then return null;end if;
 select * into e from sispro_private.mni_poll_eligible where id=g.id;
 if not found then
  update sispro_private.mni_notice_poll_grants set lease=null,lease_until=null where id=g.id;
  return null;
 end if;
 if action_arg='open' then
  return jsonb_build_object('institution',e.institution,'cabinet',e.cabinet,'owner',e.owner_uid,'court',e.court,
   'degree',e.degree,'operation','consultarAvisosPendentes','sealed',e.sealed,'recipient',e.recipient);
 end if;
 if action_arg='retry' then
  failure_count:=least(g.failures+1,8);
  update sispro_private.mni_notice_poll_grants set failures=failure_count,last_result='retry',
   next_run_at=t+make_interval(secs=>least(3600,60*(1<<failure_count))),lease=null,lease_until=null where id=g.id;
  return jsonb_build_object('recorded',true);
 end if;
 if jsonb_typeof(rows_arg) is distinct from 'array' or jsonb_array_length(rows_arg)>1000
   or octet_length(rows_arg::text)>240000 then raise exception 'Invalid notice batch' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(rows_arg) x where jsonb_typeof(x) is distinct from 'object')
 then raise exception 'Invalid notice batch' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(rows_arg) x where
   not (x ?& array['id','process','type','classCode','availableAt']) or
   (x-array['id','process','type','classCode','availableAt'])<>'{}'::jsonb or
   exists(select 1 from jsonb_each(x) a where jsonb_typeof(a.value) is distinct from 'string') or
   (x->>'id') !~ '^[0-9]{15}$' or (x->>'process') !~ '^[0-9]{20}$' or (x->>'process')='00000000000000000000' or
   mod((substring(x->>'process',1,7)||substring(x->>'process',10)||substring(x->>'process',8,2))::numeric,97)<>1 or
   (x->>'classCode') !~ '^[0-9]{1,10}$' or (x->>'availableAt') !~ '^[0-9]{14}$' or
   (x->>'type') not in ('','CIT','INT','NOT','VIS','URG','PTA')) or
   (select count(distinct x->>'id') from jsonb_array_elements(rows_arg) x)<>jsonb_array_length(rows_arg)
 then raise exception 'Invalid notice batch' using errcode='22023';end if;
 select p.display_name into strict actor_name from public.sispro_profiles p where p.user_id=e.owner_uid and p.active;
 insert into sispro_private.comms_enabled(institution,active) values(e.institution,false) on conflict do nothing;
 insert into sispro_private.comms_grants(institution,uid,role,active) values(e.institution,e.distributor,'distributor',false) on conflict do nothing;
 insert into sispro_private.comms_items(institution,distributor,process_number,kind,subject,source,reference,process_class,history)
 select e.institution,e.distributor,r->>'process',
   case r->>'type' when 'CIT' then 'Citação' when 'INT' then 'Intimação' when 'NOT' then 'Notificação'
    when 'VIS' then 'Vista' when 'URG' then 'Urgente' when 'PTA' then 'Pauta' else 'Comunicação' end,
   'Aviso pendente MNI','mni-aviso',e.court||':'||e.degree||':'||(r->>'id'),'Código CNJ '||(r->>'classCode'),
   jsonb_build_array(jsonb_build_object('actor','Sispro · MNI','at',t,'action','Listagem automática sem ciência','credentialHolder',actor_name))
 from jsonb_array_elements(rows_arg) r on conflict on constraint comms_source_reference_unique do nothing;
 get diagnostics inserted=row_count;
 if exists(select 1 from jsonb_array_elements(rows_arg) r join sispro_private.comms_items i
  on i.institution=e.institution and i.source='mni-aviso' and i.reference=e.court||':'||e.degree||':'||(r->>'id')
  where i.process_number is distinct from r->>'process')
 then raise exception 'Conflicting MNI identifier' using errcode='23505';end if;
 update sispro_private.mni_notice_poll_grants set failures=0,last_result='ok',next_run_at=t+interval '15 minutes',
  lease=null,lease_until=null where id=g.id;
 return jsonb_build_object('added',inserted);
end $$;
revoke all on function public.sispro_mni_poll_worker_v1(text,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.sispro_mni_poll_worker_v1(text,uuid,uuid,jsonb) to service_role;
commit;

