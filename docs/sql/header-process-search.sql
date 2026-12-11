-- Candidate. Adds only a projection API; it does not grant access to other workspaces or Drive.
begin;

create index process_search_communication_number
 on sispro_private.comms_items (institution,(regexp_replace(process_number,'[^0-9]','','g')))
 where status in ('assigned','received') and assignee is not null;

create function sispro_private.header_process_search(mode_arg text, digits_arg text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 actor jsonb; inst uuid; uid uuid:=auth.uid();
 records jsonb; case_row jsonb; n integer; display_number text; responsible text; has_assignment boolean:=false;
begin
 if uid is null or not coalesce(sispro_private.session_valid(),false)
    or digits_arg is null or digits_arg !~ '^[0-9]{20}$' then
   raise exception 'Busca indisponível' using errcode='42501';
 end if;
 -- Reuse the verified context and row visibility that the case history uses.
 actor:=sispro_private.process_history_actor(mode_arg);
 inst:=(actor->>'institutionId')::uuid;
 if coalesce((actor->'levels'->>'processos')::int,0)<1 then return null; end if;

 if inst is not null then
   -- There is no canonical owner for conflicting assignments. Never promote OCR
   -- suggestions, old returned assignments, or a name supplied by the browser.
   select count(*)>0, case when count(distinct q.assignee)=1 then max(p.display_name) end into has_assignment,responsible
   from sispro_private.comms_items q
   left join public.sispro_profiles p on p.user_id=q.assignee and p.active
     and exists (select 1 from public.sispro_members m
       where m.user_id=q.assignee and m.institution_id=inst and m.active)
   where q.institution=inst and regexp_replace(q.process_number,'[^0-9]','','g')=digits_arg
     and q.status in ('assigned','received') and q.assignee is not null;
 end if;

 if mode_arg='pgm' then
   select w.data->'processos' into records from public.sispro_test_pgm_workspaces w where w.user_id=uid and w.active;
 else
   select w.data->'processos' into records from public.sispro_workspaces w where w.user_id=uid;
 end if;
 if jsonb_typeof(records)='object' then
   select count(*), (jsonb_agg(r.value)->0) into n,case_row from (select value from jsonb_each(records) r
   where r.value->>'numero' ~ '^[0-9 .-]{20,40}$'
     and regexp_replace(r.value->>'numero','[^0-9]','','g')=digits_arg
     and sispro_private.process_history_visible(r.value,actor) limit 2) r;
 end if;

 display_number:=substring(digits_arg,1,7)||'-'||substring(digits_arg,8,2)||'.'||substring(digits_arg,10,4)||'.'||
     substring(digits_arg,14,1)||'.'||substring(digits_arg,15,2)||'.'||substring(digits_arg,17,4);
 if n=1 and coalesce((actor->'levels'->>'autos')::int,0)>=1 then
   return jsonb_build_object('kind','full','number',display_number,'routeNumber',case_row->>'numero',
     'responsible',coalesce(responsible,nullif(left(btrim(case_row->>'responsavel'),180),'')),
     'party',nullif(left(btrim(case_row->>'parte'),240),''),
     'caseClass',coalesce(nullif(left(btrim(case_row->>'classe'),160),''),nullif(left(btrim(case_row->>'classeProcessual'),160),'')),
     'caseValue',nullif(left(btrim(case_row->>'valorCausa'),48),''));
 end if;
 if n=1 or has_assignment then
   return jsonb_build_object('kind','restricted','number',display_number,
     'responsible',coalesce(responsible,case when n=1 then nullif(left(btrim(case_row->>'responsavel'),180),'') end));
 end if;
 return null;
end $$;

create function public.sispro_header_process_search(mode_arg text, digits_arg text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select sispro_private.header_process_search(mode_arg,digits_arg)
$$;
revoke all on function sispro_private.header_process_search(text,text), public.sispro_header_process_search(text,text) from public,anon,authenticated;
grant execute on function sispro_private.header_process_search(text,text), public.sispro_header_process_search(text,text) to authenticated;
commit;
