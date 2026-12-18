-- Fictitious Postgres integration: provisioning and privilege boundaries.
begin;
insert into public.sispro_institutions(id,name) values
 ('ba000000-0000-4000-8500-000000000001','Cofre A'),
 ('ba000000-0000-4000-8500-000000000002','Cofre B');
insert into public.sispro_cabinets(id,institution_id) values
 ('ca000000-0000-4000-8500-000000000001','ba000000-0000-4000-8500-000000000001'),
 ('ca000000-0000-4000-8500-000000000002','ba000000-0000-4000-8500-000000000002');
insert into auth.users values ('aa000000-0000-4000-8500-000000000001');
do $$
declare i uuid:='ba000000-0000-4000-8500-000000000001';
 j uuid:='ba000000-0000-4000-8500-000000000002';
 a uuid:='ca000000-0000-4000-8500-000000000001';
 b uuid:='ca000000-0000-4000-8500-000000000002';
 u uuid:='aa000000-0000-4000-8500-000000000001';
 sealed_test text:='v1.'||repeat('A',16)||'.'||repeat('B',22)||'.'||repeat('C',22);
begin
 if not exists(select 1 from sispro_private.mni_institution_vaults where institution=i)
    or not exists(select 1 from sispro_private.mni_institution_vaults where institution=j)
    or not exists(select 1 from sispro_private.mni_cabinet_vaults where institution=i and cabinet=a)
    or not exists(select 1 from sispro_private.mni_cabinet_vaults where institution=j and cabinet=b)
    or exists(select 1 from sispro_private.mni_vault_credentials where institution in (i,j))
  then raise exception 'Expected empty isolated scopes'; end if;
 if has_table_privilege('authenticated','sispro_private.mni_vault_credentials','SELECT')
    or has_table_privilege('anon','sispro_private.mni_vault_credentials','SELECT')
    or has_table_privilege('service_role','sispro_private.mni_vault_credentials','UPDATE')
  then raise exception 'Unexpected direct vault privilege'; end if;
 begin
  insert into sispro_private.mni_vault_credentials(institution,cabinet,owner_uid,court,degree,operation,sealed,verified_at)
  values(i,b,u,'TJES','1','consultarAvisosPendentes',sealed_test,now());
  raise exception 'Foreign cabinet accepted';
 exception when foreign_key_violation then null;end;
 insert into sispro_private.mni_vault_credentials(institution,cabinet,owner_uid,court,degree,operation,sealed,verified_at)
 values(i,a,u,'TJES','1','consultarAvisosPendentes',sealed_test,now()),(i,null,u,'TJES','1','consultarAvisosPendentes',sealed_test,now());
 if (select count(*) from sispro_private.mni_vault_credentials where institution=i)<>2 then
  raise exception 'Institution and cabinet expected separate rows';end if;
end $$;
rollback;
