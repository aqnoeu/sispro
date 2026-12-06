-- Keep all existing workspace records and revisions; use the same per-collection permissions as a standard profile.
begin;
create function public.sispro_pgm_read_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); context jsonb; d jsonb; rev bigint;
begin
 context:=sispro_private.institutional_context_for_mode('pgm');
 select w.data,w.revision into strict d,rev from public.sispro_test_pgm_workspaces w where w.user_id=actor and w.active;
 return jsonb_build_object('revision',rev,'levels',context->'levels','data',coalesce((
  select jsonb_object_agg(record.key,record.value)
  from jsonb_each(coalesce(d,'{}')) record
  where coalesce((context->'levels'->>sispro_private.collection_mechanic(record.key))::int,0)>=1),'{}'));
end $$;

create function public.sispro_pgm_write_workspace(expected_revision bigint,changes jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); context jsonb; rev bigint; k text; v jsonb;
begin
 context:=sispro_private.institutional_context_for_mode('pgm');
 if jsonb_typeof(changes) is distinct from 'object' then raise exception 'Invalid changes'; end if;
 for k,v in select key,value from jsonb_each(changes) loop
  if jsonb_typeof(v) is distinct from 'object'
   or coalesce((context->'levels'->>sispro_private.collection_mechanic(k))::int,0)<2
  then raise exception 'Access denied' using errcode='42501'; end if;
 end loop;
 select w.revision into strict rev from public.sispro_test_pgm_workspaces w where w.user_id=actor and w.active for update;
 if rev is distinct from expected_revision then raise exception 'Revision conflict' using errcode='40001'; end if;
 update public.sispro_test_pgm_workspaces set data=coalesce(data,'{}')||changes,revision=rev+1 where user_id=actor and active;
 return rev+1;
end $$;
revoke all on function public.sispro_pgm_read_workspace(),public.sispro_pgm_write_workspace(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_pgm_read_workspace(),public.sispro_pgm_write_workspace(bigint,jsonb) to authenticated;
commit;
