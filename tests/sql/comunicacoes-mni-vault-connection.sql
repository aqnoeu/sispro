begin;
insert into auth.users values
 ('ab000000-0000-4000-8500-000000000001'),('ab000000-0000-4000-8500-000000000002');
insert into public.sispro_profiles(user_id) select id from auth.users where id::text like 'ab000000-%';
insert into public.sispro_institutions(id,name) values
 ('bb000000-0000-4000-8500-000000000001','Conexão A'),
 ('bb000000-0000-4000-8500-000000000002','Conexão B');
insert into public.sispro_roles(id,institution_id,name) values
 ('eb000000-0000-4000-8500-000000000001','bb000000-0000-4000-8500-000000000001','Procurador'),
 ('eb000000-0000-4000-8500-000000000002','bb000000-0000-4000-8500-000000000002','Advogado');
insert into public.sispro_cabinets(id,institution_id) values
 ('cb000000-0000-4000-8500-000000000001','bb000000-0000-4000-8500-000000000001');
insert into public.sispro_members(user_id,institution_id,role_id,cabinet_id)
select u.id,r.institution_id,r.id,case when right(u.id::text,1)='1' then 'cb000000-0000-4000-8500-000000000001'::uuid end
from auth.users u join public.sispro_roles r on r.id=('eb000000-0000-4000-8500-00000000000'||right(u.id::text,1))::uuid
where u.id::text like 'ab000000-%';
insert into public.sispro_institution_mechanics values
 ('bb000000-0000-4000-8500-000000000001','processos',true),('bb000000-0000-4000-8500-000000000002','processos',true);
insert into public.sispro_permissions values
 ('eb000000-0000-4000-8500-000000000001','processos',2),('eb000000-0000-4000-8500-000000000002','processos',2);
do $$
declare a uuid:='ab000000-0000-4000-8500-000000000001';
 b uuid:='ab000000-0000-4000-8500-000000000002';
 sid uuid:='db000000-0000-4000-8500-000000000001';
 fixture text:='v1.'||repeat('A',16)||'.'||repeat('B',22)||'.'||repeat('C',22);
 sa jsonb; sb jsonb; ra uuid; rn uuid; rb uuid;
begin
 if has_function_privilege('authenticated','public.sispro_mni_vault_write_v1(text,text,text,uuid,uuid,text,jsonb,uuid,text)','EXECUTE')
 then raise exception 'Authenticated can write vault';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 sa:=public.sispro_mni_vault_status_v1('standard','1')->'scope';
 if sa->>'cabinet' is distinct from 'cb000000-0000-4000-8500-000000000001' then raise exception 'Wrong cabinet';end if;
 if public.sispro_mni_vault_write_v1('standard','1','reserve',a,sid,'aal1',sa,null,null)->>'reserved' is distinct from 'true'
  or public.sispro_mni_vault_write_v1('standard','2','reserve',a,sid,'aal1',sa,null,null)->>'reserved' is distinct from 'false'
  then raise exception 'Rate window not enforced';end if;
 ra:=(public.sispro_mni_vault_write_v1('standard','1','save',a,sid,'aal1',sa,null,fixture)->>'revision')::uuid;
 perform set_config('request.jwt.claim.sub',b::text,true);
 sb:=public.sispro_mni_vault_status_v1('standard','1')->'scope';
 if sb->>'cabinet' is not null or public.sispro_mni_vault_status_v1('standard','1')->>'revision' is not null then
  raise exception 'Other vault visible';end if;
 begin
  perform public.sispro_mni_vault_write_v1('standard','1','revoke',b,sid,'aal1',sa,ra,null);
  raise exception 'Cross-owner revoke accepted';
 exception when insufficient_privilege then null;end;
 rb:=(public.sispro_mni_vault_write_v1('standard','1','save',b,sid,'aal1',sb,null,fixture)->>'revision')::uuid;
 rn:=(public.sispro_mni_vault_write_v1('standard','1','save',a,sid,'aal1',sa,ra,fixture)->>'revision')::uuid;
 if rn is null or rn=ra then raise exception 'Replacement must rotate revision';end if;
 begin
  perform public.sispro_mni_vault_write_v1('standard','1','revoke',a,sid,'aal1',sa,ra,null);
  raise exception 'Stale revoke accepted';
 exception when serialization_failure then null;end;
 perform public.sispro_mni_vault_write_v1('standard','1','revoke',a,sid,'aal1',sa,rn,null);
 begin
  perform public.sispro_mni_vault_write_v1('standard','1','save',a,sid,'aal1',sa,rn,fixture);
  raise exception 'Late request resurrected credential';
 exception when serialization_failure then null;end;
 if public.sispro_mni_vault_status_v1('standard','1')->>'revision' is distinct from rb::text
  then raise exception 'Other connection changed';end if;
 if (select count(*) from sispro_private.mni_vault_events where owner_uid=a)<>3
  then raise exception 'Expected credential lifecycle audit events';end if;
end $$;
rollback;
