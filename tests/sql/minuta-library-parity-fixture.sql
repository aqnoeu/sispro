-- Isolated fixture only: create personal template before the parity migration.
insert into sispro_private.minuta_library(id,owner_uid,mode,scope,kind,title,payload)
values ('ffffffff-0000-4000-8000-000000000501','ffffffff-0000-4000-8000-000000000001','pgm','personal','model','Modelo histórico fictício','{"texto":"preservado"}');
