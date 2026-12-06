-- Uses the ephemeral PostgreSQL instance only; no fixture records persist.
begin;
do $$
declare i uuid; j uuid; c uuid; d uuid; u uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
 s uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()]; r uuid[]; a jsonb; p jsonb; w jsonb; z jsonb;
 k int; limited boolean; id_value text; month text:='2026-12';
 fixture jsonb:='{"data":"2026-12-02","categoria":"Judicial","processo":"QA","parte":"Fictícia","atividade":"Contestação"}';
begin
 if has_table_privilege('authenticated','sispro_private.productivity_books','SELECT') or has_function_privilege('anon','public.sispro_productivity_official(text,text,jsonb)','EXECUTE') then raise exception 'Unauthorized direct privileges';end if;
 insert into public.sispro_institutions(name) values('QA produtividade '||gen_random_uuid()) returning id into i;
 insert into public.sispro_institutions(name) values('QA produtividade '||gen_random_uuid()) returning id into j;
 insert into public.sispro_cabinets(institution_id,name) values(i,'Cabinet A') returning id into c;
 insert into public.sispro_cabinets(institution_id,name) values(j,'Cabinet B') returning id into d;
 update public.sispro_roles set name='Procurador-Geral' where institution_id=i and name='PGM';
 r:=array[(select id from public.sispro_roles where institution_id=i and name='Procurador'),(select id from public.sispro_roles where institution_id=j and name='Procurador'),(select id from public.sispro_roles where institution_id=i and name='Procurador-Geral')];
 insert into public.sispro_institution_mechanics(institution_id,mechanic_id,enabled)
 select x,m,true from unnest(array[i,j]) x cross join unnest(array['processos','prazos']) m
 on conflict(institution_id,mechanic_id) do update set enabled=true;
 insert into public.sispro_permissions(role_id,mechanic_id,access_level)
 select x,m,3 from unnest(r) x cross join unnest(array['processos','prazos']) m
 on conflict(role_id,mechanic_id) do update set access_level=3;
 for k in 1..4 loop
  insert into auth.users(id,email,created_at,is_anonymous,encrypted_password) values(u[k],u[k]||'@example.invalid',now(),false,'fixture');
  insert into auth.sessions(id,user_id,created_at) values(s[k],u[k],clock_timestamp());
  insert into public.sispro_profiles(user_id,display_name,role,active) values(u[k],'QA','user',true);
  insert into public.sispro_members(institution_id,user_id,role_id,cabinet_id)
  values(case when k=3 then j else i end,u[k],r[case when k=3 then 2 when k=4 then 3 else 1 end],case when k=3 then d when k=4 then null else c end);
 end loop;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u[1],'role','authenticated','session_id',s[1],'is_anonymous',false)::text,true);
 limited:=false;begin perform public.sispro_productivity_official('capability',null);exception when insufficient_privilege then limited:=true;end;
 if not limited then raise exception 'Feature did not default to disabled';end if;
 execute 'reset role';
 insert into sispro_private.productivity_enabled(institution_id,approved) values(i,true),(j,true);
 execute 'set local role authenticated';
 a:=public.sispro_productivity_official('capability',null);
 p:=jsonb_build_object('scopeVersion',a->>'scopeVersion');
 w:=public.sispro_productivity_official('save',month,p||jsonb_build_object('expected','0','id',null,'row',fixture));
 id_value:=w->'rows'->0->>'id';
 if id_value is null or jsonb_array_length(w->'rows')<>1 then raise exception 'Save failed';end if;
 limited:=false;begin perform public.sispro_productivity_official('save',month,p||jsonb_build_object('expected','0','id',null,'row',fixture));exception when sqlstate 'PT409' then limited:=true;end;
 if not limited then raise exception 'Stale revision accepted';end if;
 limited:=false;begin perform public.sispro_productivity_official('institution',month,p);exception when insufficient_privilege then limited:=true;end;
 if not limited then raise exception 'Cabinet accessed institution report';end if;
 for k in 2..4 loop
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u[k],'role','authenticated','session_id',s[k],'is_anonymous',false)::text,true);
  a:=public.sispro_productivity_official('capability',null);
  p:=jsonb_build_object('scopeVersion',a->>'scopeVersion');
  if k=4 then
   z:=public.sispro_productivity_official('institution',month,p);
   if z->>'judicial' is distinct from '1' or z?'rows' then raise exception 'Leadership aggregate isolation';end if;
  else
   z:=public.sispro_productivity_official('list',month,p);
   if jsonb_array_length(z->'rows')<>(case when k=2 then 1 else 0 end) then raise exception 'Cabinet isolation';end if;
   if k=2 then
    z:=public.sispro_productivity_official('close',month,p||jsonb_build_object('expected',z->>'revision'));
    if z->>'closed' is distinct from 'true' then raise exception 'Close failed';end if;
    limited:=false;begin perform public.sispro_productivity_official('remove',month,p||jsonb_build_object('expected',z->>'revision','id',id_value));exception when sqlstate 'PT409' then limited:=true;end;
    if not limited then raise exception 'Closed period accepted write';end if;
   end if;
  end if;
 end loop;
 execute 'reset role';
end $$;
select 'Produtividade oficial: escopo, concorrência, compartilhamento e fechamento aprovados' as result;
rollback;
