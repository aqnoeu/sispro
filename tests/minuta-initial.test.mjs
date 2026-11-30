
import test from 'node:test'
import assert from 'node:assert/strict'
import {initialMinuta} from '../src/utils/minutaInitial.mjs'
import {plainText,documentPayload} from '../src/utils/minutaDocument.mjs'
import {unresolvedVariables} from '../src/utils/minutaLibrary.mjs'
import {effectiveOpening,formalAddress,DEFAULT_OPENINGS,validateOpening} from '../src/utils/petitionOpening.mjs'
const loaded={canWrite:true,processo:{numero:'0000000-00.2026.8.08.0000',orgao:'Exemplo - 1ª Vara da Infância e Juventude',parte:'Parte fictícia'},prazo:{item:'Contestação'}}
const entry=(scope,opening,rules={})=>({kind:'model',scope,title:'QA',payload:{petition:{general:true,guidance:'',rules,opening}}})
test('abertura formal com fundamento, continuidade e seis linhas depois do processo',()=>{
 const doc=initialMinuta(loaded,{context:{institution:'Procuradoria Geral do Município de Exemplo'},entries:[]})
 const t=plainText(doc)
 assert.match(t,/AO JUÍZO DA 1ª VARA DA INFÂNCIA E JUVENTUDE DA COMARCA DE EXEMPLO\/ES/)
 assert.match(t,/Processo n.º 0000000-00.2026.8.08.0000\n{7}O MUNICÍPIO DE EXEMPLO/)
 assert.match(t,/art\. 335 do Código de Processo Civil, apresentar\n\nCONTESTAÇÃO\n\nà pretensão deduzida por Parte fictícia/)
 assert.equal(unresolvedVariables(doc).length,0);assert.equal(doc.lastChild.content.size,0)
})
test('herança por tipo e por campo, sem inventar fundamentos para tipos desconhecidos',()=>{
 const own={...DEFAULT_OPENINGS.contestacao,basis:'art. 335 do CPC',after:'em face de {{parte}}.'}
 const entries=[entry('personal',{pieces:{contestacao:own}}),entry('institution',{entity:'Município de Exemplo',representation:'por sua Procuradoria'}),entry('cabinet',{representation:'por seu Procurador Municipal'})]
 const config=effectiveOpening(entries)
 assert.equal(config.entity,'Município de Exemplo');assert.equal(config.representation,'por seu Procurador Municipal')
 const t=plainText(initialMinuta(loaded,{entries,context:{}}))
 assert.match(t,/art\. 335 do CPC/);assert.match(t,/em face de Parte fictícia/)
 const unknown=plainText(initialMinuta({...loaded,prazo:{item:'Contestação em procedimento especial'}},{entries,context:{}}))
 assert.doesNotMatch(unknown,/art\. 335/);assert.match(unknown,/em relação a Parte fictícia/)
 assert.throws(()=>validateOpening({pieces:{contestacao:{...own,before:'Sem variável'}}}))
 assert.equal(formalAddress('1ª Vara Cível','','Agravo de instrumento'),'{{enderecamento}}')
})
test('dados ausentes explícitos, regra desabilitada e preservação de documentos existentes',()=>{
 const result=initialMinuta({canWrite:true,processo:{},prazo:{}},{context:{institution:'Procuradoria de Teste'},entries:[entry('personal',{}, {caseGap:{enabled:false,value:6,locked:false}})]})
 assert.deepEqual(new Set(unresolvedVariables(result)),new Set(['orgao','processo','ente_representado','peca','parte']))
 assert.equal(result.childCount,8)
 assert.equal(plainText(initialMinuta({...loaded,prazo:{minuta:{texto:'Texto anterior'}}})),'Texto anterior')
 const doc=initialMinuta(loaded);assert.ok(initialMinuta({...loaded,prazo:{minuta:{documento:documentPayload(doc)}}}).eq(doc))
 assert.equal(plainText(initialMinuta({...loaded,canWrite:false})),'')
})

test('assinatura profissional automática só em documento novo',()=>{
 const professional={name:'Pessoa Fictícia',position:'Procurador',oab:'12345',uf:'ES',autoSignature:true}
 const catalog={entries:[],context:{},professional}
 const doc=initialMinuta(loaded,catalog)
 assert.match(plainText(doc),/Pessoa Fictícia\nProcurador\nOAB\/ES 12345$/)
 assert.equal(doc.lastChild.attrs.legalRole,'signature')
 assert.equal(plainText(initialMinuta({...loaded,prazo:{minuta:{texto:'Texto anterior'}}},catalog)),'Texto anterior')
 assert.doesNotMatch(plainText(initialMinuta(loaded,{...catalog,professional:{...professional,autoSignature:false}})),/Pessoa Fictícia/)
})
