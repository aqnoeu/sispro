begin;
do $$
declare ctx jsonb; p jsonb; denied boolean;
begin
 if has_function_privilege('anon','public.sispro_institutional_context(text)','execute') then raise exception 'Anonymous membership access'; end if;
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000001',true);
 ctx:=public.sispro_institutional_context('pgm');
 if ctx->>'roleName'<>'Procurador' or ctx->'levels'->>'processos'<>'2' then raise exception 'Actual role not enforced'; end if;
 p:=public.sispro_professional_profile('pgm','read');
 if p->'profile'->>'oab'<>'123' or not (p->>'contextKey' like 'standard:%') or (p->>'operationsEnabled')::boolean then raise exception 'Scoped profile not preserved'; end if;
 denied:=false;begin perform public.sispro_institutional_context('standard');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'CEO impersonation';end if;
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000002',true);
 ctx:=public.sispro_institutional_context('standard');
 if ctx->'levels'->>'processos'<>'2' then raise exception 'Institution without parity';end if;
 if public.sispro_professional_profile('standard','read')->'profile'<>'{}'::jsonb then raise exception 'Cross-user professional data'; end if;
 denied:=false;begin perform public.sispro_institutional_context('pgm');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Ordinary user took CEO route';end if;
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000001',true);
 update public.sispro_test_pgm_workspaces set active=false where user_id=auth.uid();
 denied:=false;begin perform public.sispro_institutional_context('pgm');exception when insufficient_privilege then denied:=true;end;if not denied then raise exception 'Revoked subprofile';end if;
end $$;
rollback;
