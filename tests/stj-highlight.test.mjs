import test from 'node:test'
import assert from 'node:assert/strict'
import {highlightSTJ,stjParagraphs} from '../src/utils/stjHighlight.mjs'
const hits=(text,query)=>highlightSTJ(text,query).filter(p=>p.match).map(p=>p.text)
test('destaque preserva acentos, caixa e repetição',()=>assert.deepEqual(hits('SAÚDE e Saúde, saúde','saude'),['SAÚDE','Saúde','saúde']))
test('frase entre aspas atravessa espaços e quebras',()=>assert.deepEqual(hits('Fornecimento de\n medicamentos','"fornecimento de medicamentos"'),['Fornecimento de\n medicamentos']))
test('termos literais, sobreposição e texto original',()=>{
 const text='Art. 489 § 1º. Saúde pública.'
 const parts=highlightSTJ(text,'art. saude "saúde pública"')
 assert.deepEqual(parts.filter(p=>p.match).map(p=>p.text),['Art.','Saúde pública'])
 assert.equal(parts.map(p=>p.text).join(''),text)
 assert.deepEqual(hits('Sem correspondência','[x]'),[])
})
test('acentos decompostos e parágrafos oficiais',()=>{
 assert.deepEqual(hits('sau\u0301de','saúde'),['sau\u0301de'])
 assert.deepEqual(stjParagraphs('EMENTA\n com continuação.\n 1. Primeiro\n trecho.\n 2. Segundo\n\nFinal.'),['EMENTA com continuação.','1. Primeiro trecho.','2. Segundo','Final.'])
})
