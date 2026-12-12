import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {DOMParser} from '@xmldom/xmldom'
import {DATA,SOAP,SERVICE,TYPES,OPS} from '../src/utils/mniContract222.mjs'
import {prepareRead222} from '../src/utils/mniReadClient222.mjs'
import {synchronizeCase} from '../server/mni/autos.mjs'

const raw='00000010020268080000'
const dv=String(98n-BigInt(raw.slice(0,7)+raw.slice(9)+'00')%97n).padStart(2,'0')
const number=raw.slice(0,7)+dv+raw.slice(9)
const caseRef={institution:'institution-a',court:'TJES',degree:'1',number}
const credentials={idConsultante:'test',senhaConsultante:'test'}
const pdf=n=>Buffer.from('%PDF-1.4\n'+n+'\n%%EOF\n')
const sha=n=>createHash('sha256').update(pdf(n)).digest('hex')
const doc=(id,{binary=false,secret=0,digest=sha(id)}={})=>`<d:documento idDocumento="${id}" tipoDocumento="101" mimetype="application/pdf" nivelSigilo="${secret}" hash="${digest}">${binary?`<d:conteudo>${pdf(id).toString('base64')}</d:conteudo>`:''}</d:documento>`
const move=id=>`<d:movimento identificadorMovimento="${id}" dataHora="20261212150400" nivelSigilo="0"><d:movimentoNacional codigoNacional="60"/></d:movimento>`
const reply=(data,{n=number,level=0}={})=>`<s:Envelope xmlns:s="${SOAP}" xmlns:m="${SERVICE}" xmlns:t="${TYPES}" xmlns:d="${DATA}"><s:Body><m:consultarProcessoResposta><t:sucesso>true</t:sucesso><t:mensagem>Teste local</t:mensagem><t:processo><d:dadosBasicos numero="${n}" classeProcessual="21" nivelSigilo="${level}"/>${data}</t:processo></m:consultarProcessoResposta></s:Body></s:Envelope>`
const invoke=(opts)=>synchronizeCase({Parser:DOMParser,credentials,caseRef,allowsSeparatedScience:true,...opts})

test('seleção de documentos e inclusão em lote são alternativas exclusivas no XSD',()=>{
 const req=prepareRead222(OPS[2],credentials,{numeroProcesso:number,incluirDocumentos:true,dataReferencia:'20261212000000'})
 assert.match(req.body,/<t:dataReferencia>20261212000000<\/t:dataReferencia><t:movimentos>true<\/t:movimentos><t:incluirDocumentos>true/)
 assert.throws(()=>prepareRead222(OPS[2],credentials,{numeroProcesso:number,incluirDocumentos:true,documentos:['1']}))
 assert.throws(()=>prepareRead222(OPS[2],credentials,{numeroProcesso:number,documentos:['1','1']}))
})
test('solicita só os documentos novos ou alterados, não envia itens sigilosos ao armazenamento',async()=>{
 const calls=[]
 const actual=await invoke({
  async exchange(req){
   calls.push(req.body)
   return calls.length===1?reply(move('a')+doc('velha')+doc('nova')+doc('sigilosa',{secret:1})):reply(doc('nova',{binary:true}))
  },
  store:{
   lookup(ref){assert.deepEqual(ref,caseRef);return {documents:new Map([['velha',sha('velha')]])}},
   commit(ref,snapshot){assert.deepEqual(ref,caseRef);return snapshot}
  }
 })
 assert.equal(calls.length,2)
 assert.match(calls[1],/<t:documento>nova<\/t:documento>/)
 assert.doesNotMatch(calls[1],/velha|sigilosa/)
 assert.deepEqual(actual.documents.map(d=>d.id),['nova'])
 assert.deepEqual(actual.documents[0].bytes,pdf('nova'))
 assert.deepEqual(actual.movements.map(m=>m.id),['a'])
 assert.equal(actual.restricted,1)
 assert.deepEqual(actual.missing,[])
})
test('primeira importação inclui peças, atualização usa a referência persistida',async()=>{
 for(const through of [undefined,'20261212150400']){
  let count=0
  const result=await invoke({
   exchange(req){if(++count===1)return reply(move('a'));assert.match(req.body,/<t:incluirDocumentos>true/);assert.equal(req.body.includes('<t:dataReferencia>'),!!through);return reply(doc('nova',{binary:true}))},
   store:{lookup:()=>({through}),commit:(_ref,data)=>data}
  })
  assert.equal(result.classCode,'21')
  assert.equal(result.documents.length,1)
 }
})
test('consulta desligada sem ciência separada; divergência, sigilo e hash incorreto não persistem',async()=>{
 const fail=()=>assert.fail('Não deve consultar ou gravar.')
 await assert.rejects(invoke({allowsSeparatedScience:false,exchange:fail,store:{commit:fail}}),/não liberada/)
 for(const bad of [reply('',{level:1}),reply('',{n:'0'.repeat(20)})]){
  await assert.rejects(invoke({exchange:()=>bad,store:{lookup:fail,commit:fail}}))
 }
 let count=0
 await assert.rejects(invoke({exchange:()=>++count===1?reply(doc('nova')):reply(doc('nova',{binary:true,digest:'0'.repeat(64)})),store:{lookup:()=>null,commit:fail}}))
})
test('não marca documento sem binário como recebido',async()=>{
 const actual=await invoke({exchange:()=>reply(doc('desconhecido')),store:{lookup:()=>null,commit:(_ref,x)=>x}})
 assert.deepEqual(actual.documents,[])
 assert.deepEqual(actual.missing,['desconhecido'])
})
