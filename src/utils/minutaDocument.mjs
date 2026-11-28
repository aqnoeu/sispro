
import { Schema } from 'prosemirror-model'
import {insertionNodes,linkMark,insertionLimits} from './minutaInsert.mjs'
import { TextSelection } from 'prosemirror-state'
import { splitBlockAs } from 'prosemirror-commands'
import { DEFAULT_PAGE,isPageSettings } from './minutaPages.mjs'
import { DEFAULT_MARGINS,PARAGRAPH_STYLES,isMargins,isLeft,isRight,isFirst,isSpace,isLine,isTab,isStyle,leftMm,clamp } from './minutaLayout.mjs'
import { liftListItem, sinkListItem, wrapInList } from 'prosemirror-schema-list'
export const FONTS=['Arial','Times New Roman','Calibri','Georgia','Verdana','Courier New']
export const SIZES=[8,9,10,11,12,13,14,16,18,20,22,24,28,32,36,48,72]
export const ALIGN=['left','center','right','justify']
const validate=(predicate)=>(value)=>{if(!predicate(value))throw new RangeError('Formatação de minuta inválida.')}
const oneOf=values=>validate(value=>values.includes(value))
const safeFont=value=>FONTS.includes(value)?value:'Arial'
const safeSize=value=>SIZES.includes(value)?value:12
const safeAlign=value=>ALIGN.includes(value)?value:'left'
const safeIndent=value=>Number.isInteger(value)&&value>=0&&value<=8?value:0
const attrs={align:{default:'left',validate:oneOf(ALIGN)},indent:{default:0,validate:validate(v=>Number.isInteger(v)&&v>=0&&v<=8)},
  leftMm:{default:null,validate:validate(isLeft)},rightMm:{default:0,validate:validate(isRight)},firstMm:{default:0,validate:validate(isFirst)},
  line:{default:1.5,validate:validate(isLine)},before:{default:null,validate:validate(isSpace)},after:{default:null,validate:validate(isSpace)},tabMm:{default:12.5,validate:validate(isTab)},style:{default:'normal',validate:validate(isStyle)},pageBreakBefore:{default:false,validate:validate(v=>typeof v==='boolean')},legalRole:{default:null,validate:validate(v=>v===null||['body','address','case','title','topic','quote','signature'].includes(v))},legalBox:{default:false,validate:validate(v=>typeof v==='boolean')}}
