begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","session_id":"00000000-0000-0000-0000-000000000001","aal":"aal1"}',true);
do $$begin
 if (public.sispro_mfa_status()->>'required')::boolean then raise exception 'default must be off';end if;
 begin perform public.sispro_mfa_policy('set','administration',true);raise exception 'AAL1 policy modification allowed';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","session_id":"00000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
select public.sispro_mfa_policy('set','00000000-0000-0000-0000-000000000011',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","session_id":"00000000-0000-0000-0000-000000000002","aal":"aal1"}',true);
do $$begin
 if sispro_private.session_valid() or not (public.sispro_mfa_status()->>'required')::boolean or exists(select 1 from public.sispro_profiles) then raise exception 'AAL1 institutional bypass';end if;
 begin perform public.sispro_mfa_policy('list',null,null);raise exception 'non CEO read policy';exception when insufficient_privilege then null;end;
end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","session_id":"00000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
do $$begin if not sispro_private.session_valid() or not exists(select 1 from public.sispro_profiles) then raise exception 'AAL2 denied';end if;end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003","session_id":"00000000-0000-0000-0000-000000000003","aal":"aal1"}',true);
do $$begin if not sispro_private.session_valid() then raise exception 'other institution affected';end if;end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","session_id":"00000000-0000-0000-0000-000000000001","aal":"aal2"}',true);
select public.sispro_mfa_policy('set','administration',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004","session_id":"00000000-0000-0000-0000-000000000004","aal":"aal1"}',true);
do $$begin if sispro_private.session_valid() then raise exception 'internal administration bypass';end if;end$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001","session_id":"00000000-0000-0000-0000-000000000001","aal":"aal1"}',true);
do $$begin if sispro_private.session_valid() then raise exception 'CEO bypass';end if;end$$;
reset role;
delete from auth.mfa_factors where user_id='00000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002","session_id":"00000000-0000-0000-0000-000000000002","aal":"aal2"}',true);
do $$begin
 if sispro_private.session_valid() or exists(select 1 from public.sispro_profiles) then raise exception 'Sessão com fator excluído ainda autorizada';end if;
 begin perform public.sispro_mfa_status();raise exception 'Status indevidamente liberado';exception when insufficient_privilege then null;end;
end$$;
rollback;
