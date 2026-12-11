do $$
begin
  if has_function_privilege('anon','public.sispro_header_process_search(text,text)','EXECUTE') then raise exception 'Anonymous execute'; end if;
  if has_table_privilege('authenticated','sispro_private.comms_items','SELECT') then raise exception 'Direct access to communications'; end if;
end $$;
set role authenticated;
do $$
declare result jsonb;
begin
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","active":true,"autos":1}',true);
  result:=public.sispro_header_process_search('standard','00000010020268080011');
  if result is distinct from '{"kind":"full","number":"0000001-00.2026.8.08.0011","routeNumber":"0000001-00.2026.8.08.0011","responsible":"Ana Fictícia","party":"Parte de teste","caseClass":"Procedimento comum","caseValue":"R$ 15.000,00"}'::jsonb then raise exception 'Full result mismatch %',result; end if;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","active":true,"autos":0}',true);
  result:=public.sispro_header_process_search('standard','00000010020268080011');
  if result is distinct from '{"kind":"restricted","number":"0000001-00.2026.8.08.0011","responsible":"Ana Fictícia"}'::jsonb then raise exception 'Owner without Autos received %',result; end if;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004","active":true,"autos":3}',true);
  result:=public.sispro_header_process_search('standard','00000010020268080011');
  if result is distinct from '{"kind":"restricted","number":"0000001-00.2026.8.08.0011","responsible":"Ana Fictícia"}'::jsonb then raise exception 'Cross-cabinet response mismatch %',result; end if;
  if public.sispro_header_process_search('standard','00000020020268080011') is not null then raise exception 'Returned communication was treated as an assignment'; end if;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","active":true,"autos":3}',true);
  if public.sispro_header_process_search('standard','00000010020268080011') is not null then raise exception 'Cross-institution disclosure'; end if;
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004","active":false,"autos":3}',true);
  begin
    perform public.sispro_header_process_search('standard','00000010020268080011');
    raise exception 'Revoked session accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