export const DEFAULT_PARAGRAPH=Object.freeze(Object.fromEntries(Object.entries(attrs).map(([key,value])=>[key,value.default])))
function safeParagraph(el){
 const raw={align:safeAlign(el.style.textAlign),indent:safeIndent(Number(el.getAttribute('data-indent'))),pageBreakBefore:el.getAttribute('data-page-break-before')==='true'}
 const role=el.getAttribute('data-legal-role');if(['body','address','case','title','topic','quote','signature'].includes(role))raw.legalRole=role
 raw.legalBox=el.getAttribute('data-legal-box')==='true'
 const keys={leftMm:isLeft,rightMm:isRight,firstMm:isFirst,line:isLine,before:isSpace,after:isSpace,tabMm:isTab,style:isStyle}
 for(const [key,valid] of Object.entries(keys)){
  const value=el.getAttribute('data-format-'+key.toLowerCase())
  if(value===null)continue
  const parsed=key==='style'?value:value==='null'?null:Number(value)
  if(valid(parsed))raw[key]=parsed
 }
 return raw
}
function paragraphDOM(node){
 const a=node.attrs
 const style=['text-align:'+safeAlign(a.align),'margin-left:'+leftMm(a)+'mm','margin-right:'+a.rightMm+'mm','text-indent:'+a.firstMm+'mm','line-height:'+a.line,'tab-size:'+a.tabMm+'mm']
 if(a.before!==null)style.push('margin-top:'+a.before+'pt')
 if(a.after!==null)style.push('margin-bottom:'+a.after+'pt')
 const data={'data-indent':safeIndent(a.indent),'class':'minuta-paragraph--'+a.style,'data-page-break-before':String(a.pageBreakBefore),'data-legal-role':a.legalRole,'data-legal-box':String(a.legalBox),'style':style.join(';')}
 for(const key of ['leftMm','rightMm','firstMm','line','before','after','tabMm','style'])data['data-format-'+key.toLowerCase()]=String(a[key])
 return ['p',data,0]
}
export const minutaSchema=new Schema({
  nodes:{
    doc:{content:'block+',attrs:{margins:{default:DEFAULT_MARGINS,validate:validate(isMargins)},page:{default:DEFAULT_PAGE,validate:validate(isPageSettings)}}},
    paragraph:{group:'block',content:'inline*',attrs,parseDOM:[{tag:'p',getAttrs:safeParagraph},{tag:'div',getAttrs:()=>({align:'left',indent:0})}],toDOM:paragraphDOM},
    text:{group:'inline'},
    hard_break:{inline:true,group:'inline',selectable:false,parseDOM:[{tag:'br'}],toDOM:()=>['br']},
    bullet_list:{group:'block',content:'list_item+',parseDOM:[{tag:'ul'}],toDOM:()=>['ul',0]},
    ordered_list:{group:'block',content:'list_item+',attrs:{order:{default:1,validate:validate(v=>Number.isInteger(v)&&v>=1&&v<=1000000)}},parseDOM:[{tag:'ol',getAttrs:el=>({order:Math.min(1000000,Math.max(1,parseInt(el.getAttribute('start'),10)||1))})}],toDOM:node=>['ol',node.attrs.order===1?{}:{start:node.attrs.order},0]},
    list_item:{content:'paragraph block*',defining:true,parseDOM:[{tag:'li'}],toDOM:()=>['li',0]},
    ...insertionNodes
  },
  marks:{
    link:linkMark,
    strong:{parseDOM:[{tag:'strong'},{tag:'b',getAttrs:el=>el.style.fontWeight==='normal'?false:null},{style:'font-weight',getAttrs:v=>/^(bold|[6-9]00)$/.test(v)?null:false}],toDOM:()=>['strong',0]},
    em:{parseDOM:[{tag:'em'},{tag:'i'},{style:'font-style=italic'}],toDOM:()=>['em',0]},
    underline:{parseDOM:[{tag:'u'},{style:'text-decoration',getAttrs:v=>v.includes('underline')?null:false}],toDOM:()=>['u',0]},
    font:{attrs:{family:{validate:oneOf(FONTS)}},parseDOM:[{style:'font-family',getAttrs:v=>{const family=v.split(',')[0].trim().replace(/['"]/g,'');return FONTS.includes(family)?{family}:false}}],toDOM:mark=>['span',{style:'font-family:'+safeFont(mark.attrs.family)},0]},
    size:{attrs:{pt:{validate:oneOf(SIZES)}},parseDOM:[{style:'font-size',getAttrs:v=>{const m=/^(\d+)pt$/.exec(v);return m&&SIZES.includes(Number(m[1]))?{pt:Number(m[1])}:false}}],toDOM:mark=>['span',{style:'font-size:'+safeSize(mark.attrs.pt)+'pt'},0]}
  }
})
export function readMinutaDocument(minuta){
  if(minuta?.documento!=null){
    if(![1,2,3,4].includes(minuta.documento.versao))throw Error('Formato de minuta não suportado. O documento original foi preservado.')
    try{const doc=minutaSchema.nodeFromJSON(minuta.documento.conteudo);if(doc.type!==minutaSchema.nodes.doc)throw Error();doc.check();insertionLimits(doc);return doc}catch{throw Error('Documento estruturado inválido. O original foi preservado.')}
  }
  return minutaSchema.node('doc',null,String(minuta?.texto??'').split(/\r\n|\r|\n/).map(line=>minutaSchema.node('paragraph',null,line?minutaSchema.text(line):null)))
}
export function plainText(doc){
  if(doc.isText)return doc.text
  if(doc.type===minutaSchema.nodes.hard_break)return '\n'
  if(doc.type.name==='image')return '[Imagem'+(doc.attrs.alt?': '+doc.attrs.alt:'')+']'
  if(doc.type.name==='citation')return doc.attrs.text
  if(doc.type.name==='footnote')return '[Nota: '+doc.attrs.text+']'
  if(doc.type.name==='table_row'){const cells=[];doc.forEach(cell=>cells.push(plainText(cell)));return cells.join('\t')}
  const children=[];doc.forEach(child=>children.push(plainText(child)))
  return children.join(doc.isTextblock?'':'\n')
}
export function documentPayload(doc){doc.check();insertionLimits(doc);return {versao:4,conteudo:doc.toJSON()}}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical)
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]))
  return value
}
export function minutaRevision(minuta){return JSON.stringify(canonical([minuta?.revisao??null,minuta?.atualizadoEm??null,minuta?.status??null,minuta?.texto??null,minuta?.documento??null]))}
export function setFormattingMark(type,attrs){return (state,dispatch)=>{
  const {from,to,empty}=state.selection
  const mark=type.create(attrs)
  if(dispatch){const tr=state.tr;if(empty){tr.removeStoredMark(type).addStoredMark(mark)}else{tr.removeMark(from,to,type).addMark(from,to,mark)}dispatch(tr.scrollIntoView())}
  return true
}}
export function currentMark(state,type){const {from,to,empty,$from}=state.selection; if(empty)return type.isInSet(state.storedMarks||$from.marks());let found=null;state.doc.nodesBetween(from,to,node=>{if(!found&&node.isText)found=type.isInSet(node.marks)});return found}
export function paragraphFormat(transform){return (state,dispatch)=>{
  const {from,to}=state.selection,tr=state.tr
  let found=false
  state.doc.nodesBetween(from,to,(node,pos)=>{if(node.type===minutaSchema.nodes.paragraph){found=true;const next=transform(node.attrs);if(next)tr.setNodeMarkup(pos,undefined,next)}})
  if(found&&dispatch&&tr.docChanged)dispatch(tr.scrollIntoView())
  return found
}}
export function alignParagraph(align){return paragraphFormat(a=>({...a,align:safeAlign(align)}))}
export function insideList(state){for(let i=state.selection.$from.depth;i>0;i--){const n=state.selection.$from.node(i);if(n.type===minutaSchema.nodes.bullet_list||n.type===minutaSchema.nodes.ordered_list)return n.type}return null}
export function changeIndent(delta){return (state,dispatch)=>{
  if(insideList(state)){const cmd=delta>0?sinkListItem:liftListItem;return cmd(minutaSchema.nodes.list_item)(state,dispatch)}
  return paragraphFormat(a=>a.leftMm===null?({...a,indent:Math.max(0,Math.min(8,a.indent+delta))}):({...a,leftMm:clamp(a.leftMm+delta*6.35,0,50.8)}))(state,dispatch)
}}
export function toggleList(type){return (state,dispatch)=>{
  const list=insideList(state)
  if(list===type)return liftListItem(minutaSchema.nodes.list_item)(state,dispatch)
  if(list){const {$from}=state.selection;for(let i=$from.depth;i>0;i--)if($from.node(i).type===list){if(dispatch)dispatch(state.tr.setNodeMarkup($from.before(i),type,type===minutaSchema.nodes.ordered_list?{order:1}:null).scrollIntoView());return true}}
  return wrapInList(type)(state,dispatch)
}}
export function hardBreak(state,dispatch){if(!(state.selection instanceof TextSelection))return false;if(dispatch)dispatch(state.tr.replaceSelectionWith(minutaSchema.nodes.hard_break.create()).scrollIntoView());return true}

export function setMargin(side,value){return (state,dispatch)=>{
 if(!Object.hasOwn(DEFAULT_MARGINS,side))return false
 const next={...state.doc.attrs.margins,[side]:value}
 if(!isMargins(next))return false
 if(dispatch&&next[side]!==state.doc.attrs.margins[side])dispatch(state.tr.setDocAttribute('margins',next))
 return true
}}
export function setParagraphProperty(key,value){
 const valid={leftMm:isLeft,rightMm:isRight,firstMm:isFirst,line:isLine,before:isSpace,after:isSpace,tabMm:isTab,style:isStyle}[key]
 return (state,dispatch)=>!!valid&&valid(value)&&paragraphFormat(a=>({...a,[key]:value}))(state,dispatch)
}
export function clearFormatting(state,dispatch){
 const {from,to,empty}=state.selection,tr=state.tr
 if(empty)tr.setStoredMarks([]);else for(const mark of Object.values(minutaSchema.marks))if(mark!==minutaSchema.marks.link)tr.removeMark(from,to,mark)
 state.doc.nodesBetween(from,to,(node,pos)=>{if(node.type===minutaSchema.nodes.paragraph)tr.setNodeMarkup(pos,undefined,{...DEFAULT_PARAGRAPH,pageBreakBefore:node.attrs.pageBreakBefore,legalRole:node.attrs.legalRole})})
 if(dispatch)dispatch(tr.scrollIntoView())
 return true
}
export function insertTab(state,dispatch){
 if(insideList(state))return sinkListItem(minutaSchema.nodes.list_item)(state,dispatch)
 if(!(state.selection instanceof TextSelection))return false
 if(dispatch)dispatch(state.tr.insertText('\t').scrollIntoView())
 return true
}

export function setPageSetting(key,value){return (state,dispatch)=>{
 if(!Object.hasOwn(DEFAULT_PAGE,key)&&key!=='paper')return false
 const next={...state.doc.attrs.page,[key]:value}
 if(!isPageSettings(next))return false
 if(dispatch&&next[key]!==state.doc.attrs.page[key])dispatch(state.tr.setDocAttribute('page',next))
 return true
}}
export const splitMinutaParagraph=splitBlockAs(node=>node.type===minutaSchema.nodes.paragraph?{type:node.type,attrs:{...node.attrs,pageBreakBefore:false}}:null)
export function insertPageBreak(state,dispatch){
 const {$from,empty}=state.selection
 if(!(state.selection instanceof TextSelection)||!empty||$from.depth!==1||$from.parent.type!==minutaSchema.nodes.paragraph)return false
 const pos=$from.pos,node=$from.parent
 if($from.parentOffset===0&&$from.index(0)>0){
  if(node.attrs.pageBreakBefore)return false
  if(dispatch)dispatch(state.tr.setNodeMarkup($from.before(),undefined,{...node.attrs,pageBreakBefore:true}).scrollIntoView())
  return true
 }
 if(dispatch){
  const tr=state.tr.split(pos,1,[{type:node.type,attrs:{...node.attrs,pageBreakBefore:true}}])
  tr.setSelection(TextSelection.create(tr.doc,pos+2)).ensureMarks(state.storedMarks||$from.marks())
  dispatch(tr.scrollIntoView())
 }
 return true
}
export function removePageBreak(state,dispatch){
 const {$from}=state.selection
 if($from.depth!==1||$from.parent.type!==minutaSchema.nodes.paragraph||!$from.parent.attrs.pageBreakBefore)return false
 if(dispatch)dispatch(state.tr.setNodeMarkup($from.before(),undefined,{...$from.parent.attrs,pageBreakBefore:false}).scrollIntoView())
 return true
}
