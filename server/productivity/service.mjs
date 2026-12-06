import {randomUUID} from 'node:crypto'
import {activityKey,validateActivity,summarize} from '../../src/utils/productivity.mjs'
import {fault,monthOk} from './drive-store.mjs'
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const exact=(o,fields)=>object(o)&&Object.keys(o).length===fields.length&&fields.every(k=>Object.hasOwn(o,k))
const caps={
 list:[],suggest:[],institution:[],save:['expected','id','row'],import:['expected','rows'],
 close:['expected'],remove:['expected','id'],capture:['expected','sourceId']
}
const rowFields=['data','categoria','processo','parte','atividade']
const documentId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x)
const revision=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x)
const officeDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'})
function validate(input,month){
 if(!exact(input,rowFields)||rowFields.some(k=>typeof input[k]!=='string'))throw fault(400,'Dados do lançamento inválidos.')
 try{const output=validateActivity(input);if(!output.data.startsWith(month+'-'))throw Error();return output}
 catch{throw fault(400,'Confira a data, a competência e os campos do lançamento.')}
}
export function suggestionsFromWorkspace(workspace,month){
 const source=workspace?.data?.prazos
 if(!object(source))return []
 return Object.entries(source).flatMap(([sourceId,deadline])=>{
  const m=deadline?.minuta, at=m?.atualizadoEm
  if(m?.status!=='concluida'||typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(at)||
     !Number.isFinite(Date.parse(at))||sourceId.length>100||!deadline.item||!deadline.processo)return []
  try{const data=officeDate.format(new Date(at));if(!data.startsWith(month+'-'))return []
   return [{sourceId,...validateActivity({data,categoria:'Judicial',processo:deadline.processo,parte:deadline.parte,atividade:deadline.item})}]
  }catch{return []}
 })
}
export function createInstitutionProductivity({context,config,store,revalidate,readWorkspace}){
 const check=async()=>{
  const c=await revalidate()
  if(c.scopeVersion!==context.scopeVersion||c.uid!==context.uid||c.institutionId!==context.institutionId||c.cabinetId!==context.cabinetId||
     c.level!==context.level||c.institutionReports!==context.institutionReports)throw fault(409,'Sua lotação ou permissão mudou. Reabra a planilha.')
 }
 const view=(record)=>({revision:record.revision,rows:record.rows,closed:record.closed,canWrite:context.level>=2,canDelete:context.level>=3})
 return async function execute(command){
  const {action,month,scopeVersion,...params}=command
  if(action==='capability'){
   if(!exact(command,['action']))throw fault(400)
   const canAccessCabinet=Boolean(context.cabinetId&&Object.hasOwn(config.ledgers,context.cabinetId))
   const institutionReports=context.institutionReports&&Object.keys(config.ledgers).length>0
   if(!canAccessCabinet&&!institutionReports)throw fault(403)
   return {available:true,canAccessCabinet,institutionReports,scopeVersion:context.scopeVersion}
  }
  if(!monthOk(month)||!Object.hasOwn(caps,action)||!exact(params,caps[action]))throw fault(400)
  if(scopeVersion!==context.scopeVersion)throw fault(409,'Sua lotação ou permissão mudou. Reabra a planilha.')
  if(action==='institution'){
   if(!context.institutionReports)throw fault(403)
   const ids=Object.keys(config.ledgers).filter(c=>Object.hasOwn(config.ledgers[c],month))
   if(ids.length>12)throw fault(503,'O consolidado precisa ser homologado para mais de doze gabinetes.')
   const configured=Object.keys(config.ledgers)
   if(ids.length!==configured.length||!ids.length)throw fault(503,'Configure a competência de todos os gabinetes para consolidar.')
   let judicial=0,extrajudicial=0
   for(let i=0;i<ids.length;i+=4){
    const records=await Promise.all(ids.slice(i,i+4).map(cabinetId=>store.head({institutionId:context.institutionId,cabinetId,month})))
    for(const record of records){const a=summarize(record.rows,month);judicial+=a.judicial;extrajudicial+=a.extrajudicial}
   }
   await check()
   return {judicial,extrajudicial,total:judicial+extrajudicial}
  }
  if(!context.cabinetId||!Object.hasOwn(config.ledgers,context.cabinetId))throw fault(403)
  const instance={institutionId:context.institutionId,cabinetId:context.cabinetId,month}
  if(!['list','suggest'].includes(action)&&(context.level<2||['remove','close'].includes(action)&&context.level<3))throw fault(403)
  const current=await store.head(instance)
  if(action==='list'){await check();return view(current)}
  if(action==='suggest'){
   const suggestions=suggestionsFromWorkspace(await readWorkspace(),month).filter(row=>!current.rows.some(x=>x.sourceId===row.sourceId)).slice(0,100)
   await check();return suggestions
  }
  if(!revision(params.expected)||current.revision!==params.expected||current.closed)throw fault(409,'A revisão mudou ou a competência já foi fechada.')
  const rows=[...current.rows]
  if(action==='close'&&!rows.length)throw fault(409,'Não há lançamentos nesta competência.')
  if(action==='save'){
   const row=validate(params.row,month)
   if(params.id===null)rows.push({...row,id:randomUUID(),sourceId:null})
   else{
    if(!documentId(params.id))throw fault(400)
    const i=rows.findIndex(x=>x.id===params.id)
    if(i===-1)throw fault(409,'Lançamento não localizado.')
    rows[i]={...rows[i],...row}
   }
  }
  if(action==='remove'){
   if(!documentId(params.id))throw fault(400)
   const i=rows.findIndex(x=>x.id===params.id)
   if(i===-1)throw fault(409,'Lançamento não localizado.')
   rows.splice(i,1)
  }
  if(action==='import'){
   if(!Array.isArray(params.rows)||params.rows.length<1||params.rows.length>50)throw fault(400)
   const keys=new Set(rows.map(activityKey))
   for(const r of params.rows.map(row=>validate(row,month))){
    const key=activityKey(r)
    if(!keys.has(key)){rows.push({...r,id:randomUUID(),sourceId:null});keys.add(key)}
   }
  }
  if(action==='capture'){
   if(typeof params.sourceId!=='string'||params.sourceId.length>100)throw fault(400)
   if(rows.some(x=>x.sourceId===params.sourceId))throw fault(409,'Minuta já registrada.')
   const row=suggestionsFromWorkspace(await readWorkspace(),month).find(x=>x.sourceId===params.sourceId)
   if(!row)throw fault(409,'Minuta indisponível.')
   rows.push({...row,id:randomUUID()})
  }
  if(rows.length>250)throw fault(413,'Limite de 250 lançamentos por competência.')
  await check()
  const next=await store.save(instance,current,rows,action==='close')
  return view(next)
 }
}
