
import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState,TextSelection} from 'prosemirror-state'
import {history,undo,redo} from 'prosemirror-history'
import {readMinutaDocument,documentPayload,plainText} from '../src/utils/minutaDocument.mjs'
import {safeLink,safeImage,insertTable,tableCommands,tableInfo,setHyperlink,setInlineElement,insertSymbol,IMAGE_LIMIT,insertionLimits} from '../src/utils/minutaInsert.mjs'
test('v3 legado, tabela editável, linhas e colunas, histórico e persistência v4',()=>{
 const old={documento:{versao:3,conteudo:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Texto original'}]}]}}}
 let state=EditorState.create({doc:readMinutaDocument(old),plugins:[history()]});const dispatch=tr=>{state=state.apply(tr)}
 assert.ok(insertTable(2,3)(state,dispatch));assert.deepEqual(tableInfo(state),{rows:2,cols:3})
 assert.ok(tableCommands.row(state,dispatch));assert.ok(tableCommands.column(state,dispatch));assert.deepEqual(tableInfo(state),{rows:3,cols:4})
 assert.ok(undo(state,dispatch));assert.ok(redo(state,dispatch));assert.equal(state.doc.firstChild.textContent,'Texto original')
 const out=documentPayload(state.doc);assert.equal(out.versao,4);assert.ok(readMinutaDocument({documento:out}).eq(state.doc))
})
test('hyperlinks seguros, nota, citação e símbolo são dados reais do documento',()=>{
 for(const x of ['javascript:alert(1)','data:text/html,foo','https://u:p@example.com','file:///tmp/a','https://exa mple.com'])assert.equal(safeLink(x),false)
 assert.equal(safeLink('https://example.org/a'),true)
 let state=EditorState.create({doc:readMinutaDocument({texto:'Original'}),plugins:[history()]});const dispatch=tr=>{state=state.apply(tr)}
 state=state.apply(state.tr.setSelection(TextSelection.create(state.doc,1,9)));assert.ok(setHyperlink('https://example.org')(state,dispatch))
 state=state.apply(state.tr.setSelection(TextSelection.create(state.doc,9)));assert.ok(insertSymbol('§')(state,dispatch))
 assert.ok(setInlineElement('footnote',{text:'Nota fictícia'})(state,dispatch));assert.ok(setInlineElement('citation',{text:'Referência fictícia'})(state,dispatch))
 assert.match(plainText(state.doc),/Nota fictícia/);assert.match(plainText(state.doc),/Referência fictícia/);assert.ok(readMinutaDocument({documento:documentPayload(state.doc)}).eq(state.doc))
 const invalid=documentPayload(state.doc);invalid.conteudo.content[0].content[0].marks[0].attrs.href='javascript:alert(1)';assert.throws(()=>readMinutaDocument({documento:invalid}))
})
test('recusa imagens externas, SVG e limites de armazenamento',()=>{
 assert.equal(safeImage('https://example.org/image.jpg'),false);assert.equal(safeImage('data:image/svg+xml;base64,PHN2Zz4='),false);assert.equal(safeImage('data:image/jpeg;base64,/9j/'+ 'A'.repeat(IMAGE_LIMIT)),false)
 const doc=readMinutaDocument({texto:'X'});let state=EditorState.create({doc});const dispatch=tr=>{state=state.apply(tr)}
 assert.throws(()=>setInlineElement('image',{src:'https://example.org/track',alt:'',width:10,height:10})(state,dispatch));assert.equal(plainText(state.doc),'X');assert.doesNotThrow(()=>insertionLimits(doc))
})
