-- Candidate only: enables no institution and does not import, open, or acknowledge notices.
begin;
do $$
declare legacy name; matches integer;
begin
 select min(c.conname::text)::name,count(*) into legacy,matches
 from pg_catalog.pg_constraint c
 where c.conrelid='sispro_private.comms_items'::regclass and c.contype='c'
 and pg_catalog.pg_get_constraintdef(c.oid) like '%documento-recebido%'
 and pg_catalog.pg_get_constraintdef(c.oid) like '%due IS NOT NULL%';
 if matches<>1 then raise exception 'Restrição de origem anterior não reconhecida';end if;
 execute format('alter table sispro_private.comms_items drop constraint %I',legacy);
end $$;
alter table sispro_private.comms_items add constraint comms_source_data_check check(
 source is null or (
   source in ('oficio','comunicacao-interna','documento-recebido') and due is not null
   and length(reference) between 1 and 120
 ) or (source='mni-aviso' and reference ~ '^TJES:[12]:[0-9]{15}$' and (status in ('new','returned') or due is not null))
);

-- The service role receives only normalized data from the fixed, approved server transport.
-- Verified viewer claims are supplied by that server after the access RPC accepts the signed JWT.
create function public.sispro_mni_notice_ingest_v1(institution_arg uuid,distributor_arg uuid,
 actor_arg uuid,session_arg uuid,aal_arg text,mode_arg text,court_arg text,degree_arg text,rows_arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor_name text; inserted integer; authz jsonb; prev_claims text; prev_sub text;
begin
 if actor_arg is null or session_arg is null or aal_arg not in ('aal1','aal2') or aal_arg is null
    or court_arg is distinct from 'TJES' or degree_arg not in ('1','2') or degree_arg is null
    or jsonb_typeof(rows_arg) is distinct from 'array' then
  raise exception 'Importação MNI indisponível' using errcode='22023'; end if;
 if jsonb_array_length(rows_arg)>1000 or octet_length(rows_arg::text)>240000 then
  raise exception 'Lote inválido' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(rows_arg) x where jsonb_typeof(x) is distinct from 'object') then
  raise exception 'Lote inválido' using errcode='22023';end if;
 if exists(select 1 from jsonb_array_elements(rows_arg) x
   where not (x ?& array['id','process','type','classCode','availableAt'])
    or (x - array['id','process','type','classCode','availableAt']) <> '{}'::jsonb
    or exists(select 1 from jsonb_each(x) a where jsonb_typeof(a.value) is distinct from 'string')
    or (x->>'id') !~ '^[0-9]{15}$' or (x->>'process') !~ '^[0-9]{20}$'
    or (x->>'process') = '00000000000000000000'
    or mod((substring(x->>'process',1,7)||substring(x->>'process',10)||substring(x->>'process',8,2))::numeric,97)<>1
    or (x->>'classCode') !~ '^[0-9]{1,10}$' or (x->>'availableAt') !~ '^[0-9]{14}$'
    or (x->>'type') not in ('','CIT','INT','NOT','VIS','URG','PTA'))
   or (select count(distinct x->>'id') from jsonb_array_elements(rows_arg) x)<>jsonb_array_length(rows_arg) then
  raise exception 'Lote inválido' using errcode='22023';end if;

 prev_claims:=current_setting('request.jwt.claims',true);
 prev_sub:=current_setting('request.jwt.claim.sub',true);
 perform set_config('request.jwt.claim.sub',actor_arg::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor_arg,'session_id',session_arg,'aal',aal_arg,'is_anonymous',false)::text,true);
 authz:=public.sispro_communication_v3(mode_arg,'access','{}'::jsonb);
 perform set_config('request.jwt.claims',coalesce(prev_claims,''),true);
 perform set_config('request.jwt.claim.sub',coalesce(prev_sub,''),true);
 if not exists(select 1 from jsonb_array_elements(authz->'triageInstitutions') x where x->>'id'=institution_arg::text)
    or not exists(select 1 from sispro_private.comms_institution_roles g
      where g.institution=institution_arg and g.uid=distributor_arg and g.role='distributor') then
  raise exception 'Importação MNI indisponível' using errcode='42501';end if;
 select p.display_name into actor_name from public.sispro_profiles p where p.user_id=actor_arg and p.active;
 if actor_name is null then raise exception 'Importação MNI indisponível' using errcode='42501';end if;

 insert into sispro_private.comms_enabled(institution,active) values(institution_arg,false) on conflict (institution) do nothing;
 insert into sispro_private.comms_grants(institution,uid,role,active) values(institution_arg,distributor_arg,'distributor',false)
 on conflict (institution,uid) do nothing;
 -- Do not overwrite assignment, return, or deadline on repeated pulls.
 insert into sispro_private.comms_items(institution,distributor,process_number,kind,subject,source,reference,process_class,history)
 select institution_arg,distributor_arg,r->>'process',
   case r->>'type' when 'CIT' then 'Citação' when 'INT' then 'Intimação' when 'NOT' then 'Notificação'
    when 'VIS' then 'Vista' when 'URG' then 'Urgente' when 'PTA' then 'Pauta' else 'Comunicação' end,
   'Aviso pendente MNI','mni-aviso',court_arg||':'||degree_arg||':'||(r->>'id'),'Código CNJ '||(r->>'classCode'),
   jsonb_build_array(jsonb_build_object('actor',actor_name,'at',now(),'action','Importada da listagem MNI, sem ciência'))
 from jsonb_array_elements(rows_arg) r
 on conflict on constraint comms_source_reference_unique do nothing;
 get diagnostics inserted=row_count;
 if exists(select 1 from jsonb_array_elements(rows_arg) r join sispro_private.comms_items i
  on i.institution=institution_arg and i.source='mni-aviso'
  and i.reference=court_arg||':'||degree_arg||':'||(r->>'id')
  where i.process_number is distinct from r->>'process')
 then raise exception 'Referência MNI conflita com processo existente' using errcode='23505';end if;

 return jsonb_build_object('added',inserted);
