
import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState,TextSelection} from 'prosemirror-state'
import {history,undo} from 'prosemirror-history'
import {readMinutaDocument,plainText} from '../src/utils/minutaDocument.mjs'
import {entryPayload,resolveEntry,replaceModel,insertLibraryText,libraryValues} from '../src/utils/minutaLibrary.mjs'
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
