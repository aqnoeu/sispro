-- Candidata oficial, aditiva, sem habilitar nenhuma instituição.
create table if not exists sispro_private.productivity_enabled (
 institution_id uuid primary key references public.sispro_institutions(id), approved boolean not null default false
);
create table if not exists sispro_private.productivity_books (
 institution_id uuid not null, cabinet_id uuid not null, month text not null check(month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 revision uuid not null default gen_random_uuid(), rows jsonb not null default '[]', closed boolean not null default false,
 foreign key(institution_id,cabinet_id) references public.sispro_cabinets(institution_id,id),
 primary key(institution_id,cabinet_id,month),
 check(jsonb_typeof(rows)='array' and jsonb_array_length(rows)<=250 and octet_length(rows::text)<=262144)
);
alter table sispro_private.productivity_enabled enable row level security;
alter table sispro_private.productivity_books enable row level security;
revoke all on sispro_private.productivity_enabled,sispro_private.productivity_books from public,anon,authenticated;

create or replace function sispro_private.productivity_official(action_arg text, month_arg text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ctx jsonb; cid uuid; iid uuid; lvl int; book sispro_private.productivity_books%rowtype; row_value jsonb; row_id text;
        selection int; source_id text; ws jsonb; deadline jsonb; pending jsonb; normalized jsonb;
        existing jsonb; entries jsonb:='[]'; touched boolean:=false; report jsonb; count_rows int;
begin
 ctx:=sispro_private.productivity_context();
 cid:=(ctx->>'cabinetId')::uuid;iid:=(ctx->>'institutionId')::uuid;lvl:=(ctx->>'level')::int;
 if not exists(select 1 from sispro_private.productivity_enabled x where x.institution_id=iid and x.approved) then
  raise exception 'Access denied' using errcode='42501';
 end if;
 if action_arg='capability' and month_arg is null and payload='{}'::jsonb then
  return jsonb_build_object('available',true,'scopeVersion',ctx->>'scopeVersion','canAccessCabinet',cid is not null,'institutionReports',(ctx->>'institutionReports')::boolean);
 end if;
 if month_arg is null or month_arg !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>200000 then
  raise exception 'Dados inválidos' using errcode='22023';end if;
 if payload->>'scopeVersion' is distinct from ctx->>'scopeVersion' then raise sqlstate 'PT409' using message='Lotação alterada';end if;
 payload:=payload-'scopeVersion';
 if action_arg='institution' then
  if not (ctx->>'institutionReports')::boolean then raise exception 'Access denied' using errcode='42501';end if;
  if payload<>'{}'::jsonb then raise exception 'Dados inválidos' using errcode='22023';end if;
  select jsonb_build_object('judicial',count(*) filter(where a->>'categoria'='Judicial'),
   'extrajudicial',count(*) filter(where a->>'categoria'='Extrajudicial'),'total',count(*))
   into report from sispro_private.productivity_books b cross join lateral jsonb_array_elements(b.rows) a
   where b.institution_id=iid and b.month=month_arg;
  return report;
 end if;
 if cid is null then raise exception 'Access denied' using errcode='42501';end if;
 if action_arg in ('suggest','capture') then
  ws:=public.sispro_read_workspace()->'data'->'prazos';
  for source_id,deadline in select key,value from jsonb_each(coalesce(ws,'{}')) loop
   if deadline->'minuta'->>'status'='concluida' and coalesce(deadline->'minuta'->>'atualizadoEm','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,6})?Z
    row_value:=jsonb_build_object('sourceId',source_id,'data',to_char((deadline->'minuta'->>'atualizadoEm')::timestamptz at time zone 'America/Sao_Paulo','YYYY-MM-DD'),
      'categoria','Judicial','atividade',left(btrim(coalesce(deadline->>'item','')),200),'parte',left(btrim(coalesce(deadline->>'parte','')),300),
      'processo',left(btrim(coalesce(deadline->>'processo','')),100));
    if left(row_value->>'data',7)=month_arg and coalesce(row_value->>'atividade','')<>'' and coalesce(row_value->>'processo','')<>'' then
     entries:=entries||jsonb_build_array(row_value);
    end if;
    exception when datetime_field_overflow or invalid_datetime_format then null;end;
   end if;
  end loop;
 end if;
 if action_arg not in ('list','suggest','save','remove','import','capture','close') or action_arg is null then raise exception 'Dados inválidos' using errcode='22023';end if;
 if action_arg in ('list','suggest') then
  if payload<>'{}'::jsonb then raise exception 'Dados inválidos' using errcode='22023';end if;
  select * into book from sispro_private.productivity_books b where b.institution_id=iid and b.cabinet_id=cid and b.month=month_arg;
 else
  if lvl<2 or (action_arg in ('remove','close') and lvl<3) then raise exception 'Access denied' using errcode='42501';end if;
  if not payload ? 'expected' or (payload - array['expected','id','row','rows','sourceId'])<>'{}'::jsonb then raise exception 'Dados inválidos' using errcode='22023';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(iid::text||':'||cid::text||':'||month_arg,0));
  select * into book from sispro_private.productivity_books b where b.institution_id=iid and b.cabinet_id=cid and b.month=month_arg for update;
  if coalesce(book.revision::text,'0') is distinct from payload->>'expected' or coalesce(book.closed,false) then
   raise sqlstate 'PT409' using message='Conflito de revisão ou competência fechada';end if;
 end if;
 if action_arg='suggest' then
  return coalesce((select jsonb_agg(e) from jsonb_array_elements(entries) e
   where not exists(select 1 from jsonb_array_elements(coalesce(book.rows,'[]')) a where a->>'sourceId'=e->>'sourceId')),'[]');
 end if;
 existing:=coalesce(book.rows,'[]');
 if action_arg='list' then null;
 elsif action_arg='close' then
  if jsonb_array_length(existing)=0 then raise sqlstate 'PT409' using message='Competência vazia';end if;
  book.closed:=true;touched:=true;
 elsif action_arg='remove' then
  select coalesce(jsonb_agg(a),'[]') into book.rows from jsonb_array_elements(existing) a where a->>'id' is distinct from payload->>'id';
  if jsonb_array_length(existing)=jsonb_array_length(book.rows) then raise sqlstate 'PT409' using message='Registro não localizado';end if;
  touched:=true;
 else
  if action_arg='save' then pending:=jsonb_build_array(payload->'row');row_id:=payload->>'id';
  elsif action_arg='import' then pending:=payload->'rows';
  else
   source_id:=payload->>'sourceId';
   if exists(select 1 from jsonb_array_elements(existing) a where a->>'sourceId'=source_id) then raise sqlstate 'PT409' using message='Minuta já registrada';end if;
   select e into row_value from jsonb_array_elements(entries) e where e->>'sourceId'=source_id;
   if row_value is null then raise sqlstate 'PT409' using message='Minuta indisponível';end if;
   pending:=jsonb_build_array(row_value-'sourceId');
  end if;
  if pending is null or jsonb_typeof(pending)<>'array' or jsonb_array_length(pending) not between 1 and 50 then raise exception 'Lote inválido' using errcode='22023';end if;
  for row_value in select value from jsonb_array_elements(pending) loop
   if jsonb_typeof(row_value)<>'object' or not row_value ?& array['data','categoria','processo','parte','atividade'] or (row_value-array['data','categoria','processo','parte','atividade'])<>'{}' or
      exists(select 1 from jsonb_each(row_value) where jsonb_typeof(value)<>'string') or
      coalesce(row_value->>'categoria','') not in ('Judicial','Extrajudicial') or btrim(coalesce(row_value->>'atividade',''))='' or
      length(row_value->>'atividade')>200 or length(row_value->>'processo')>100 or length(row_value->>'parte')>300 or
      coalesce(row_value->>'data','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or left(row_value->>'data',7)<>month_arg or
      to_char((row_value->>'data')::date,'YYYY-MM-DD')<>row_value->>'data' then raise exception 'Lançamento inválido' using errcode='22023';end if;
   normalized:=jsonb_build_object('data',row_value->>'data','categoria',row_value->>'categoria','atividade',btrim(row_value->>'atividade'),'parte',btrim(row_value->>'parte'),'processo',btrim(row_value->>'processo'));
   if action_arg='import' and exists(select 1 from jsonb_array_elements(existing) a where lower((a-array['id','sourceId'])::text)=lower(normalized::text)) then continue;end if;
   if action_arg='save' and row_id is not null then
    select ord::int-1 into selection from jsonb_array_elements(existing) with ordinality a(value,ord) where value->>'id'=row_id;
    if selection is null then raise sqlstate 'PT409' using message='Registro não localizado';end if;
    existing:=jsonb_set(existing,array[selection::text],normalized||jsonb_build_object('id',row_id,'sourceId',(existing->selection)->>'sourceId'));
   else
    existing:=existing||jsonb_build_array(normalized||jsonb_build_object('id',gen_random_uuid(),'sourceId',source_id));
   end if;
   touched:=true;
  end loop;
  book.rows:=existing;
 end if;
 book.rows:=coalesce(book.rows,'[]');
 if touched then
  if jsonb_array_length(book.rows)>250 or octet_length(book.rows::text)>262144 then raise sqlstate 'PT413' using message='Limite da competência';end if;
  if sispro_private.productivity_context() is distinct from ctx or
     not exists(select 1 from sispro_private.productivity_enabled x where x.institution_id=iid and x.approved) then
   raise exception 'Access denied' using errcode='42501';end if;
  insert into sispro_private.productivity_books(institution_id,cabinet_id,month,rows,closed) values(iid,cid,month_arg,book.rows,coalesce(book.closed,false))
  on conflict(institution_id,cabinet_id,month) do update set rows=excluded.rows, closed=excluded.closed,revision=gen_random_uuid()
  returning * into book;
 end if;
 return jsonb_build_object('revision',coalesce(book.revision::text,'0'),'rows',book.rows,'closed',coalesce(book.closed,false),'canWrite',lvl>=2,'canDelete',lvl>=3);
end;
$$;
revoke all on function sispro_private.productivity_official(text,text,jsonb) from public,anon,authenticated;
grant execute on function sispro_private.productivity_official(text,text,jsonb) to authenticated;
create or replace function public.sispro_productivity_official(action_arg text,month_arg text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$
select sispro_private.productivity_official(action_arg,month_arg,payload)
$$;
revoke all on function public.sispro_productivity_official(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_productivity_official(text,text,jsonb) to authenticated;
 then
    begin
    row_value:=jsonb_build_object('sourceId',source_id,'data',to_char((deadline->'minuta'->>'atualizadoEm')::timestamptz at time zone 'America/Sao_Paulo','YYYY-MM-DD'),
      'categoria','Judicial','atividade',left(btrim(coalesce(deadline->>'item','')),200),'parte',left(btrim(coalesce(deadline->>'parte','')),300),
      'processo',left(btrim(coalesce(deadline->>'processo','')),100));
    if left(row_value->>'data',7)=month_arg and coalesce(row_value->>'atividade','')<>'' and coalesce(row_value->>'processo','')<>'' then
     entries:=entries||jsonb_build_array(row_value);
    end if;
   end if;
  end loop;
 end if;
 if action_arg not in ('list','suggest','save','remove','import','capture','close') or action_arg is null then raise exception 'Dados inválidos' using errcode='22023';end if;
 if action_arg in ('list','suggest') then
  if payload<>'{}'::jsonb then raise exception 'Dados inválidos' using errcode='22023';end if;
  select * into book from sispro_private.productivity_books b where b.institution_id=iid and b.cabinet_id=cid and b.month=month_arg;
 else
  if lvl<2 or (action_arg in ('remove','close') and lvl<3) then raise exception 'Access denied' using errcode='42501';end if;
  if not payload ? 'expected' or (payload - array['expected','id','row','rows','sourceId'])<>'{}'::jsonb then raise exception 'Dados inválidos' using errcode='22023';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(iid::text||':'||cid::text||':'||month_arg,0));
  select * into book from sispro_private.productivity_books b where b.institution_id=iid and b.cabinet_id=cid and b.month=month_arg for update;
  if coalesce(book.revision::text,'0') is distinct from payload->>'expected' or coalesce(book.closed,false) then
   raise sqlstate 'PT409' using message='Conflito de revisão ou competência fechada';end if;
 end if;
 if action_arg='suggest' then
  return coalesce((select jsonb_agg(e) from jsonb_array_elements(entries) e
   where not exists(select 1 from jsonb_array_elements(coalesce(book.rows,'[]')) a where a->>'sourceId'=e->>'sourceId')),'[]');
 end if;
 existing:=coalesce(book.rows,'[]');
 if action_arg='list' then null;
 elsif action_arg='close' then
  if jsonb_array_length(existing)=0 then raise sqlstate 'PT409' using message='Competência vazia';end if;
  book.closed:=true;touched:=true;
 elsif action_arg='remove' then
  select coalesce(jsonb_agg(a),'[]') into book.rows from jsonb_array_elements(existing) a where a->>'id' is distinct from payload->>'id';
  if jsonb_array_length(existing)=jsonb_array_length(book.rows) then raise sqlstate 'PT409' using message='Registro não localizado';end if;
  touched:=true;
 else
  if action_arg='save' then pending:=jsonb_build_array(payload->'row');row_id:=payload->>'id';
  elsif action_arg='import' then pending:=payload->'rows';
  else
   source_id:=payload->>'sourceId';
   if exists(select 1 from jsonb_array_elements(existing) a where a->>'sourceId'=source_id) then raise sqlstate 'PT409' using message='Minuta já registrada';end if;
   select e into row_value from jsonb_array_elements(entries) e where e->>'sourceId'=source_id;
   if row_value is null then raise sqlstate 'PT409' using message='Minuta indisponível';end if;
   pending:=jsonb_build_array(row_value-'sourceId');
  end if;
  if pending is null or jsonb_typeof(pending)<>'array' or jsonb_array_length(pending) not between 1 and 50 then raise exception 'Lote inválido' using errcode='22023';end if;
  for row_value in select value from jsonb_array_elements(pending) loop
   if jsonb_typeof(row_value)<>'object' or not row_value ?& array['data','categoria','processo','parte','atividade'] or (row_value-array['data','categoria','processo','parte','atividade'])<>'{}' or
      exists(select 1 from jsonb_each(row_value) where jsonb_typeof(value)<>'string') or
      coalesce(row_value->>'categoria','') not in ('Judicial','Extrajudicial') or btrim(coalesce(row_value->>'atividade',''))='' or
      length(row_value->>'atividade')>200 or length(row_value->>'processo')>100 or length(row_value->>'parte')>300 or
      coalesce(row_value->>'data','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or left(row_value->>'data',7)<>month_arg or
      to_char((row_value->>'data')::date,'YYYY-MM-DD')<>row_value->>'data' then raise exception 'Lançamento inválido' using errcode='22023';end if;
   normalized:=jsonb_build_object('data',row_value->>'data','categoria',row_value->>'categoria','atividade',btrim(row_value->>'atividade'),'parte',btrim(row_value->>'parte'),'processo',btrim(row_value->>'processo'));
   if action_arg='import' and exists(select 1 from jsonb_array_elements(existing) a where lower((a-array['id','sourceId'])::text)=lower(normalized::text)) then continue;end if;
   if action_arg='save' and row_id is not null then
    select ord::int-1 into selection from jsonb_array_elements(existing) with ordinality a(value,ord) where value->>'id'=row_id;
    if selection is null then raise sqlstate 'PT409' using message='Registro não localizado';end if;
    existing:=jsonb_set(existing,array[selection::text],normalized||jsonb_build_object('id',row_id,'sourceId',(existing->selection)->>'sourceId'));
   else
    existing:=existing||jsonb_build_array(normalized||jsonb_build_object('id',gen_random_uuid(),'sourceId',source_id));
   end if;
   touched:=true;
  end loop;
  book.rows:=existing;
 end if;
 book.rows:=coalesce(book.rows,'[]');
 if touched then
  if jsonb_array_length(book.rows)>250 or octet_length(book.rows::text)>262144 then raise sqlstate 'PT413' using message='Limite da competência';end if;
  if sispro_private.productivity_context() is distinct from ctx or
     not exists(select 1 from sispro_private.productivity_enabled x where x.institution_id=iid and x.approved) then
   raise exception 'Access denied' using errcode='42501';end if;
  insert into sispro_private.productivity_books(institution_id,cabinet_id,month,rows,closed) values(iid,cid,month_arg,book.rows,coalesce(book.closed,false))
  on conflict(institution_id,cabinet_id,month) do update set rows=excluded.rows, closed=excluded.closed,revision=gen_random_uuid()
  returning * into book;
 end if;
 return jsonb_build_object('revision',coalesce(book.revision::text,'0'),'rows',book.rows,'closed',coalesce(book.closed,false),'canWrite',lvl>=2,'canDelete',lvl>=3);
end;
$$;
revoke all on function sispro_private.productivity_official(text,text,jsonb) from public,anon,authenticated;
grant execute on function sispro_private.productivity_official(text,text,jsonb) to authenticated;
create or replace function public.sispro_productivity_official(action_arg text,month_arg text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$
select sispro_private.productivity_official(action_arg,month_arg,payload)
$$;
revoke all on function public.sispro_productivity_official(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.sispro_productivity_official(text,text,jsonb) to authenticated;
