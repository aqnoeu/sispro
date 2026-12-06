begin;
do $$
declare data jsonb; denied boolean; rev bigint;
begin
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000001',true);
 update public.sispro_test_pgm_workspaces set data='{"agenda":{"restrito":{}},"processos":{"existente":{}}}';
 data:=public.sispro_pgm_read_workspace();
 if data->'data' ? 'agenda' or not (data->'data'->'processos' ? 'existente') then raise exception 'Incorrect workspace permissions'; end if;
 denied:=false;
 begin perform public.sispro_pgm_write_workspace(1,'{"agenda":{}}'); exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Write outside permissions';end if;
 rev:=public.sispro_pgm_write_workspace(1,'{"processos":{"atualizado":{}}}');
 if rev<>2 or not exists(select 1 from public.sispro_test_pgm_workspaces w where w.data->'agenda' ? 'restrito') then raise exception 'Existing records were not preserved';end if;
 denied:=false;begin perform public.sispro_pgm_write_workspace(1,'{"processos":{}}');exception when serialization_failure then denied:=true;end;
 if not denied then raise exception 'Stale write allowed';end if;
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000002',true);
 denied:=false;begin perform public.sispro_pgm_read_workspace();exception when insufficient_privilege then denied:=true;end;
 if not denied then raise exception 'Another user read the isolated workspace';end if;
end $$;
rollback;
