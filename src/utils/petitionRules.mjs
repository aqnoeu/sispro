
import {Fragment} from 'prosemirror-model'
import {minutaSchema as s,documentPayload,plainText,FONTS,SIZES,ALIGN,paragraphFormat} from './minutaDocument.mjs'
import {LINE_SPACING,isMargins,isFirst,isLeft,isSpace} from './minutaLayout.mjs'
import {closeHistory} from 'prosemirror-history'
export const ROLES={body:'Corpo',address:'Endereçamento',case:'Número do processo',title:'Título da peça',topic:'Título de tópico',quote:'Citação',signature:'Assinatura'}
const bool=v=>typeof v==='boolean',num=(a,b)=>v=>Number.isInteger(v)&&v>=a&&v<=b
export const RULES={
 paper:{label:'Papel',default:'letter',options:['a4','letter'],valid:v=>['a4','letter'].includes(v)},
 margins:{label:'Margens (mm)',default:{left:30,top:27,right:23,bottom:23},valid:isMargins},
 font:{label:'Fonte do corpo',default:'Arial',options:FONTS,valid:v=>FONTS.includes(v)},
 size:{label:'Tamanho do corpo (pt)',default:12,options:SIZES,valid:v=>SIZES.includes(v)},
 align:{label:'Alinhamento do corpo',default:'justify',options:ALIGN,valid:v=>ALIGN.includes(v)},
 first:{label:'Recuo de primeira linha (mm)',default:10,min:0,max:30,valid:isFirst},
 line:{label:'Entrelinhas',default:1.15,options:LINE_SPACING,valid:v=>LINE_SPACING.includes(v)},
 before:{label:'Espaçamento antes (pt)',default:0,min:0,max:36,valid:isSpace},
 after:{label:'Espaçamento depois (pt)',default:0,min:0,max:36,valid:isSpace},
 bodyGap:{label:'Uma linha vazia entre parágrafos do corpo',default:true,valid:bool},
 addressBold:{label:'Endereçamento em negrito, sem recuo',default:true,valid:bool},
 caseBold:{label:'Número do processo em negrito, sem recuo',default:true,valid:bool},
 caseGap:{label:'Linhas vazias após número do processo',default:6,min:0,max:10,valid:num(0,10)},
 titleBox:{label:'Título em caixa cinza, centralizado e em caixa alta',default:true,valid:bool},
 quoteIndent:{label:'Recuo esquerdo da citação (mm)',default:40,min:0,max:50,valid:isLeft},
 quoteGap:{label:'Linha vazia antes e depois de citação',default:true,valid:bool},
 topicGap:{label:'Linha vazia entre tópico e corpo',default:true,valid:bool},
 signatureCenter:{label:'Assinatura centralizada',default:true,valid:bool},
 numbering:{label:'Numeração automática',default:true,valid:bool}
}
export const SCOPE_ORDER=['institution','cabinet','personal']
export const scopeLabel={institution:'Procuradoria',cabinet:'Gabinete',personal:'Pessoal'}
export function presetRules(){return Object.fromEntries(Object.entries(RULES).map(([k,r])=>[k,{enabled:true,value:structuredClone(r.default),locked:false}]))}
export function validateRules(rules){
 if(!rules||typeof rules!=='object'||Array.isArray(rules))throw Error('Regras inválidas.')
 for(const [k,r] of Object.entries(rules)){
  if(!Object.hasOwn(RULES,k)||!r||typeof r!=='object'||typeof r.enabled!=='boolean'||typeof r.locked!=='boolean'||!RULES[k].valid(r.value))throw Error('Regra inválida: '+k)
 }
 return rules
}
export function modelMeta(payload={}){const m=payload.petition;if(!m)return {general:false,rules:{},guidance:''}
 if(typeof m.general!=='boolean'||typeof m.guidance!=='string'||m.guidance.length>12000)throw Error('Configuração de petição inválida.')
 return {general:m.general,rules:validateRules(m.rules),guidance:m.guidance}
}
export function effectiveRules(entries,selected=null){
 const rules={},origins={},guidance=[]
 function add(entry){const m=modelMeta(entry.payload);if(m.guidance.trim())guidance.push({scope:entry.scope,text:m.guidance})
  for(const [k,r] of Object.entries(m.rules)){if(rules[k]?.locked)continue;rules[k]={...r,locked:entry.scope!=='personal'&&r.locked};origins[k]=entry.title}
 }
 for(const scope of SCOPE_ORDER){
  const general=entries.filter(e=>e.kind==='model'&&e.scope===scope&&e.payload?.petition?.general===true)
  if(general.length>1)throw Error('Existe mais de um modelo geral em '+scopeLabel[scope]+'. Escolha apenas um nas Configurações.')
  if(general.length)add(general[0])
 }
 if(selected&&!selected.payload?.petition?.general)add(selected)
 return {rules,origins,guidance}
}
export const roleOf=n=>n.attrs.legalRole||({title:'title',quote:'quote',heading1:'topic',heading2:'topic'}[n.attrs.style]||'body')
export function classifyParagraph(role){return paragraphFormat(a=>({...a,legalRole:role}))}
export function formatPetition(doc,rules){
 validateRules(rules)
 const enabled=k=>rules[k]?.enabled===true, value=k=>rules[k]?.value, on=k=>enabled(k)&&value(k)===true
 const attrs={...doc.attrs,page:{...doc.attrs.page}}
 if(enabled('paper'))attrs.page.paper=value('paper')
 if(enabled('margins'))attrs.margins={...value('margins')}
 if(enabled('numbering'))attrs.page.numbering=value('numbering')
 function convert(n,root=false){
  if(n.isText)return n
  const a={...n.attrs},kids=[]
  if(n.type===s.nodes.paragraph){
   const role=roleOf(n),body=role==='body'
   if(body&&enabled('align'))a.align=value('align')
   if(body&&enabled('first'))a.firstMm=value('first')
   if(enabled('line'))a.line=value('line')
   if(enabled('before'))a.before=value('before')
   if(enabled('after'))a.after=value('after')
   const bold=role==='address'&&on('addressBold')||role==='case'&&on('caseBold'),title=role==='title'&&on('titleBox')
   if(bold){a.firstMm=0}
   if(title){a.align='center';a.firstMm=0;a.style='normal';a.legalRole='title';a.legalBox=true}
   if(role==='quote'&&enabled('quoteIndent')){a.leftMm=value('quoteIndent');a.indent=0;a.firstMm=0}
   if(role==='signature'&&on('signatureCenter')){a.align='center';a.firstMm=0}
   n.forEach(ch=>{
    if(!ch.isText){kids.push(ch);return}
    let marks=ch.marks
    if(body&&enabled('font')||title)marks=s.marks.font.create({family:title?'Arial':value('font')}).addToSet(marks)
    if(body&&enabled('size')||title)marks=s.marks.size.create({pt:title?12:value('size')}).addToSet(marks)
    if(bold||title)marks=s.marks.strong.create().addToSet(marks)
    kids.push(s.text(title?ch.text.split(/(\{\{[a-zA-Z_][a-zA-Z0-9_]*\}\})/g).map((part,i)=>i%2?part:part.toLocaleUpperCase('pt-BR')).join(''):ch.text,marks))
   })
   return n.type.create(a,Fragment.fromArray(kids),n.marks)
  }
  n.forEach(ch=>kids.push(root&&ch.type===s.nodes.paragraph?convert(ch):ch))
  if(root){
   const out=[],blank=()=>s.nodes.paragraph.create({align:enabled('align')?value('align'):'left',firstMm:enabled('first')?value('first'):0,line:enabled('line')?value('line'):1.5,before:enabled('before')?value('before'):null,after:enabled('after')?value('after'):null})
   const empty=n=>n.type===s.nodes.paragraph&&n.content.size===0
   for(let i=0;i<kids.length;i++){
    const n=kids[i];if(empty(n)){out.push(n);continue}
    const prev=out.findLast(x=>!empty(x))
    if(prev?.type===s.nodes.paragraph&&n.type===s.nodes.paragraph){
     const a=roleOf(prev),b=roleOf(n);let count=0
     for(let j=out.length-1;j>=0&&empty(out[j]);j--)count++
     const need=Math.max(a==='case'&&enabled('caseGap')?value('caseGap'):0,on('bodyGap')&&a==='body'&&b==='body'?1:0,on('topicGap')&&a==='topic'&&b==='body'?1:0,on('quoteGap')&&(a==='quote'||b==='quote')?1:0)
     for(let j=count;j<need;j++)out.push(blank())
    }
    out.push(n)
   }
   return n.type.create(attrs,Fragment.fromArray(out))
  }
  return n.type.create(a,Fragment.fromArray(kids),n.marks)
 }
 const result=convert(doc,true);documentPayload(result);return result
}
export function applyPetitionRules(rules){return(state,dispatch)=>{
 const doc=formatPetition(state.doc,rules)
 if(dispatch&&!doc.eq(state.doc)){
  // Keep selection mapped through the transaction; text and embedded elements are retained.
  const tr=state.tr.replaceWith(0,state.doc.content.size,doc.content).setDocAttribute('margins',doc.attrs.margins).setDocAttribute('page',doc.attrs.page)
  dispatch(closeHistory(tr).scrollIntoView())
 }
 return true
}}
