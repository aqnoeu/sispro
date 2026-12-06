import test from 'node:test'
import assert from 'node:assert/strict'
import {dashboardItems} from '../src/utils/dashboard.mjs'
const u={isCloud:true,profileMode:'pgm',levels:{processos:3,prazos:3,autos:3}},p={numero:'CNJ',prazo:'2026-12-02'},base={processo:'CNJ',vencimento:'2026-12-02',item:'Prazo',status:'Planejado'}
test('one source, independent simultaneous deadlines and protocol exclusion',()=>{
 const rows=[{...base,documentId:'a'},{...base,documentId:'b',minuta:{status:'concluida'}},{...base,documentId:'c',protocoloManual:{data:'2026-12-01'}},{...base,documentId:'d',status:'Protocolado'},{...base,documentId:'e',andamentoIntimacao:'Protocolado'}]
 const items=dashboardItems(rows,[],[p],u,'2026-12-03')
 assert.equal(items.length,2);assert.equal(items[0].href,'/minutas?prazo=a');assert.equal(items[1].href,'/processos/CNJ/autos?prazo=b');assert.equal(items[1].status,'Pendente de protocolo');assert.equal(items[0].overdue,true)
 assert.equal(dashboardItems([],[],[p],u,'2026-12-03').length,0)
})
test('restrictions and completed-but-not-protocolled deadline',()=>{const rows=[{...base,documentId:'a',status:'Concluído'}];assert.equal(dashboardItems(rows,[],[p],u,'2026-12-01')[0].done,true);assert.equal(dashboardItems(rows,[],[p],{isCloud:true,profileMode:'standard',levels:{prazos:1}},'2026-12-01')[0].href,'')})
