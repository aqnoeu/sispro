
import test from 'node:test'
import assert from 'node:assert/strict'
import {searchSavedPrecedents,savedCitation,savedParagraphs,savedSource} from '../src/utils/savedJurisprudence.mjs'
test('busca acervo por termos sem acento e autoria exata; não inventa autoria',()=>{
 const rows=[{id:'1',ementa:'Saúde pública',createdByUid:'a',createdAtTs:2},{id:'2',ementa:'Saúde pública',createdByUid:'b',createdAtTs:1},{id:'3',ementa:'Saúde pública',createdBy:'a'}]
 assert.equal(searchSavedPrecedents(rows,'saude').total,3)
 assert.deepEqual(searchSavedPrecedents(rows,'"saude publica"','a',true).rows.map(r=>r.id),['1'])
 assert.equal(searchSavedPrecedents(rows,'','',true).total,0)
})
test('citação salva mantém parágrafos manuais e dados existentes; normaliza STJ importado',()=>{
 const r={ementa:'Primeiro parágrafo.\nSegundo parágrafo.',tribunal:'TJES',numeroProcesso:'QA-001',link:'https://example.org'}
 assert.deepEqual(savedParagraphs(r),['Primeiro parágrafo.','Segundo parágrafo.'])
 assert.equal(savedCitation(r),'Primeiro parágrafo.\nSegundo parágrafo.\n(TJES, QA-001, https://example.org)')
 assert.equal(savedCitation({ementa:'Texto manual.'}),'Texto manual.')
 assert.equal(savedSource({link:'javascript:alert(1)'}),'')
 assert.deepEqual(savedParagraphs({fonteExterna:'STJ',ementa:'RECURSO\n NÃO PROVIDO.\n1. Fundamento.'}),['RECURSO NÃO PROVIDO.','1. Fundamento.'])
})