end $$;
revoke all on function public.sispro_mni_notice_ingest_v1(uuid,uuid,uuid,uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_mni_notice_ingest_v1(uuid,uuid,uuid,uuid,text,text,text,text,jsonb) to service_role;

-- Existing assignment and receipt rules remain authoritative. MNI delivers no deadline.
-- The distributor supplies an independently confirmed date; no automatic calculation or science.
create function public.sispro_mni_notice_assign_v1(mode_arg text,entry_arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q sispro_private.comms_items; uid_arg uuid:=auth.uid(); authz jsonb; d date;
begin
 authz:=public.sispro_communication_v3(mode_arg,'access','{}'::jsonb);
 if jsonb_typeof(entry_arg) is distinct from 'object' or (entry_arg - array['id','revision','assignee','due'])<>'{}'::jsonb
   or not(entry_arg ?& array['id','revision','assignee','due']) or coalesce(entry_arg->>'due','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 then raise exception 'Informe o vencimento confirmado' using errcode='22023';end if;
 d:=(entry_arg->>'due')::date;
 select * into q from sispro_private.comms_items where id=(entry_arg->>'id')::uuid and source='mni-aviso' for update;
 if not found or not exists(select 1 from jsonb_array_elements(authz->'triageInstitutions') x where x->>'id'=q.institution::text)
   or (q.distributor is distinct from uid_arg and not exists(
     select 1 from sispro_private.comms_institution_leadership l where l.institution=q.institution and l.uid=uid_arg))
   or q.status not in ('new','returned') then raise exception 'Comunicação indisponível' using errcode='42501';end if;
 if q.revision is distinct from (entry_arg->>'revision')::bigint then
   raise exception 'Comunicação alterada. Atualize a fila.' using errcode='40001';end if;
 update sispro_private.comms_items set due=d where id=q.id;
 return public.sispro_communication_v3(mode_arg,'assign',entry_arg-'due');
end $$;
revoke all on function public.sispro_mni_notice_assign_v1(text,jsonb) from public,anon;
grant execute on function public.sispro_mni_notice_assign_v1(text,jsonb) to authenticated;
commit;
