// Local only, created after the server authorizes an isolated test profile.
import {activityKey,summarize,validateActivity} from './productivity.mjs'
const error=(status,message)=>Object.assign(new Error(message),{status})
const invalid=()=>error(400,'Dados da competência inválidos.')
const conflict=()=>error(409,'A revisão mudou ou a competência já foi fechada.')
const fields=['data','categoria','processo','parte','atividade']
export function createTestProductivity({canAccessCabinet=true,institutionReports=true,level=3}={}){
 const scopeVersion='pgm-test:'+crypto.randomUUID()
 const capability=Object.freeze({available:true,canAccessCabinet,institutionReports,scopeVersion})
 const months=new Map()
 const empty={revision:'0',rows:[],closed:false}
 const view=state=>({...structuredClone(state),canWrite:level>=2,canDelete:level>=3})
 function sanitize(row,month){
  if(!row||fields.some(k=>typeof row[k]!=='string'))throw invalid()
  const clean=validateActivity(Object.fromEntries(fields.map(k=>[k,row[k]])))
  if(!clean.data.startsWith(month+'-'))throw invalid()
  return clean
 }
 async function execute({action,month,expected,id,row,rows:imported,sourceId}={}){
  if(action==='capability')return capability
  if(action==='institution'?!institutionReports:!canAccessCabinet)throw error(403,'Acesso à produtividade não autorizado.')
  if((['save','import','capture','close','suggest'].includes(action)&&level<2)||(action==='remove'&&level<3))throw error(403,'Alteração não autorizada.')
  if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw invalid()
  const current=months.get(month)??empty
  if(action==='list')return view(current)
  if(action==='institution'){
   const {judicial,extrajudicial,total}=summarize(current.rows,month)
   return {judicial,extrajudicial,total}
  }
  const fixture={sourceId:'minuta-ficticia-'+month,data:month+'-01',categoria:'Judicial',processo:'Processo fictício',parte:'Parte fictícia',atividade:'Minuta fictícia concluída'}
  if(action==='suggest')return current.rows.some(r=>r.sourceId===fixture.sourceId)?[]:[fixture]
  if(!['save','remove','close','import','capture'].includes(action))throw invalid()
  if(expected!==current.revision||current.closed)throw conflict()
  const rows=[...current.rows]
  if(action==='save'){
   const clean=sanitize(row,month)
   if(id===null)rows.push({...clean,id:crypto.randomUUID(),sourceId:null})
   else{const i=rows.findIndex(x=>x.id===id);if(i<0)throw conflict();rows[i]={...rows[i],...clean}}
  }
  if(action==='remove'){const i=rows.findIndex(x=>x.id===id);if(i<0)throw conflict();rows.splice(i,1)}
  if(action==='import'){
   if(!Array.isArray(imported)||imported.length<1||imported.length>50)throw invalid()
   const keys=new Set(rows.map(activityKey))
   for(const raw of imported){
    const item=sanitize(raw,month), key=activityKey(item)
    if(!keys.has(key)){keys.add(key);rows.push({...item,id:crypto.randomUUID(),sourceId:null})}
   }
  }
  if(action==='capture'){
   if(sourceId!==fixture.sourceId||rows.some(r=>r.sourceId===sourceId))throw conflict()
   rows.push({...fixture,id:crypto.randomUUID()})
  }
  if(action==='close'&&!rows.length)throw conflict()
  if(rows.length>250)throw error(413,'Limite de 250 lançamentos por competência.')
  const next={rows,revision:crypto.randomUUID(),closed:action==='close'}
  months.set(month,next)
  return view(next)
 }
 return Object.freeze({capability,execute})
}
