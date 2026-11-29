
import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState,TextSelection} from 'prosemirror-state'
import {history,undo} from 'prosemirror-history'
import {readMinutaDocument,plainText} from '../src/utils/minutaDocument.mjs'
import {entryPayload,resolveEntry,replaceModel,insertLibraryText,insertJurisprudence,libraryValues} from '../src/utils/minutaLibrary.mjs'
test('modelo longo, variáveis reais, ausentes e revisão sem substituir original',()=>{
 const original=readMinutaDocument({texto:'Original'}),model=readMinutaDocument({texto:'Processo {{processo}}\n'+('Trecho fictício. '.repeat(300))+'\n{{parte}}'})
 const entry={kind:'model',payload:entryPayload('model',model)}
 const values=libraryValues({prazo:{processo:'QA'},processo:{}},{name:'QA'})
 assert.deepEqual(resolveEntry(entry,values).missing,['parte'])
 const result=resolveEntry(entry,{...values,parte:'Parte fictícia'});assert.equal(result.missing.length,0);assert.match(plainText(result.doc),/Processo QA/)
 let state=EditorState.create({doc:original,plugins:[history()]});const dispatch=tr=>{state=state.apply(tr)}
 assert.ok(replaceModel(result.doc)(state,dispatch));assert.ok(undo(state,dispatch));assert.ok(state.doc.eq(original))
})
test('trechos não substituem seleção; variável desconhecida bloqueia',()=>{
 const doc=readMinutaDocument({texto:'Original'});let state=EditorState.create({doc,selection:TextSelection.create(doc,1,4)})
 assert.equal(insertLibraryText('Trecho')(state),false)
 assert.deepEqual(resolveEntry({kind:'snippet',payload:{text:'{{segredo}}'}},{}).missing,['segredo'])
 assert.equal(resolveEntry({kind:'signature',payload:{text:'{{usuario}}'}},{usuario:'QA'}).text,'QA')
})

test('jurisprudência: parágrafos justificados, sem sobrescrever texto, desfazer e seleção protegida',()=>{
 const doc=readMinutaDocument({texto:'Original protegido'});let state=EditorState.create({doc,selection:TextSelection.create(doc,4),plugins:[history()]});const dispatch=tr=>{state=state.apply(tr)}
 const citation='EMENTA CONTÍNUA.\n1. Primeiro fundamento.\n2. Segundo fundamento.\n(STJ, fonte oficial.)'
 assert.ok(insertJurisprudence(citation)(state,dispatch));assert.equal(state.doc.childCount,5);assert.equal(state.doc.firstChild.textContent,'Original protegido')
 for(let i=1;i<5;i++){assert.equal(state.doc.child(i).attrs.align,'justify');assert.equal(state.doc.child(i).attrs.legalRole,'quote');assert.equal(state.doc.child(i).textContent,citation.split('\n')[i-1])}
 assert.ok(undo(state,dispatch));assert.ok(state.doc.eq(doc))
 state=state.apply(state.tr.setSelection(TextSelection.create(state.doc,1,4)));assert.equal(insertJurisprudence(citation)(state,dispatch),false)
 const empty=readMinutaDocument({texto:''});state=EditorState.create({doc:empty,plugins:[history()]});assert.ok(insertJurisprudence(citation)(state,dispatch));assert.equal(state.doc.childCount,4)
});
