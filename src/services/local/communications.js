import {database,doc,updateExistingDocs} from './database.js'
import {canAccess} from '../../utils/mechanicAccess.js'
import {canAccessOwnedRow} from '../../utils/accessScope.js'
import {belongsToProcess,mergeProcessDeadlines,pendingDates,protocolPatch,documentLink} from '../../utils/communications.mjs'

function validate(user,levels,process,rows){
  const actor=levels&&user?.isCloud&&user.profileMode!=='pgm'&&user.profileMode!=='ceo'?{...user,levels}:user
  if(!canAccess(actor,'autos')||!canAccess(actor,'processos',2)||!canAccess(actor,'prazos',2)||!canAccessOwnedRow(process,actor)||rows.some(r=>!canAccessOwnedRow(r,actor)||!belongsToProcess(r,process.numero)))throw Error('Acesso insuficiente ou prazo de outro processo.')
}
export async function saveCommunication({process,ids,user,kind,date,document,reference}){
  if(!process?.documentId||!ids.length||new Set(ids).size!==ids.length)throw Error('Selecione prazos válidos.')
  if(!['communication','protocol','response'].includes(kind))throw Error('Operação inválida.')
  const refs=[doc(database,'processos',process.documentId),...ids.map(id=>doc(database,'prazos',id))]
  const now=new Date().toISOString(),operationId=crypto.randomUUID(),link=documentLink(document)
  await updateExistingDocs(refs,([current,...rows],data,levels)=>{
    if(current.numero!==process.numero)throw Error('Processo alterado.')
    validate(user,levels,current,rows)
    const stored=Object.entries(data.prazos||{}).map(([id,r])=>({...r,documentId:id}))
    const merged=mergeProcessDeadlines(current,stored)
    const changes=new Map()
    const patches=rows.map((row,i)=>{
      let patch
      if(kind==='protocol')patch=protocolPatch(row,{date,document:link,reference,user,operationId,now})
      else if(kind==='communication')patch={comunicacaoDocumento:link}
      else {
        if(!row.protocoloManual&&String(row.status||'').toLowerCase()!=='protocolado'&&row.andamentoIntimacao!=='Protocolado')throw Error('O prazo ainda não foi protocolado.')
        patch={respostaDocumento:link}
        if(row.protocoloManual)patch.protocoloManual={...row.protocoloManual,documento:link}
      }
      changes.set(ids[i],patch)
      return patch
    })
    const embedded=Array.isArray(current.prazos)?current.prazos.map((r,i)=>{
      const pair=merged.find(x=>x.embeddedIndex===i&&changes.has(x.documentId))
      return pair?{...r,...changes.get(pair.documentId),documentId:pair.documentId}:r
    }):null
    const updated=merged.map(r=>({...r,...(changes.get(r.documentId)||{})}))
    const dates=pendingDates(updated)
    const processPatch=embedded?{prazos:embedded}:{}
    if(kind==='protocol'){
      processPatch.prazo=dates[0]?dates[0].split('-').reverse().join('/'):''
      // Keep the case's actual latest known protocol if it is later than this entry.
      const previous=String(current.dataUltimoProtocolo||'')
      const previousKey=previous.includes('/')?previous.split(' ')[0].split('/').reverse().join('-'):previous.slice(0,10)
      if(!previousKey||date>=previousKey)processPatch.dataUltimoProtocolo=date.split('-').reverse().join('/')
    }
    return [Object.keys(processPatch).length?processPatch:null,...patches]
  })
}
