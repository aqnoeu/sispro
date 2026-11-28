
import test from 'node:test'
import assert from 'node:assert/strict'
import {readMinutaDocument,minutaSchema as s,plainText,documentPayload} from '../src/utils/minutaDocument.mjs'
import {presetRules,effectiveRules,formatPetition,validateRules} from '../src/utils/petitionRules.mjs'
import {pageDimensions} from '../src/utils/minutaPages.mjs'
const entry=(scope,title,rules,general=true)=>({kind:'model',scope,title,payload:{petition:{general,rules,guidance:''}}})
test('herança e bloqueios por nível; desabilitação e duplicidade',()=>{
 const institution=entry('institution','PGM',{font:{enabled:true,value:'Arial',locked:true},line:{enabled:true,value:1.15,locked:false}})
 const cabinet=entry('cabinet','Gabinete',{font:{enabled:true,value:'Georgia',locked:false},line:{enabled:false,value:2,locked:false}})
 const personal=entry('personal','Pessoal',{size:{enabled:true,value:14,locked:false}})
 const result=effectiveRules([personal,cabinet,institution]).rules
 assert.equal(result.font.value,'Arial');assert.equal(result.line.enabled,false);assert.equal(result.size.value,14)
 assert.throws(()=>effectiveRules([institution,{...institution,title:'Outro'}]))
 assert.throws(()=>validateRules({font:{enabled:true,value:'invalid',locked:false}}))
})
test('classificação e regras AMUR preservam texto, elementos, quebras e são idempotentes',()=>{
 const p=(role,text,attrs={})=>s.nodes.paragraph.create({legalRole:role,...attrs},s.text(text))
 const original=s.nodes.doc.create(null,[p('address','Ao juízo'),p('case','Processo QA'),p('body','Apresentação'),p('title','Manifestação'),p('body','Fundamentos'),p('quote','Citação literal',{pageBreakBefore:true}),p('signature','Procurador QA')])
 const formatted=formatPetition(original,presetRules())
 assert.deepEqual(formatted.attrs.margins,{left:30,top:27,right:23,bottom:23})
 assert.equal(formatted.attrs.page.paper,'letter');assert.equal(formatted.attrs.page.numbering,true)
 assert.deepEqual(pageDimensions('portrait','letter'),{width:215.9,height:279.4})
 assert.equal(formatted.child(1).firstChild.marks.some(m=>m.type.name==='strong'),true)
 assert.equal(formatted.child(8).textContent,'Apresentação')
 const title=Array.from({length:formatted.childCount},(_,i)=>formatted.child(i)).find(n=>n.attrs.legalRole==='title')
 assert.equal(title.textContent,'MANIFESTAÇÃO');assert.equal(title.attrs.legalBox,true)
 assert.match(plainText(formatted),/Citação literal/);assert.ok(formatPetition(formatted,presetRules()).eq(formatted))
 assert.ok(readMinutaDocument({documento:documentPayload(formatted)}).eq(formatted))
})

test('título preserva chaves de variáveis e tabelas não são reformatadas',()=>{const title=s.nodes.paragraph.create({legalRole:'title'},s.text('Peça {{peca}}'));const cell=s.nodes.table_cell.create(null,s.nodes.paragraph.create(null,s.text('Célula')));const table=s.nodes.table.create(null,s.nodes.table_row.create(null,cell));const doc=s.nodes.doc.create(null,[title,table]);const result=formatPetition(doc,presetRules());assert.equal(result.firstChild.textContent,'PEÇA {{peca}}');assert.ok(result.lastChild.eq(table))})
