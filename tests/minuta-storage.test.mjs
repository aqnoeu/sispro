
import test from 'node:test'
import assert from 'node:assert/strict'
import {database,doc,setDoc,getDocs,deleteDoc,updateExistingDoc,inspectExistingDoc,configureCloud} from '../src/services/local/database.js'
let store='{}'
globalThis.localStorage={getItem:()=>store,setItem:(_,value)=>{store=value}}
test('atualização condicional não recria prazo apagado e não muda status ou comentários',async()=>{
  const ref=doc(database,'prazos','p1')
  await setDoc(ref,{status:'Planejado',minuta:{texto:'legado'},minutaComentarios:[{texto:'orientação'}]})
  await updateExistingDoc(ref,row=>({minuta:{...row.minuta,texto:'novo',documento:{versao:1}}}))
  const result=(await getDocs(ref)).data()
  assert.equal(result.status,'Planejado');assert.equal(result.minutaComentarios[0].texto,'orientação');assert.equal(result.minuta.texto,'novo')
  await assert.rejects(updateExistingDoc(ref,()=>{throw Error('conflito')}),/conflito/)
  assert.equal((await inspectExistingDoc(ref,row=>row.minuta.texto)),'novo')
  await deleteDoc(ref);await assert.rejects(updateExistingDoc(ref,()=>({minuta:{}})),/não localizado/)
  assert.equal((await getDocs(ref)).exists(),false)
})
test('falha de gravação cloud não confirma sucesso',async()=>{
  const ref=doc(database,'prazos','p1')
  configureCloud({read:async()=>({data:{prazos:{p1:{status:'Planejado'}}},revision:1}),write:async()=>{throw Error('falha remota')}})
  try{await assert.rejects(updateExistingDoc(ref,()=>({minuta:{texto:'novo'}})),/falha remota/)}finally{configureCloud(null)}
})
