
import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState,TextSelection} from 'prosemirror-state'
import {toggleMark} from 'prosemirror-commands'
import {history,undo,redo} from 'prosemirror-history'
import {minutaSchema as s,readMinutaDocument,documentPayload,plainText,minutaRevision,setFormattingMark,alignParagraph,changeIndent,toggleList} from '../src/utils/minutaDocument.mjs'
test('legado preservado e JSON reaberto sem perder marcas, parágrafos e texto literal',()=>{
  const legacy={texto:'<script>literal</script>\n\nFinal\n'}
  const doc=readMinutaDocument(legacy)
  assert.equal(plainText(doc),legacy.texto);assert.equal(doc.childCount,4);assert.equal(doc.firstChild.textContent,'<script>literal</script>')
  let state=EditorState.create({doc,selection:TextSelection.create(doc,1,7),plugins:[history()]})
  const dispatch=tr=>{state=state.apply(tr)}
  toggleMark(s.marks.strong)(state,dispatch);setFormattingMark(s.marks.font,{family:'Times New Roman'})(state,dispatch);setFormattingMark(s.marks.size,{pt:14})(state,dispatch);alignParagraph('justify')(state,dispatch);changeIndent(1)(state,dispatch)
  const restored=readMinutaDocument({documento:documentPayload(state.doc)})
  assert.ok(restored.eq(state.doc));assert.equal(restored.firstChild.attrs.align,'justify');assert.equal(restored.firstChild.attrs.indent,1);assert.equal(restored.firstChild.firstChild.marks.length,3)
  assert.equal(restored.childCount,4);assert.equal(restored.child(1).textContent,'')
  assert.ok(undo(state,dispatch));assert.ok(redo(state,dispatch))
})
test('lista persistida, texto simples e formato desconhecido rejeitado',()=>{
  const doc=readMinutaDocument({texto:'Um\nDois'})
  let state=EditorState.create({doc,selection:TextSelection.create(doc,1,doc.content.size-1)})
  assert.ok(toggleList(s.nodes.bullet_list)(state,tr=>{state=state.apply(tr)}))
  const back=readMinutaDocument({documento:documentPayload(state.doc)})
  assert.equal(back.firstChild.type.name,'bullet_list');assert.equal(plainText(back),'Um\nDois')
  assert.throws(()=>readMinutaDocument({documento:{versao:2,conteudo:{}}}))
  assert.throws(()=>readMinutaDocument({documento:{versao:1,conteudo:{type:'doc',content:[{type:'paragraph',attrs:{align:'left;position:fixed',indent:0}}]}}}))
  assert.notEqual(minutaRevision({texto:'a'}),minutaRevision({texto:'b'}))
})

test('ordem das propriedades JSONB não gera conflito falso',()=>{
 assert.equal(minutaRevision({documento:{versao:1,conteudo:{type:'doc',content:[]}},texto:'a'}),minutaRevision({texto:'a',documento:{conteudo:{content:[],type:'doc'},versao:1}}))
})
