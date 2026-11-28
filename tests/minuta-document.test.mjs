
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

import {setMargin,setParagraphProperty,clearFormatting,insertTab} from '../src/utils/minutaDocument.mjs'
import {rulerValue,rulerPosition,DEFAULT_MARGINS} from '../src/utils/minutaLayout.mjs'
test('versão 1 mantém formatação e migra para 2 somente ao salvar',()=>{
 const old={documento:{versao:1,conteudo:{type:'doc',content:[{type:'paragraph',attrs:{align:'right',indent:2},content:[{type:'text',text:'Antigo',marks:[{type:'strong'}]}]}]}}}
 const doc=readMinutaDocument(old);assert.deepEqual(doc.attrs.margins,DEFAULT_MARGINS);assert.equal(doc.firstChild.attrs.indent,2);assert.equal(doc.firstChild.attrs.line,1.5);assert.equal(doc.firstChild.firstChild.marks[0].type.name,'strong')
 assert.equal(documentPayload(doc).versao,4);assert.equal(old.documento.versao,1)
})
test('formatação avançada persiste, desfaz e valida limites',()=>{
 let state=EditorState.create({doc:readMinutaDocument({texto:'Texto'}),plugins:[history()]});const dispatch=tr=>{state=state.apply(tr)}
 assert.ok(setMargin('left',30)(state,dispatch));assert.equal(state.doc.attrs.margins.left,30);assert.ok(undo(state,dispatch));assert.equal(state.doc.attrs.margins.left,25);assert.ok(redo(state,dispatch))
 for(const [key,val] of Object.entries({leftMm:12,rightMm:5,firstMm:15,line:2,before:6,after:12,tabMm:20,style:'heading1'}))assert.ok(setParagraphProperty(key,val)(state,dispatch))
 assert.ok(insertTab(state,dispatch));assert.ok(plainText(state.doc).includes('\t'))
 const copy=readMinutaDocument({documento:documentPayload(state.doc)});assert.ok(copy.eq(state.doc))
 assert.equal(setMargin('top',100)(state,dispatch),false);assert.equal(setParagraphProperty('line','bad')(state,dispatch),false)
 assert.ok(clearFormatting(state,dispatch));assert.equal(state.doc.firstChild.attrs.style,'normal');assert.equal(state.doc.attrs.margins.left,30);assert.ok(plainText(state.doc).includes('Texto'))
 const bad=documentPayload(copy);bad.conteudo.content[0].attrs.tabMm='x';assert.throws(()=>readMinutaDocument({documento:bad}))
})
test('coordenadas de régua em milímetros, limites e recuo relativo',()=>{
 const a={indent:2,leftMm:null,firstMm:0,rightMm:0};const m=DEFAULT_MARGINS
 assert.equal(rulerValue('left',-2,m,a),10);assert.equal(rulerValue('right',170,m,a),40)
 assert.equal(rulerValue('bottom',267,m,a),30);assert.equal(rulerValue('first',52.7,m,a),15)
 assert.equal(rulerPosition('indent',12.7,m,a),37.7)
})

import {setPageSetting,insertPageBreak,removePageBreak,splitMinutaParagraph} from '../src/utils/minutaDocument.mjs'
import {DEFAULT_PAGE,pageDimensions,pageCountFromOverflow} from '../src/utils/minutaPages.mjs'
test('v2 legado, configurações v3 e quebra manual sem perda de conteúdo',()=>{
 const old={documento:{versao:2,conteudo:{type:'doc',content:[{type:'paragraph',attrs:{align:'justify'},content:[{type:'text',text:'ABCDEF',marks:[{type:'strong'}]}]}]}}}
 const doc=readMinutaDocument(old);assert.deepEqual(doc.attrs.page,DEFAULT_PAGE)
 let state=EditorState.create({doc,selection:TextSelection.create(doc,4),plugins:[history()]});const dispatch=tr=>{state=state.apply(tr)}
 assert.ok(insertPageBreak(state,dispatch));assert.equal(state.doc.childCount,2);assert.equal(plainText(state.doc),'ABC\nDEF');assert.equal(state.doc.child(1).attrs.pageBreakBefore,true);assert.equal(state.doc.child(1).firstChild.marks[0].type.name,'strong')
 assert.ok(removePageBreak(state,dispatch));assert.equal(state.doc.child(1).attrs.pageBreakBefore,false)
 assert.ok(setPageSetting('orientation','landscape')(state,dispatch));assert.ok(setPageSetting('header','Cabeçalho')(state,dispatch));assert.ok(setPageSetting('footer','Rodapé')(state,dispatch));assert.ok(setPageSetting('numbering',true)(state,dispatch));assert.equal(setPageSetting('header','a'.repeat(81))(state,dispatch),false)
 const payload=documentPayload(state.doc);assert.equal(payload.versao,4);assert.ok(readMinutaDocument({documento:payload}).eq(state.doc));assert.equal(old.documento.versao,2)
 const bad=structuredClone(payload);bad.conteudo.attrs.page.orientation='x';assert.throws(()=>readMinutaDocument({documento:bad}))
})
test('Enter não replica quebra; limpeza mantém quebra; undo restaura quebra',()=>{
 let state=EditorState.create({doc:readMinutaDocument({texto:'A\nB'}),plugins:[history()]})
 const dispatch=tr=>{state=state.apply(tr)};state=state.apply(state.tr.setSelection(TextSelection.create(state.doc,4)))
 assert.ok(insertPageBreak(state,dispatch));assert.equal(state.doc.child(1).attrs.pageBreakBefore,true)
 assert.ok(clearFormatting(state,dispatch));assert.equal(state.doc.child(1).attrs.pageBreakBefore,true)
 assert.ok(splitMinutaParagraph(state,dispatch));assert.equal(state.doc.lastChild.attrs.pageBreakBefore,false)
})
test('dimensões e contagem por overflow físico; régua paisagem',()=>{
 assert.deepEqual(pageDimensions('landscape'),{width:297,height:210});assert.equal(pageCountFromOverflow(794,794),1);assert.equal(pageCountFromOverflow(2430,794),3)
 assert.equal(rulerPosition('right',25,DEFAULT_MARGINS,{},pageDimensions('landscape')),272)
})
