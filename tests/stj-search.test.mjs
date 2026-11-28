import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeSTJ,searchSTJ,citation,draftRecord} from '../src/utils/stjSearch.mjs'
const doc={id:'fixture-1',numeroProcesso:'123',siglaClasse:'REsp',ementa:'Texto fictício: saúde pública e fornecimento de medicamentos',nomeOrgaoJulgador:'PRIMEIRA TURMA',ministroRelator:'Relator de teste',dataDecisao:'20261015',decisao:'Decisão fictícia'}
const row=normalizeSTJ(doc,'https://dadosabertos.web.stj.jus.br/fixture','20261031')
test('normalização de espelho oficial, sem confundir decisão com inteiro teor',()=>{assert.equal(row.numeroProcesso,'REsp 123');assert.equal(row.data,'15/10/2026');assert.equal(row.decisao,doc.decisao);assert.equal(row.inteiroTeor,undefined);assert.throws(()=>normalizeSTJ({},'',''))})
test('pesquisa local insensível a acentos, termos cumulativos e frases',()=>{assert.equal(searchSTJ([row],'saude medicamentos').total,1);assert.equal(searchSTJ([row],'"saúde pública"').total,1);assert.equal(searchSTJ([row],'saude ausente').total,0);assert.equal(searchSTJ([row],'saude',2).rows.length,0);assert.throws(()=>searchSTJ([row],'"saude'));assert.throws(()=>searchSTJ([row],'a'))})
test('citação e cadastro preservam origem STJ e ementa',()=>{assert.match(citation(row),/STJ, REsp 123/);assert.match(citation(row),/CC BY/);assert.equal(draftRecord(row).fonteExterna,'STJ');assert.equal(draftRecord(row).link,row.source)})
