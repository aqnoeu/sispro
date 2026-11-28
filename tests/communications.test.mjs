import test from 'node:test'
import assert from 'node:assert/strict'
import {mergeProcessDeadlines,pendingDates,communicationStatus,protocolPatch,resolveDocument,documentLink} from '../src/utils/communications.mjs'
import {database,doc,initializePreview,updateExistingDocs,getDocs} from '../src/services/local/database.js'
const numero='0000001-00.2026.8.08.0011'
const p=(documentId,vencimento='30/11/2026',status='Planejado')=>({documentId,processo:numero,item:'Manifestação',vencimento,status})
test('two independent deadlines with same date are not collapsed; mirrored records are paired once',()=>{
 const rows=[p('one'),p('two'),p('three','03/12/2026')]
 const merged=mergeProcessDeadlines({numero,prazos:[{...p('one'),documentId:'one'}, {item:'Manifestação',vencimento:'30/11/2026',status:'Planejado'}]},rows)
 assert.equal(merged.length,3)
 assert.deepEqual(pendingDates(merged),['2026-11-30','2026-11-30','2026-12-03'])
})
test('protocol only closes selected deadline, including a completed draft without protocol',()=>{
 const now='2026-11-28T15:00:00.000Z',row=p('a','26/11/2026','Concluído'),other=p('b','30/11/2026')
 assert.equal(communicationStatus(row,'2026-11-28'),'Vencido sem protocolo')
 const patch=protocolPatch(row,{date:'2026-11-28',document:null,reference:'PJe 1',user:{uid:'u'},operationId:'one',now})
 assert.equal(communicationStatus({...row,...patch},'2026-11-28'),'Protocolado')
 assert.deepEqual(pendingDates([{...row,...patch},other]),['2026-11-30'])
 assert.equal(row.vencimento,'26/11/2026')
 assert.equal(patch.protocoloManual.documento,null)
 assert.throws(()=>protocolPatch({...row,...patch},{date:'2026-11-28',now}),/protocolado/)
 assert.throws(()=>protocolPatch(other,{date:'2026-12-01',now}),/data real/)
 assert.throws(()=>protocolPatch(p('s','30/11/2026','Suspenso'),{date:'2026-11-28',now}),/suspenso/)
})
test('document reference fallback is accepted only when unique',()=>{
 const d={id:'old',reference:'123',name:'Intimação',source:'drive'}
 const link=documentLink(d)
 assert.equal(resolveDocument(link,[{...d,id:'new'}]).id,'new')
 assert.equal(resolveDocument(link,[{...d,id:'a'},{...d,id:'b'}]),null)
})
test('conditional multi-row write validates all rows before updating and preserves other rows',async()=>{
 initializePreview({prazos:{a:p('a'),b:p('b'),c:p('c')}})
 const refs=['a','b'].map(id=>doc(database,'prazos',id))
 await assert.rejects(updateExistingDocs([refs[0],doc(database,'prazos','missing')],()=>[{status:'Protocolado'},{status:'Protocolado'}]),/não localizado/)
 assert.equal((await getDocs(refs[0])).data().status,'Planejado')
 await updateExistingDocs(refs,()=>[{status:'Protocolado'},{status:'Protocolado'}])
 assert.equal((await getDocs(refs[0])).data().status,'Protocolado')
 assert.equal((await getDocs(refs[1])).data().status,'Protocolado')
 assert.equal((await getDocs(doc(database,'prazos','c'))).data().status,'Planejado')
})
