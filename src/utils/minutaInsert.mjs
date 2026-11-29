
import {NodeSelection,TextSelection,Selection,Plugin} from 'prosemirror-state'
import {Decoration,DecorationSet} from 'prosemirror-view'
import {tableNodes,TableMap,addRowAfter,addColumnAfter,deleteRow,deleteColumn,deleteTable,goToNextCell} from 'prosemirror-tables'
export const IMAGE_LIMIT=220000
export const IMAGE_TOTAL=650000
export const NOTE_LIMIT=220
const bounded=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v)
export const safeLink=v=>{
 if(typeof v!=='string'||v.length>2048||/[\s\u0000-\u001f\u007f]/.test(v))return false
 try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password}catch{return false}
}
export const safeImage=v=>typeof v==='string'&&v.length<=IMAGE_LIMIT&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(v)&&(v.length-'data:image/jpeg;base64,'.length)%4===0
const check=fn=>v=>{if(!fn(v))throw Error('Elemento de inserção inválido.')}
const positive=v=>Number.isInteger(v)&&v>=1&&v<=1000
const safeAlt=v=>bounded(v,160)
const safeNote=v=>bounded(v,NOTE_LIMIT)&&v.trim().length>0
const safeCitation=v=>bounded(v,500)&&v.trim().length>0
const imageDimension=v=>Number.isInteger(v)&&v>=1&&v<=1600
const tableSpecs=tableNodes({tableGroup:'block',cellContent:'paragraph+'})
for(const type of ['table_cell','table_header']){
 const attrs=tableSpecs[type].attrs
 attrs.colspan={...attrs.colspan,validate:check(positive)}
 attrs.rowspan={...attrs.rowspan,validate:check(positive)}
 attrs.colwidth={...attrs.colwidth,validate:check(v=>v===null||(Array.isArray(v)&&v.length<=1000&&v.every(positive)))}
}
export const insertionNodes={
 ...tableSpecs,
 image:{inline:true,group:'inline',atom:true,selectable:true,draggable:false,attrs:{src:{validate:check(safeImage)},alt:{default:'',validate:check(safeAlt)},width:{validate:check(imageDimension)},height:{validate:check(imageDimension)}},
  parseDOM:[{tag:'img[data-minuta-image]',getAttrs:el=>{const src=el.getAttribute('src'),alt=el.getAttribute('alt')||'',width=Number(el.getAttribute('width')),height=Number(el.getAttribute('height'));return safeImage(src)&&safeAlt(alt)&&imageDimension(width)&&imageDimension(height)?{src,alt,width,height}:false}}],
  toDOM:node=>['img',{'data-minuta-image':'true',src:safeImage(node.attrs.src)?node.attrs.src:'',alt:node.attrs.alt,width:node.attrs.width,height:node.attrs.height,draggable:'false',contenteditable:'false'}]},
 footnote:{inline:true,group:'inline',atom:true,selectable:true,attrs:{text:{validate:check(safeNote)}},
  parseDOM:[{tag:'sup[data-minuta-note]',getAttrs:el=>safeNote(el.getAttribute('data-minuta-note'))?{text:el.getAttribute('data-minuta-note')}:false}],
  toDOM:node=>['sup',{'data-minuta-note':node.attrs.text,contenteditable:'false','aria-label':'Nota de rodapé: '+node.attrs.text,title:node.attrs.text},'†']},
 citation:{inline:true,group:'inline',atom:true,selectable:true,attrs:{text:{validate:check(safeCitation)}},
  parseDOM:[{tag:'cite[data-minuta-citation]',getAttrs:el=>safeCitation(el.textContent)?{text:el.textContent}:false}],
  toDOM:node=>['cite',{'data-minuta-citation':'true',contenteditable:'false'},node.attrs.text]}
}
export const linkMark={attrs:{href:{validate:check(safeLink)}},inclusive:false,
 parseDOM:[{tag:'a[href]',getAttrs:el=>safeLink(el.getAttribute('href'))?{href:el.getAttribute('href')}:false}],
 toDOM:mark=>['a',{href:safeLink(mark.attrs.href)?mark.attrs.href:undefined,target:'_blank',rel:'noopener noreferrer'},0]}
