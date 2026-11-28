import {dateKey} from './minutas.mjs'

export const belongsToProcess=(row,numero)=>(row.processo??row.numeroProcesso)===numero
const signature=row=>JSON.stringify([String(row.item??'Prazo processual').trim()||'Prazo processual',dateKey(row.vencimento)||String(row.vencimento??'').trim()])
// Pair legacy embedded mirrors one-to-one; never collapse two separate stored deadlines.
export function mergeProcessDeadlines(process,rows){
  if(!process?.numero)return []
  const stored=rows.filter(r=>belongsToProcess(r,process?.numero))
  const embedded=Array.isArray(process?.prazos)?process.prazos:[]
  const used=new Set()
  const result=stored.map(row=>({...row,deadlineKey:'stored:'+String(row.documentId??row.id)}))
  for(let i=0;i<embedded.length;i++){
    const e=embedded[i]
    let match=stored.findIndex((r,j)=>!used.has(j)&&((e.documentId&&e.documentId===r.documentId)||(e.id&&(e.id===r.id||e.id===r.documentId))))
    if(match<0)match=stored.findIndex((r,j)=>!used.has(j)&&signature(r)===signature(e)&&String(r.status??'Planejado')===String(e.status??'Planejado'))
    if(match<0)match=stored.findIndex((r,j)=>!used.has(j)&&signature(r)===signature(e))
    if(match>=0){used.add(match);result[match]={...result[match],embeddedIndex:i}}
    else result.push({...e,documentId:'',deadlineKey:'legacy:'+i,embeddedIndex:i})
  }
  return result
}
export function hasProtocol(row){return !!row.protocoloManual||String(row.status??'').toLowerCase()==='protocolado'||row.andamentoIntimacao==='Protocolado'}
export function communicationPending(row){return !hasProtocol(row)&&String(row.status??'').toLowerCase()!=='suspenso'}
export function pendingDates(rows){
  return rows.filter(communicationPending).map(r=>dateKey(r.vencimento)).filter(Boolean).sort()
}
export function communicationStatus(row,today){
  if(hasProtocol(row))return 'Protocolado'
  if(!communicationPending(row))return row.status||'Suspenso'
  const date=dateKey(row.vencimento)
  return date&&date<today?'Vencido sem protocolo':date?'Em aberto':'Sem vencimento'
}
export function localToday(now=new Date()){
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-')
}
export function documentLink(doc){
  return doc?{key:String(doc.id),reference:String(doc.reference||doc.pjeReference||''),name:String(doc.name||'Documento'),source:String(doc.source||'')}:null
}
export function resolveDocument(link,docs){
  if(!link)return null
  const exact=docs.find(d=>d.id===link.key)
  if(exact)return exact
  if(!link.reference)return null
  const matches=docs.filter(d=>String(d.reference||d.pjeReference||'')===link.reference)
  return matches.length===1?matches[0]:null
}
export function protocolPatch(row,{date,document,reference,user,operationId,now}){
  if(!communicationPending(row))throw Error('Um dos prazos selecionados já foi protocolado ou está suspenso.')
  if(!dateKey(date)||dateKey(date)!==date||date>localToday(new Date(now)))throw Error('Informe a data real do protocolo, sem data futura.')
  return {status:'Protocolado',andamentoIntimacao:'Protocolado',protocoloManual:{id:operationId,data:date,registradoEm:now,registradoPor:String(user?.uid||''),nomeUsuario:String(user?.displayName||''),referencia:String(reference||'').trim(),documento:document||null}}
}
