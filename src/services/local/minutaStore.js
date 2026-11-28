
import {database,doc,inspectExistingDoc,updateExistingDoc} from './database.js'
import {canAccess,canOpenRoute} from '../../utils/mechanicAccess.js'
import {canAccessOwnedRow} from '../../utils/accessScope'
import {prazoEncerrado} from '../../utils/minutas.mjs'
import {documentPayload,plainText,minutaRevision} from '../../utils/minutaDocument.mjs'
function authorize(row,data,user,levels,write=false){
  const effective=user.isCloud&&user.profileMode==='standard'&&levels?{...user,levels}:user
  const numero=row.processo??row.numeroProcesso
  const processo=numero&&Object.values(data.processos||{}).find(p=>p.numero===numero&&canAccessOwnedRow(p,effective))
  if(!canOpenRoute(effective,'/minutas')||!canAccessOwnedRow(row,effective)||!processo)throw Error('Minuta não localizada ou acesso revogado.')
  if(write&&(!canAccess(effective,'prazos',2)||prazoEncerrado(row)||row.minuta?.status==='concluida'))throw Error('Minuta somente para leitura ou acesso de edição revogado.')
  return {prazo:row,processo,canWrite:canAccess(effective,'prazos',2)&&!prazoEncerrado(row)&&row.minuta?.status!=='concluida'}
}
export function loadMinuta(id,user){
  return inspectExistingDoc(doc(database,'prazos',id),(row,data,levels)=>authorize(row,data,user,levels))
}
export async function saveMinuta(id,user,expected,document,complete){
  const texto=plainText(document),documento=documentPayload(document)
  if(complete&&!texto.trim())throw Error('Escreva a minuta antes de concluir.')
  const result=await updateExistingDoc(doc(database,'prazos',id),(row,data,levels)=>{
    authorize(row,data,user,levels,true)
    if(minutaRevision(row.minuta)!==expected)throw Error('A minuta foi alterada em outro ambiente. Seu texto permanece aberto; não será sobrescrito.')
    return {minuta:{...row.minuta,texto,documento,status:complete?'concluida':'rascunho',responsavel:row.minuta?.responsavel||user.displayName||'Usuário',responsavelUid:row.minuta?.responsavelUid||user.uid||'',atualizadoEm:new Date().toISOString(),revisao:crypto.randomUUID()}}
  })
  return result.minuta
}
