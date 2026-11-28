-- Additive isolated library; no existing records or permissions modified.
create table sispro_private.minuta_library(
 id uuid primary key default gen_random_uuid(),
 owner_uid uuid not null references auth.users(id) on delete cascade,
 mode text not null check(mode in ('standard','pgm')),
 institution_id uuid references public.sispro_institutions(id),
 cabinet_id uuid,
 scope text not null check(scope in ('personal','cabinet','institution')),
 kind text not null check(kind in ('model','snippet','header','signature')),
 title text not null check(length(btrim(title)) between 1 and 120),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=800000),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now(),
 foreign key(institution_id,cabinet_id) references public.sispro_cabinets(institution_id,id),
 check(scope='personal' or (mode='standard' and institution_id is not null)),
 check(scope<>'cabinet' or cabinet_id is not null)
);
alter table sispro_private.minuta_library enable row level security;
revoke all on sispro_private.minuta_library from public,anon,authenticated;
create index on sispro_private.minuta_library(owner_uid,mode);
create index on sispro_private.minuta_library(institution_id,scope,cabinet_id);
create function sispro_private.minuta_library_call(mode_arg text, action_arg text, entry_arg jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); iid uuid; cid uuid; mid uuid; rid uuid; count_members integer; pl integer; pr integer; institution_name text; role_name text; user_name text; item sispro_private.minuta_library%rowtype; id_arg uuid; rev_arg uuid; requested_scope text; result jsonb;
begin
 if uid is null or not sispro_private.session_valid() then raise exception 'Access denied' using errcode='42501'; end if;
 select display_name into user_name from public.sispro_profiles where user_id=uid;
 if mode_arg='pgm' then
   if not sispro_private.is_ceo() or not exists(select 1 from public.sispro_test_pgm_workspaces where user_id=uid and active) then raise exception 'Access denied' using errcode='42501';end if;
   pl:=3;pr:=3;institution_name:='Procuradoria de Teste';role_name:='Procurador';
 elsif mode_arg='standard' and not sispro_private.is_ceo() then
   select count(*) into count_members from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id is not distinct from m.institution_id join public.sispro_institutions i on i.id=m.institution_id and i.active and not i.is_test where m.user_id=uid and m.active and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
   -- The current operational workspace has no explicit institution switch; fail closed on ambiguity.
   if count_members<>1 then raise exception 'Institution context unavailable' using errcode='42501'; end if;
   select m.id,m.institution_id,m.cabinet_id,m.role_id,i.name,r.name into mid,iid,cid,rid,institution_name,role_name from public.sispro_members m join public.sispro_roles r on r.id=m.role_id and r.active and r.institution_id=m.institution_id join public.sispro_institutions i on i.id=m.institution_id and i.active and not i.is_test where m.user_id=uid and m.active and (m.cabinet_id is null or exists(select 1 from public.sispro_cabinets c where c.id=m.cabinet_id and c.institution_id=i.id and c.active));
   select coalesce(max(p.access_level) filter(where p.mechanic_id='processos'),0),coalesce(max(p.access_level) filter(where p.mechanic_id='prazos'),0) into pl,pr from public.sispro_permissions p join public.sispro_institution_mechanics im on im.institution_id=iid and im.mechanic_id=p.mechanic_id and im.enabled where p.role_id=rid;
 else raise exception 'Access denied' using errcode='42501';end if;
 if pl<1 or pr<1 then raise exception 'Access denied' using errcode='42501';end if;
 if action_arg='list' then
  select coalesce(jsonb_agg(to_jsonb(l) order by l.updated_at desc),'[]'::jsonb) into result from sispro_private.minuta_library l where l.mode=mode_arg and l.institution_id is not distinct from iid and ((l.scope='personal' and l.owner_uid=uid and l.cabinet_id is not distinct from cid) or (mode_arg='standard' and (l.scope='institution' or (l.scope='cabinet' and l.cabinet_id=cid))));
  return jsonb_build_object('entries',result,'context',jsonb_build_object('institution',institution_name,'role',role_name,'name',user_name,'canWrite',pr>=2,'canShare',mode_arg='standard' and pr>=3,'canCabinet',mode_arg='standard' and pr>=3 and cid is not null,'uid',uid));
 end if;
 if pr<2 then raise exception 'Access denied' using errcode='42501';end if;
 if action_arg='save' then
  requested_scope:=entry_arg->>'scope';
  if requested_scope not in ('personal','cabinet','institution') or requested_scope is null or (requested_scope<>'personal' and (mode_arg<>'standard' or pr<3)) or (requested_scope='cabinet' and cid is null) then raise exception 'Access denied' using errcode='42501';end if;
  if entry_arg->>'kind' not in ('model','snippet','header','signature') or jsonb_typeof(entry_arg->'payload') is distinct from 'object' or octet_length((entry_arg->'payload')::text)>800000 or length(btrim(entry_arg->>'title')) not between 1 and 120 then raise exception 'Invalid entry';end if;
  if entry_arg->>'id' is null then
   perform pg_advisory_xact_lock(hashtextextended(uid::text||mode_arg,0));
   if (select count(*) from sispro_private.minuta_library where owner_uid=uid and mode=mode_arg)>=100 then raise exception 'Library limit';end if;
   insert into sispro_private.minuta_library(owner_uid,mode,institution_id,cabinet_id,scope,kind,title,payload) values(uid,mode_arg,iid,case when requested_scope='institution' then null else cid end,requested_scope,entry_arg->>'kind',btrim(entry_arg->>'title'),entry_arg->'payload') returning * into item;
  else
   id_arg:=(entry_arg->>'id')::uuid;rev_arg:=(entry_arg->>'revision')::uuid;
   update sispro_private.minuta_library l set title=btrim(entry_arg->>'title'),payload=entry_arg->'payload',revision=gen_random_uuid(),updated_at=now() where l.id=id_arg and l.revision=rev_arg and l.owner_uid=uid and l.mode=mode_arg and l.institution_id is not distinct from iid and l.scope=requested_scope and l.kind=entry_arg->>'kind' and (l.scope='institution' or l.cabinet_id is not distinct from cid) returning * into item;
   if not found then raise exception 'Access denied or revision conflict' using errcode='42501';end if;
  end if;
  return to_jsonb(item);
 elsif action_arg='delete' then
  delete from sispro_private.minuta_library l where l.id=(entry_arg->>'id')::uuid and l.revision=(entry_arg->>'revision')::uuid and l.owner_uid=uid and l.mode=mode_arg and l.institution_id is not distinct from iid and (l.scope='institution' or l.cabinet_id is not distinct from cid) and (l.scope='personal' or pr>=3) returning * into item;
  if not found then raise exception 'Access denied or revision conflict' using errcode='42501';end if;
  return jsonb_build_object('deleted',true);
 else raise exception 'Invalid operation';end if;
end $$;
revoke all on function sispro_private.minuta_library_call(text,text,jsonb) from public,anon,authenticated;
grant execute on function sispro_private.minuta_library_call(text,text,jsonb) to authenticated;
create function public.sispro_minuta_library(mode_arg text,action_arg text,entry_arg jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$ select sispro_private.minuta_library_call(mode_arg,action_arg,entry_arg) $$;
revoke all on function public.sispro_minuta_library(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_minuta_library(text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
