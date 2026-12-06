-- Share the same institutional library logic without deleting or publishing personal templates.
begin;
with membership as (
 select m.user_id,m.institution_id,m.cabinet_id,count(*) over(partition by m.user_id) matches
 from public.sispro_members m
 join public.sispro_institutions i on i.id=m.institution_id and i.active and i.is_test
 join public.sispro_roles r on r.id=m.role_id and r.institution_id=i.id and r.active
 join public.sispro_profiles p on p.user_id=m.user_id and p.active and p.platform_role='ceo'
 join public.sispro_test_pgm_workspaces w on w.user_id=m.user_id and w.active
 where m.active and (select count(*) from public.sispro_institutions where active and is_test)=1
 and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active))
)
update sispro_private.minuta_library l set mode='standard',institution_id=m.institution_id,cabinet_id=m.cabinet_id
from membership m where m.matches=1 and m.user_id=l.owner_uid and l.mode='pgm'
 and l.scope='personal' and l.institution_id is null and l.cabinet_id is null;

create or replace function sispro_private.minuta_library_call(mode_arg text, action_arg text, entry_arg jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); iid uuid; cid uuid; mid uuid; rid uuid; membership jsonb; pl integer; pr integer; institution_name text; role_name text; user_name text; item sispro_private.minuta_library%rowtype; id_arg uuid; rev_arg uuid; requested_scope text; context_key text; result jsonb;
begin
 if uid is null or not sispro_private.session_valid() then raise exception 'Access denied' using errcode='42501'; end if;
 select display_name into user_name from public.sispro_profiles where user_id=uid;
 membership:=sispro_private.institutional_context_for_mode(mode_arg);
 iid:=(membership->>'institutionId')::uuid; cid:=(membership->>'cabinetId')::uuid;
 mid:=(membership->>'memberId')::uuid; rid:=(membership->>'roleId')::uuid;
 institution_name:=membership->>'institutionName'; role_name:=membership->>'roleName';
 pl:=coalesce((membership->'levels'->>'processos')::int,0);
 pr:=coalesce((membership->'levels'->>'prazos')::int,0);
 if pl<1 or pr<1 then raise exception 'Access denied' using errcode='42501';end if;
 context_key:='standard:'||uid::text||':'||coalesce(mid::text,'')||':'||coalesce(iid::text,'')||':'||coalesce(cid::text,'')||':'||coalesce(rid::text,'');
 if action_arg='list' then
  select coalesce(jsonb_agg(to_jsonb(l) order by l.updated_at desc),'[]'::jsonb) into result from sispro_private.minuta_library l where l.mode='standard' and l.institution_id is not distinct from iid and ((l.scope='personal' and l.owner_uid=uid and l.cabinet_id is not distinct from cid) or ((l.scope='institution' or (l.scope='cabinet' and l.cabinet_id=cid))));
  return jsonb_build_object('entries',result,'context',jsonb_build_object('institution',institution_name,'role',role_name,'name',user_name,'canWrite',pr>=2,'canShare',pr>=3,'canCabinet',pr>=3 and cid is not null,'uid',uid,'key',context_key));
 end if;
 if entry_arg->>'contextKey' is distinct from context_key then raise exception 'Institution context changed' using errcode='42501';end if;
 if pr<2 then raise exception 'Access denied' using errcode='42501';end if;
 if action_arg='save' then
  requested_scope:=entry_arg->>'scope';
  if requested_scope not in ('personal','cabinet','institution') or requested_scope is null or (requested_scope<>'personal' and (pr<3)) or (requested_scope='cabinet' and cid is null) then raise exception 'Access denied' using errcode='42501';end if;
  if entry_arg->>'kind' not in ('model','snippet','header','signature') or jsonb_typeof(entry_arg->'payload') is distinct from 'object' or octet_length((entry_arg->'payload')::text)>800000 or length(btrim(entry_arg->>'title')) not between 1 and 120 then raise exception 'Invalid entry';end if;
  if entry_arg->>'id' is null then
   perform pg_advisory_xact_lock(hashtextextended(uid::text||'standard',0));
   if (select count(*) from sispro_private.minuta_library where owner_uid=uid and mode='standard')>=100 then raise exception 'Library limit';end if;
   insert into sispro_private.minuta_library(owner_uid,mode,institution_id,cabinet_id,scope,kind,title,payload) values(uid,'standard',iid,case when requested_scope='institution' then null else cid end,requested_scope,entry_arg->>'kind',btrim(entry_arg->>'title'),entry_arg->'payload') returning * into item;
  else
   id_arg:=(entry_arg->>'id')::uuid;rev_arg:=(entry_arg->>'revision')::uuid;
   update sispro_private.minuta_library l set title=btrim(entry_arg->>'title'),payload=entry_arg->'payload',revision=gen_random_uuid(),updated_at=now() where l.id=id_arg and l.revision=rev_arg and l.owner_uid=uid and l.mode='standard' and l.institution_id is not distinct from iid and l.scope=requested_scope and l.kind=entry_arg->>'kind' and (l.scope='institution' or l.cabinet_id is not distinct from cid) returning * into item;
   if not found then raise exception 'Access denied or revision conflict' using errcode='42501';end if;
  end if;
  return to_jsonb(item);
 elsif action_arg='delete' then
  delete from sispro_private.minuta_library l where l.id=(entry_arg->>'id')::uuid and l.revision=(entry_arg->>'revision')::uuid and l.owner_uid=uid and l.mode='standard' and l.institution_id is not distinct from iid and (l.scope='institution' or l.cabinet_id is not distinct from cid) and (l.scope='personal' or pr>=3) returning * into item;
  if not found then raise exception 'Access denied or revision conflict' using errcode='42501';end if;
  return jsonb_build_object('deleted',true);
 else raise exception 'Invalid operation';end if;
end $$;

commit;
