import test from 'node:test'
import assert from 'node:assert/strict'
import {canAccess,canOpenRoute} from '../src/utils/mechanicAccess.js'
for(const n of [0,1,2,3])test('nível '+n,()=>{
 const u={isCloud:true,profileMode:'standard',levels:{processos:n,jurisprudencia:n}}
 assert.equal(canAccess(u,'processos'),n>=1)
 assert.equal(canAccess(u,'processos',2),n>=2)
 assert.equal(canAccess(u,'processos',3),n>=3)
 assert.equal(canOpenRoute(u,'/processos'),n>=1)
 assert.equal(canOpenRoute(u,'/jurisprudencia/cadastro'),n>=2)
 assert.equal(canOpenRoute(u,'/processos/123/autos'),false)
 assert.equal(canAccess(u,'unknown'),false)
})
test('PGM usa as mesmas permissões do vínculo padrão, sem herdar o acesso de CEO',()=>{
 assert.equal(canAccess({isCloud:true,profileMode:'ceo'},'processos',3),true)
 for(const n of [0,1,2,3]) for(const profileMode of ['pgm','standard']) assert.equal(canAccess({isCloud:true,profileMode,levels:{processos:n}},'processos',3),n===3)
})

test('Minutas exige leitura de processos e prazos e não integra painel CEO',()=>{
 for(const processos of [0,1,2,3])for(const prazos of [0,1,2,3])assert.equal(canOpenRoute({isCloud:true,profileMode:'standard',levels:{processos,prazos}},'/minutas'),processos>=1&&prazos>=1)
 assert.equal(canOpenRoute({isCloud:true,profileMode:'ceo'},'/minutas'),false)
 assert.equal(canOpenRoute({isCloud:true,profileMode:'pgm',levels:{processos:1,prazos:1}},'/minutas'),true)
 assert.equal(canOpenRoute(null,'/minutas'),false)
})

 test('perfil operacional de Procurador no ambiente de teste não acessa administração',()=>{
 const u={isCloud:true,profileMode:'pgm',isAdmin:false,role:'Procurador',levels:{processos:3,prazos:3,agenda:3,jurisprudencia:3,autos:3}};
 for(const m of ['usuarios','setores','gabinetes','unknown'])assert.equal(canAccess(u,m),false);
 for(const path of ['/usuarios','/setores','/gabinetes'])assert.equal(canOpenRoute(u,path),false);
 for(const path of ['/','/processos','/prazos','/agenda','/jurisprudencia','/minutas','/configuracoes'])assert.equal(canOpenRoute(u,path),true);
 });

test('cadastro em lote de Minutas exige escrita de processos e prazos',()=>{
 for(const [p,z] of [[1,2],[2,1],[0,3]])assert.equal(canOpenRoute({isCloud:true,levels:{processos:p,prazos:z}},'/minutas/lote'),false);
 assert.equal(canOpenRoute({isCloud:true,levels:{processos:2,prazos:2}},'/minutas/lote'),true);
});
