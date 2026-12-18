begin;
create table sispro_private.mni_vault_attempts (
 owner_uid uuid primary key references auth.users(id) on delete cascade,
 attempted_at timestamptz not null
);
create table sispro_private.mni_vault_events (
 id uuid primary key default gen_random_uuid(),
 institution uuid not null references sispro_private.mni_institution_vaults(institution) on delete cascade,
 cabinet uuid,
 owner_uid uuid not null references auth.users(id) on delete cascade,
 court text not null check(court='TJES'),
 degree text not null check(degree in ('1','2')),
 event text not null check(event in ('connected','replaced','revoked')),
 happened_at timestamptz not null default now()
);
alter table sispro_private.mni_vault_attempts enable row level security;
alter table sispro_private.mni_vault_events enable row level security;
revoke all on sispro_private.mni_vault_attempts,sispro_private.mni_vault_events from public,anon,authenticated,service_role;

create function sispro_private.mni_vault_scope(mode_arg text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare ctx jsonb; inst uuid; cab uuid; level integer;
begin
 ctx:=sispro_private.institutional_context_for_mode(mode_arg);
 inst:=(ctx->>'institutionId')::uuid; cab:=(ctx->>'cabinetId')::uuid;
 level:=coalesce((ctx->'levels'->>'processos')::integer,0);
 if mode_arg is distinct from 'standard' or auth.uid() is null or level<1
   or regexp_replace(lower(coalesce(ctx->>'roleName','')),'[^a-zà-ÿ]+','','g') not in
      ('procurador','procuradora','procuradorgeral','procuradorageral','advogado','advogada','pgm','pge')
   or not exists(select 1 from sispro_private.mni_institution_vaults where institution=inst)
   or (cab is not null and not exists(select 1 from sispro_private.mni_cabinet_vaults where institution=inst and cabinet=cab))
 then raise exception 'MNI access denied' using errcode='42501';end if;
 return jsonb_build_object('owner',auth.uid(),'institution',inst,'cabinet',cab,'member',ctx->>'memberId','role',ctx->>'roleId');
end $$;
revoke all on function sispro_private.mni_vault_scope(text) from public,anon,authenticated,service_role;

create function public.sispro_mni_vault_status_v1(mode_arg text,degree_arg text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb; row_ sispro_private.mni_vault_credentials%rowtype;
begin
 if degree_arg is null or degree_arg not in ('1','2') then raise exception 'Invalid degree' using errcode='22023';end if;
 s:=sispro_private.mni_vault_scope(mode_arg);
 select * into row_ from sispro_private.mni_vault_credentials where institution=(s->>'institution')::uuid
  and cabinet is not distinct from (s->>'cabinet')::uuid and owner_uid=(s->>'owner')::uuid and court='TJES'
  and degree=degree_arg and operation='consultarAvisosPendentes';
 return jsonb_build_object('scope',s,'revision',row_.revision,'verifiedAt',row_.verified_at);
end $$;
revoke all on function public.sispro_mni_vault_status_v1(text,text) from public,anon,authenticated,service_role;
grant execute on function public.sispro_mni_vault_status_v1(text,text) to authenticated;

-- The server supplies actor/session only after Supabase accepted the browser's signed JWT.
-- The JWT and institutional context are checked again before any mutation.
create function public.sispro_mni_vault_write_v1(mode_arg text,degree_arg text,action_arg text,
 actor_arg uuid,session_arg uuid,aal_arg text,scope_arg jsonb,revision_arg uuid,sealed_arg text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s jsonb; inst uuid; cab uuid; row_ sispro_private.mni_vault_credentials%rowtype;
 prev_claims text; prev_sub text; changed_at timestamptz; event_kind text;
begin
 if actor_arg is null or session_arg is null or aal_arg is null or aal_arg not in ('aal1','aal2')
  or degree_arg is null or degree_arg not in ('1','2') or action_arg is null or action_arg not in ('reserve','save','revoke')
  or (action_arg='save') is distinct from (sealed_arg is not null)
 then raise exception 'Invalid operation' using errcode='22023';end if;
 prev_claims:=current_setting('request.jwt.claims',true);
 prev_sub:=current_setting('request.jwt.claim.sub',true);
 perform set_config('request.jwt.claim.sub',actor_arg::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor_arg,'session_id',session_arg,'aal',aal_arg,'is_anonymous',false)::text,true);
 s:=sispro_private.mni_vault_scope(mode_arg);
 perform set_config('request.jwt.claims',coalesce(prev_claims,''),true);
 perform set_config('request.jwt.claim.sub',coalesce(prev_sub,''),true);
 if s is distinct from scope_arg then raise exception 'MNI context changed' using errcode='42501';end if;
 inst:=(s->>'institution')::uuid; cab:=(s->>'cabinet')::uuid;
 if action_arg='reserve' then
  insert into sispro_private.mni_vault_attempts as a(owner_uid,attempted_at) values(actor_arg,clock_timestamp())
   on conflict(owner_uid) do update set attempted_at=excluded.attempted_at
   where excluded.attempted_at-a.attempted_at>=interval '10 seconds'
   returning attempted_at into changed_at;
  return jsonb_build_object('reserved',changed_at is not null);
 end if;
 -- Serializes initial creation, replacement and revocation, including when no row exists.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
  concat_ws(':','sispro-mni-vault',inst::text,coalesce(cab::text,'none'),actor_arg::text,degree_arg),0));
 select * into row_ from sispro_private.mni_vault_credentials where institution=inst
  and cabinet is not distinct from cab and owner_uid=actor_arg and court='TJES' and degree=degree_arg
  and operation='consultarAvisosPendentes' for update;
 if row_.revision is distinct from revision_arg then raise exception 'MNI revision changed' using errcode='40001';end if;
 if action_arg='revoke' then
  if row_.id is null then raise exception 'MNI revision changed' using errcode='40001';end if;
  delete from sispro_private.mni_vault_credentials where id=row_.id;
  event_kind:='revoked';
 elsif row_.id is null then
  insert into sispro_private.mni_vault_credentials(institution,cabinet,owner_uid,court,degree,operation,sealed,verified_at)
   values(inst,cab,actor_arg,'TJES',degree_arg,'consultarAvisosPendentes',sealed_arg,clock_timestamp()) returning * into row_;
  event_kind:='connected';
 else
  update sispro_private.mni_vault_credentials set sealed=sealed_arg,verified_at=clock_timestamp(),revision=gen_random_uuid()
   where id=row_.id returning * into row_;
  event_kind:='replaced';
 end if;
 insert into sispro_private.mni_vault_events(institution,cabinet,owner_uid,court,degree,event)
 values(inst,cab,actor_arg,'TJES',degree_arg,event_kind);
 if action_arg='revoke' then return jsonb_build_object('revision',null,'verifiedAt',null);end if;
 return jsonb_build_object('revision',row_.revision,'verifiedAt',row_.verified_at);
end $$;
revoke all on function public.sispro_mni_vault_write_v1(text,text,text,uuid,uuid,text,jsonb,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.sispro_mni_vault_write_v1(text,text,text,uuid,uuid,text,jsonb,uuid,text) to service_role;
commit;

