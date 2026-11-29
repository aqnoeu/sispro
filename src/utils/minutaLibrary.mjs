
import {Fragment} from 'prosemirror-model'
import {minutaSchema as schema,readMinutaDocument,documentPayload,plainText} from './minutaDocument.mjs'
import {closeHistory} from 'prosemirror-history'
import {Selection,TextSelection} from 'prosemirror-state'
import {openingFields} from './petitionOpening.mjs'
import {representedEntity} from './minutaInitial.mjs'
export const VARIABLES={...openingFields,processo:'Número do processo',parte:'Parte',assunto:'Assunto',orgao:'Órgão judicial',peca:'Tipo da peça',vencimento:'Vencimento',instituicao:'Instituição',usuario:'Usuário',cargo:'Cargo'}
const pattern=/\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g
const clean=v=>typeof v==='string'?v.trim():''
export function libraryValues(loaded,context){
 const p=loaded.processo||{},r=loaded.prazo||{}
 return {ente_representado:representedEntity(loaded,context),processo:clean(r.processo??r.numeroProcesso),parte:clean(r.parte??p.parte),assunto:clean(p.assunto),orgao:clean(p.orgao),peca:clean(r.item),vencimento:clean(r.vencimento),instituicao:clean(context?.institution),usuario:clean(context?.name),cargo:clean(context?.role)}
}
export function entryPayload(kind,doc,text){
 if(kind==='model')return {documento:documentPayload(doc)}
 const value=clean(text)
 if(!['snippet','header','signature'].includes(kind)||!value||value.length>(kind==='header'?80:20000))throw Error('Conteúdo inválido ou acima do limite.')
 return {text:value}
}
export function resolveEntry(entry,values){
 const missing=new Set()
 function expand(s){return String(s).replace(pattern,(token,key)=>{const v=Object.hasOwn(VARIABLES,key)?clean(values[key]):'';if(!v){missing.add(key);return token}return v})}
 function scan(s){for(const match of String(s).matchAll(pattern))missing.add(match[1])}
 if(entry.kind!=='model'){const text=expand(entry.payload.text);scan(text);return {text,missing:[...missing]}}
 const doc=readMinutaDocument({documento:entry.payload.documento})
 function convert(node){
  if(node.isText){const v=expand(node.text);return v?schema.text(v,node.marks):null}
  const attrs={...node.attrs}
  if(node.type.name==='doc'){attrs.page={...attrs.page,header:expand(attrs.page.header),footer:expand(attrs.page.footer)}}
  if(['citation','footnote'].includes(node.type.name))attrs.text=expand(attrs.text)
  if(node.type.name==='image')attrs.alt=expand(attrs.alt)
  const kids=[];node.forEach(n=>{const x=convert(n);if(x)kids.push(x)})
  return node.type.create(attrs,Fragment.fromArray(kids),node.marks)
 }
 const resolved=convert(doc);scan(plainText(resolved));scan(resolved.attrs.page.header);scan(resolved.attrs.page.footer)
 documentPayload(resolved)
 return {doc:resolved,missing:[...missing]}
}
export function replaceModel(doc){return (state,dispatch)=>{
 documentPayload(doc)
 if(dispatch){const tr=state.tr.replaceWith(0,state.doc.content.size,doc.content).setDocAttribute('margins',doc.attrs.margins).setDocAttribute('page',doc.attrs.page);tr.setSelection(Selection.atStart(tr.doc));dispatch(closeHistory(tr).scrollIntoView())}return true
}}
export function insertLibraryText(text){return (state,dispatch)=>{
 if(!(state.selection instanceof TextSelection)||!state.selection.empty||!text)return false
 const lines=text.split(/\r\n|\r|\n/)
 if(lines.length===1){if(dispatch)dispatch(closeHistory(state.tr.insertText(text)).scrollIntoView());return true}
 // Insert text paragraphs after the active top-level paragraph, never overwrite selected text.
 if(state.selection.$from.depth!==1||state.selection.$from.parent.type!==schema.nodes.paragraph)return false
 const pos=state.selection.$from.after(1),nodes=lines.map(line=>schema.nodes.paragraph.create(null,line?schema.text(line):null))
 if(dispatch){const tr=state.tr.insert(pos,Fragment.fromArray(nodes));tr.setSelection(Selection.near(tr.doc.resolve(pos+1),1));dispatch(closeHistory(tr).scrollIntoView())}return true
}}
export function applyLibraryHeader(text){return(state,dispatch)=>{
 if(!text||text.length>80||/[\r\n\u0000-\u001f]/.test(text))return false
 if(dispatch)dispatch(closeHistory(state.tr.setDocAttribute('page',{...state.doc.attrs.page,header:text})))
 return true
}}

export function unresolvedVariables(doc){const missing=new Set();for(const s of [plainText(doc),doc.attrs.page.header,doc.attrs.page.footer])for(const m of s.matchAll(pattern))missing.add(m[1]);return [...missing]}

// A legal citation is a block of real paragraphs, not a set of hard line breaks.
// Keep existing paragraphs and their content unchanged. Reuse an empty paragraph
// at the cursor, including its manual page break, rather than leaving a blank sheet.
export function insertJurisprudence(text){return (state,dispatch)=>{
 const sel=state.selection
 if(!(sel instanceof TextSelection)||!sel.empty||sel.$from.depth!==1||sel.$from.parent.type!==schema.nodes.paragraph||typeof text!=='string')return false
 const lines=text.split(/\r\n|\r|\n/).map(x=>x.trim()).filter(Boolean)
 if(!lines.length)return false
 const current=sel.$from.parent,empty=current.content.size===0
 const {line,before,after}=current.attrs
 const nodes=lines.map((lineText,i)=>schema.nodes.paragraph.create({align:'justify',legalRole:'quote',line,before,after,pageBreakBefore:empty&&i===0&&current.attrs.pageBreakBefore},schema.text(lineText)))
 const fragment=Fragment.fromArray(nodes),pos=empty?sel.$from.before(1):sel.$from.after(1)
 if(dispatch){
  const tr=empty?state.tr.replaceWith(pos,sel.$from.after(1),fragment):state.tr.insert(pos,fragment)
  tr.setSelection(Selection.near(tr.doc.resolve(pos+fragment.size-1),-1))
  documentPayload(tr.doc)
  dispatch(closeHistory(tr).scrollIntoView())
 }
 return true
}}
