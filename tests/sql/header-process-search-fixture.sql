-- Extends process-history-fixture.sql; no credentials or real records.
create table sispro_private.comms_items (
 institution uuid not null, assignee uuid, process_number text not null, status text not null
);
insert into sispro_private.comms_items values
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','0000001-00.2026.8.08.0011','received'),
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','0000002-00.2026.8.08.0011','returned');
insert into public.sispro_profiles values ('00000000-0000-0000-0000-000000000004','Membro Fictício','user',null,true);
insert into public.sispro_members values ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000011',true);
update public.sispro_workspaces set data='{"processos":{"caso":{"numero":"0000001-00.2026.8.08.0011","ownerName":"ANA FICTICIA","responsavel":"Nome cadastrado","parte":"Parte de teste","classe":"Procedimento comum","valorCausa":"R$ 15.000,00"}},"prazos":{}}'
 where user_id='00000000-0000-0000-0000-000000000001';
