begin;
insert into auth.users(id) select ('00000000-0000-4000-8100-00000000000'||x)::uuid from generate_series(1,5) x;
insert into public.sispro_profiles(user_id,platform_role) select id,case right(id::text,1) when '4' then 'ceo' else null end from auth.users;
insert into public.sispro_institutions(id) values ('10000000-0000-4000-8100-000000000001'),('10000000-0000-4000-8100-000000000002');
insert into public.sispro_roles(id,institution_id) values
 ('20000000-0000-4000-8100-000000000001','10000000-0000-4000-8100-000000000001'), -- PGM
 ('20000000-0000-4000-8100-000000000002','10000000-0000-4000-8100-000000000001'), -- Distribuidor
 ('20000000-0000-4000-8100-000000000003','10000000-0000-4000-8100-000000000001'), -- Procurador
 ('20000000-0000-4000-8100-000000000005','10000000-0000-4000-8100-000000000002'); -- PGM of a second institution
insert into public.sispro_members(user_id,institution_id,role_id)
select u.id,r.institution_id,r.id from auth.users u
 join public.sispro_roles r on right(r.id::text,1)=case right(u.id::text,1) when '4' then '1' else right(u.id::text,1) end;
insert into sispro_private.comms_enabled(institution,active) select id,true from public.sispro_institutions;
insert into sispro_private.comms_distributor_roles(institution,role_id,restrict_navigation,active)
 select institution_id,id,right(id::text,1)='2',true from public.sispro_roles where right(id::text,1) in ('1','2');
insert into sispro_private.comms_grants(institution,uid,role,active)
 values ('10000000-0000-4000-8100-000000000001','00000000-0000-4000-8100-000000000001','procurador',true);
set local role authenticated;
do $$
declare pgm text:='00000000-0000-4000-8100-000000000001'; dist text:='00000000-0000-4000-8100-000000000002';
 entry jsonb:='{"institution":"10000000-0000-4000-8100-000000000001","origin":"oficio","reference":"90/2026","process":"1/2026","type":"Ofício","subject":"Teste cargos","due":"2026-12-23"}';
 id1 text; id2 text; j jsonb;
begin
 perform set_config('request.jwt.claim.sub',pgm,true);
 j:=public.sispro_communication('access','{}');
 if j is distinct from '{"roles":["distributor","procurador"],"distributorOnly":false}'::jsonb then raise exception 'PGM sem fluxo duplo ou com menu indevidamente restrito: %',j; end if;
 id1:=public.sispro_communication('register',entry)->>'id';
 if id1 is null or jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>1 then raise exception 'PGM não cadastrou no próprio fluxo'; end if;
 perform set_config('request.jwt.claim.sub',dist,true);
 j:=public.sispro_communication('access','{}');
 if j is distinct from '{"roles":["distributor"],"distributorOnly":true}'::jsonb then raise exception 'Distribuidor sem restrição adequada: %',j; end if;
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'Distribuidor viu cadastro de PGM'; end if;
 begin perform public.sispro_communication('triage',jsonb_build_object('id',id1,'revision',0)); raise exception 'Distribuidor consultou outra fila'; exception when insufficient_privilege then null; end;
 id2:=public.sispro_communication('register',entry||'{"reference":"91/2026"}')->>'id';
 if id2 is null then raise exception 'Novo cargo sem concessão individual não cadastrou'; end if;
 perform public.sispro_communication('assign',jsonb_build_object('id',id2,'revision',0,'assignee',pgm));
 perform set_config('request.jwt.claim.sub',pgm,true);
 if jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>2 then raise exception 'PGM não preservou caixa pessoal e fila distribuidora'; end if;
 perform public.sispro_communication('return',jsonb_build_object('id',id2,'revision',1,'reason','Conferir dados'));
 perform set_config('request.jwt.claim.sub',dist,true);
 if public.sispro_communication('list','{}')#>>'{rows,0,status}' is distinct from 'returned' then raise exception 'devolução não voltou ao distribuidor que registrou'; end if;
 begin perform 1 from sispro_private.comms_effective_roles; raise exception 'leitura direta da view permitida'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8100-000000000003',true);
 if public.sispro_communication('access','{}')->'roles'<>'[]'::jsonb then raise exception 'Procurador sem concessão recebeu acesso'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8100-000000000004',true);
 begin perform public.sispro_communication('access','{}'); raise exception 'CEO recebeu acesso'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8100-000000000005',true);
 if public.sispro_communication('access','{}')->'roles'<>'[]'::jsonb then raise exception 'mesmo cargo em outra instituição recebeu acesso'; end if;
end $$;
reset role;
update sispro_private.comms_distributor_roles set active=false where restrict_navigation;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8100-000000000002',true);
 if public.sispro_communication('access','{}') is distinct from '{"roles":[],"distributorOnly":false}'::jsonb
  or jsonb_array_length(public.sispro_communication('list','{}')->'rows')<>0 then raise exception 'vínculo desativado manteve acesso via referência histórica'; end if;
end $$;
rollback;
