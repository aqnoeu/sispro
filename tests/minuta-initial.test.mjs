
import test from 'node:test'
import assert from 'node:assert/strict'
import {initialMinuta} from '../src/utils/minutaInitial.mjs'
import {plainText,documentPayload} from '../src/utils/minutaDocument.mjs'
import {unresolvedVariables} from '../src/utils/minutaLibrary.mjs'
const loaded={canWrite:true,processo:{numero:'QA-001',orgao:'Vara fictícia',parte:'Parte fictícia'},prazo:{item:'Contestação'}}
test('nova minuta com endereçamento, número, apresentação, título e parte',()=>{
 const doc=initialMinuta(loaded,{context:{institution:'Procuradoria Geral do Município de Exemplo'},entries:[]})
 assert.match(plainText(doc),/AO JUÍZO DE Vara fictícia\nProcesso n.º QA-001\n{7}Município de Exemplo/)
 assert.match(plainText(doc),/CONTESTAÇÃO\nParte contrária\/interessada: Parte fictícia/)
 assert.equal(unresolvedVariables(doc).length,0)
 assert.equal(doc.lastChild.content.size,0)
})
test('dados ausentes explícitos, regra desabilitada e preservação de documentos existentes',()=>{
 const result=initialMinuta({canWrite:true,processo:{},prazo:{}},{context:{institution:'Procuradoria de Teste'},entries:[{kind:'model',scope:'personal',title:'QA',payload:{petition:{general:true,guidance:'',rules:{caseGap:{enabled:false,value:6,locked:false}}}}}]})
 assert.deepEqual(new Set(unresolvedVariables(result)),new Set(['orgao','processo','ente_representado','peca','parte']))
 assert.equal(result.childCount,6)
 assert.equal(plainText(initialMinuta({...loaded,prazo:{minuta:{texto:'Texto anterior'}}})),'Texto anterior')
 const doc=initialMinuta(loaded);assert.ok(initialMinuta({...loaded,prazo:{minuta:{documento:documentPayload(doc)}}}).eq(doc))
 assert.equal(plainText(initialMinuta({...loaded,canWrite:false})),'')
})