export function insertionLimits(doc){
 let imageBytes=0,notes=0
 for(const slot of ['header','footer'])imageBytes+=doc.attrs.page?.identity?.[slot]?.src?.length||0
 doc.descendants(node=>{if(node.type.name==='image'){if(!safeImage(node.attrs.src))throw Error('Imagem inválida.');imageBytes+=node.attrs.src.length}if(node.type.name==='footnote')notes++})
 if(imageBytes>IMAGE_TOTAL)throw Error('Limite de imagens da minuta atingido. Reduza ou remova uma imagem.')
 if(notes>100)throw Error('Limite de 100 notas por minuta atingido.')
}
export function insertionPlugin(onReject=()=>{}){
 return new Plugin({
  filterTransaction(tr){if(!tr.docChanged)return true;try{insertionLimits(tr.doc);return true}catch(e){onReject(e.message);return false}},
  props:{decorations(state){let n=0;const ds=[];state.doc.descendants((node,pos)=>{if(node.type.name==='footnote'){n++;ds.push(Decoration.node(pos,pos+node.nodeSize,{'data-note-number':String(n)}))}});return DecorationSet.create(state.doc,ds)},
   handleClick(view,_pos,event){const target=event.target.closest?.('a');if(target&&view.editable){event.preventDefault();return true}return false}}
 })
}
export function selectedElement(state){
 const node=state.selection instanceof NodeSelection?state.selection.node:null
 if(node&&['image','footnote','citation'].includes(node.type.name))return {kind:node.type.name,attrs:node.attrs}
 return null
}
export function setInlineElement(kind,attrs){
 return (state,dispatch)=>{
  const type=state.schema.nodes[kind];if(!type||!['image','footnote','citation'].includes(kind))return false
  const selected=selectedElement(state)
  if(selected?.kind!==kind&&(!(state.selection instanceof TextSelection)||!state.selection.empty||!state.selection.$from.parent.isTextblock))return false
  try{const node=type.create(attrs);node.check();const tr=state.tr.replaceSelectionWith(node,false);insertionLimits(tr.doc);if(dispatch)dispatch(tr.scrollIntoView());return true}catch(e){if(dispatch)throw e;return false}
 }
}
export function removeInlineElement(state,dispatch){if(!selectedElement(state))return false;if(dispatch)dispatch(state.tr.deleteSelection().scrollIntoView());return true}
export function insertSymbol(symbol){return (state,dispatch)=>{
 if(!bounded(symbol,4)||!symbol||!(state.selection instanceof TextSelection))return false
 if(dispatch)dispatch(state.tr.insertText(symbol).scrollIntoView());return true
}}
export function setHyperlink(href,label=''){return (state,dispatch)=>{
 const {from,to,empty}=state.selection
 if(!safeLink(href)||!bounded(label,300)||!(state.selection instanceof TextSelection))return false
 if(empty&&!label.trim())return false
 if(dispatch){const mark=state.schema.marks.link.create({href}),tr=state.tr
  if(empty)tr.insertText(label,from,to).addMark(from,from+label.length,mark)
  else tr.removeMark(from,to,state.schema.marks.link).addMark(from,to,mark)
  tr.removeStoredMark(state.schema.marks.link);dispatch(tr.scrollIntoView())}
 return true
}}
export function removeHyperlink(state,dispatch){const {from,to,empty}=state.selection;if(empty||!(state.selection instanceof TextSelection))return false;if(dispatch)dispatch(state.tr.removeMark(from,to,state.schema.marks.link).scrollIntoView());return true}
export function insertTable(rows,cols){return (state,dispatch)=>{
 const {$from,empty}=state.selection
 if(!Number.isInteger(rows)||rows<1||rows>20||!Number.isInteger(cols)||cols<1||cols>8||!empty||$from.depth!==1||!$from.parent.isTextblock)return false
 const s=state.schema.nodes,make=type=>type.create(null,s.paragraph.create())
 const table=s.table.create(null,Array.from({length:rows},(_,i)=>s.table_row.create(null,Array.from({length:cols},()=>make(i===0?s.table_header:s.table_cell)))))
 if(dispatch){const pos=$from.after(1),tr=state.tr.insert(pos,table);if(pos+table.nodeSize===tr.doc.content.size)tr.insert(pos+table.nodeSize,s.paragraph.create());tr.setSelection(Selection.near(tr.doc.resolve(pos+3),1));dispatch(tr.scrollIntoView())}
 return true
}}
export function tableInfo(state){const {$from}=state.selection;for(let d=$from.depth;d>0;d--){const node=$from.node(d);if(node.type.spec.tableRole==='table'){const map=TableMap.get(node);return {rows:map.height,cols:map.width}}}return null}
export const tableCommands={row:(state,dispatch)=>{const t=tableInfo(state);return !!t&&t.rows<20&&addRowAfter(state,dispatch)},column:(state,dispatch)=>{const t=tableInfo(state);return !!t&&t.cols<8&&addColumnAfter(state,dispatch)},deleteRow,deleteColumn,deleteTable}
export const nextCell=goToNextCell(1),previousCell=goToNextCell(-1)
// Referências são agrupadas pela geometria da coluna efetivamente renderizada.
export function collectPageNotes(editor,count,gap,zoom,layout=null){
 const rect=editor.getBoundingClientRect(),step=rect.width+gap*zoom/100
 const notes=Array.from({length:count},()=>[])
 Array.from(editor.querySelectorAll('sup[data-minuta-note]')).forEach((el,i)=>{
  const at=Math.max(0,Math.min(count-1,(layout?layout.pageIndex(el.getBoundingClientRect()):Math.floor((el.getBoundingClientRect().left-rect.left)/step))))
  notes[at].push({number:i+1,text:el.getAttribute('data-minuta-note')})
 })
 return notes
}
export async function encodeLocalImage(file,maxLength=IMAGE_LIMIT){
 if(!file||file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Escolha PNG, JPEG ou WebP de até 5 MB.')
 const sig=new Uint8Array(await file.slice(0,12).arrayBuffer())
 const png=sig[0]===137&&sig[1]===80&&sig[2]===78&&sig[3]===71&&sig[4]===13&&sig[5]===10&&sig[6]===26&&sig[7]===10
 const jpeg=sig[0]===255&&sig[1]===216&&sig[2]===255
 const webp=String.fromCharCode(...sig.slice(0,4))==='RIFF'&&String.fromCharCode(...sig.slice(8,12))==='WEBP'
 if(!((file.type==='image/png'&&png)||(file.type==='image/jpeg'&&jpeg)||(file.type==='image/webp'&&webp)))throw Error('O conteúdo não corresponde a um formato de imagem permitido.')
 const bitmap=await createImageBitmap(file)
 try{
  if(bitmap.width*bitmap.height>25000000)throw Error('Imagem excede 25 megapixels.')
  const scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Não foi possível preparar a imagem.')
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  for(const quality of [.8,.65,.5,.35,.2]){const src=canvas.toDataURL('image/jpeg',quality);if(safeImage(src)&&src.length<=maxLength)return {src,width:canvas.width,height:canvas.height}}
  throw Error('A imagem continua grande demais após compressão.')
 }finally{bitmap.close()}
}
