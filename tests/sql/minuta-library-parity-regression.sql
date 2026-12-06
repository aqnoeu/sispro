-- Insert a historical personal template before the migration, then run the migration.
\i docs/sql/minuta-library.sql
insert into sispro_private.minuta_library(id,owner_uid,mode,scope,kind,title,payload)
values ('ffffffff-0000-4000-8000-000000000501','ffffffff-0000-4000-8000-000000000001','pgm','personal','model','Modelo histórico fictício','{"texto":"preservado"}');
\i docs/sql/minuta-library-parity.sql
begin;
do $$
declare r jsonb; wrong boolean;
begin
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000001',true);
 r:=public.sispro_minuta_library('pgm','list');
 if jsonb_array_length(r->'entries')<>1 or r->'entries'->0->>'id'<>'ffffffff-0000-4000-8000-000000000501' or (r->'context'->>'canShare')::boolean then
  raise exception 'Historical entry, or role parity, did not survive';
 end if;
 update public.sispro_permissions set access_level=3 where role_id='ffffffff-0000-4000-8000-000000000201' and mechanic_id='prazos';
 r:=public.sispro_minuta_library('pgm','list');
 if not (r->'context'->>'canShare')::boolean then raise exception 'Sharing unavailable despite real level'; end if;
 perform public.sispro_minuta_library('pgm','save',jsonb_build_object('contextKey',r->'context'->>'key',
  'scope','institution','kind','model','title','Comum','payload','{}'::jsonb));
 perform set_config('request.jwt.claim.sub','ffffffff-0000-4000-8000-000000000002',true);
 r:=public.sispro_minuta_library('standard','list');
 if jsonb_array_length(r->'entries')<>1 or r->'entries'->0->>'title'<>'Comum' then raise exception 'Personal disclosure or sharing mismatch'; end if;
 wrong:=false;begin perform public.sispro_minuta_library('pgm','list');exception when insufficient_privilege then wrong:=true;end;
 if not wrong then raise exception 'Ordinary user entered reserved mode'; end if;
end $$;
rollback;
