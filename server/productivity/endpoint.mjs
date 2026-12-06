import {Buffer} from 'node:buffer'
import {fault,uuid} from './drive-store.mjs'
import {createInstitutionDriveConnection} from './institutional-connection.mjs'
import {createInstitutionRegistry} from './institutional-registry.mjs'
import {createInstitutionProductivity} from './service.mjs'
import {createBrokerClient} from './drive-token-broker.mjs'
const allowedStatuses=new Set([400,401,403,405,409,413,415,429,503])
const MAX_INPUT=180000
const same=(res,status,value)=>res.status(status).json(value)
const officerToken=value=>typeof value==='string'&&/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)&&value.length<8192?value.slice(7):null
function supabaseSettings(env){
 const url=env.PRODUCTIVITY_SUPABASE_URL||env.VITE_SUPABASE_URL,key=env.PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!(/^(?:sb_publishable_[A-Za-z0-9_-]+|[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(key||'')))throw fault(503)
 return {url,key}
}
async function boundedJson(response,max){
 const reader=response.body?.getReader();if(!reader)throw fault(503)
 let bytes=0;const chunks=[]
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>max){await reader.cancel();throw fault(503)}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock()}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw fault(503)}
}
function reqBody(req){
 const len=Number(req.headers['content-length']||0)
 if(!Number.isFinite(len)||len>MAX_INPUT)throw fault(413)
 let value=req.body
 const raw=typeof value==='string'?value:Buffer.isBuffer(value)?value.toString('utf8'):null
 if(raw!==null){
  if(Buffer.byteLength(raw)>MAX_INPUT)throw fault(413)
  try{value=JSON.parse(raw)}catch{throw fault(400)}
 }
 if(!value||Array.isArray(value)||typeof value!=='object')throw fault(400)
 if(Buffer.byteLength(JSON.stringify(value))>MAX_INPUT)throw fault(413)
 return value
}
function contextOk(c){
 return uuid(c?.uid)&&uuid(c.institutionId)&&(c.cabinetId===null||uuid(c.cabinetId))&&
 Number.isInteger(c.level)&&c.level>=1&&c.level<=3&&typeof c.institutionReports==='boolean'&&
 typeof c.driveAdmin==='boolean'&&typeof c.testInstitution==='boolean'&&Array.isArray(c.activeCabinets)&&c.activeCabinets.length<=100&&c.activeCabinets.every(uuid)&&
 typeof c.scopeVersion==='string'&&c.scopeVersion.length>2&&c.scopeVersion.length<=260
}
export function createEndpoint({env=process.env,fetcher=globalThis.fetch,useBroker=false}={}){
 return async function endpoint(req,res){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  try{
   if(req.method!=='POST'){res.setHeader('Allow','POST');throw fault(405)}
   if(env.PRODUCTIVITY_DRIVE_ENABLED!=='approved')throw fault(403)
   const origin=env.PRODUCTIVITY_ORIGIN||'https://sispro-eight.vercel.app'
   if(new URL(origin).origin!==origin||!origin.startsWith('https://')||req.headers.origin!==origin||
      req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))throw fault(403)
   if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))throw fault(415)
   const token=officerToken(req.headers.authorization);if(!token)throw fault(401)
   const {mode='standard',...command}=reqBody(req)
   if(mode!=='standard'&&mode!=='pgm')throw fault(400)
   const {url,key}=supabaseSettings(env)
   const rpc=async(name,max,body={})=>{
    const r=await fetcher(url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',cache:'no-store',
     signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+token,apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!r.ok)throw fault(r.status===401||r.status===403?r.status:r.status===429?429:503)
    return boundedJson(r,max)
   }
   const resolve=async()=>{const ctx=await (mode==='pgm'?rpc('sispro_productivity_context_for_mode',12000,{target_mode:mode}):rpc('sispro_productivity_context',12000));if(!contextOk(ctx)||(mode==='pgm'&&!ctx.testInstitution))throw fault(403);return ctx}
   const context=await resolve()
   if(command.action==='capability'){
    if(Object.keys(command).length!==1)throw fault(400)
    return same(res,200,{available:true,canAccessCabinet:context.cabinetId!==null,
     institutionReports:context.institutionReports,testInstitution:context.testInstitution,level:context.level,scopeVersion:context.scopeVersion})
   }
   if(command.action==='institution'&&!context.institutionReports)throw fault(403)
   if(command.action==='suggest'&&context.level<2)throw fault(403)
   if(typeof command.action==='string'&&!command.action.startsWith('drive-')&&command.action!=='institution'&&context.cabinetId===null)throw fault(403)
   const serviceKey=env.SUPABASE_SERVICE_ROLE_KEY
   if(typeof serviceKey!=='string'||!serviceKey)throw fault(503)
   async function vault(name,body){
    const r=await fetcher(url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
     headers:{Authorization:'Bearer '+serviceKey,apikey:serviceKey,'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!r.ok)throw fault(r.status===409?409:503)
    return await boundedJson(r,20000)
   }
   const read=id=>vault('sispro_institution_drive_read',{target_institution:id})
   const write=(id,rev,value)=>vault('sispro_institution_drive_write',{target_institution:id,expected_revision:rev,new_value:value})
   let broker
   const legacy=context.testInstitution?()=>vault('sispro_productivity_legacy_drive',{target_institution:context.institutionId}):undefined
   if(useBroker){
    const config=await vault('sispro_drive_broker_config',{})
    if(config?.enabled!==true)throw fault(403)
    if(!legacy)broker=createBrokerClient({fetcher,read:async()=>config})
   }
   const connection=createInstitutionDriveConnection({env,origin,fetcher,read,write,context,revalidate:resolve,broker,legacy})
   if(typeof command.action==='string'&&command.action.startsWith('drive-'))return same(res,200,await connection.command(command))
   if(!['list','suggest','institution','save','import','close','remove','capture'].includes(command.action)||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(command.month||''))throw fault(400)
   if(command.scopeVersion!==context.scopeVersion)throw fault(409,'Sua lotação ou permissão mudou. Reabra a planilha.')
   if(!['list','suggest','institution'].includes(command.action)&&(context.level<2||
      ['close','remove'].includes(command.action)&&context.level<3))throw fault(403)
   const credentials=await connection.getCredentials()
   if(!credentials)throw fault(403,'A procuradoria ainda não vinculou o próprio Drive.')
   const active=[...new Set([...(context.cabinetId?[context.cabinetId]:[]),...(context.institutionReports?context.activeCabinets:[])])]
   const config={ledgers:Object.fromEntries(active.map(id=>[id,typeof command.month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(command.month)?{[command.month]:{}}:{}]))}
   const beforeWrite=async()=>{
    const [latest,fresh]=await Promise.all([resolve(),read(context.institutionId)])
    if(latest.scopeVersion!==context.scopeVersion||latest.cabinetId!==context.cabinetId||latest.uid!==context.uid||
       !await connection.unchanged(credentials,fresh?.value))throw fault(409,'A autorização mudou. Reabra a planilha.')
   }
   const store=createInstitutionRegistry({connection:credentials,institutionId:context.institutionId,fetcher,
    accessToken:()=>connection.accessToken(credentials),beforeWrite})
   const execute=createInstitutionProductivity({context,config,store,revalidate:resolve,
    readWorkspace:async()=>{
     if(mode!=='pgm')return rpc('sispro_read_workspace',5*1024*1024)
     const r=await fetcher(url+'/rest/v1/sispro_test_pgm_workspaces?select=data,active&user_id=eq.'+context.uid,
      {method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+token,apikey:key}})
     if(!r.ok)throw fault(403)
     const rows=await boundedJson(r,5*1024*1024)
     if(!Array.isArray(rows)||rows.length!==1||rows[0].active!==true)throw fault(403)
     return {data:rows[0].data}
    }})
   return same(res,200,await execute(command))
  }catch(error){
   const status=allowedStatuses.has(error?.status)?error.status:503
   return same(res,status,{error:error?.status===status?error.message:'Não foi possível concluir a operação.'})
  }
 }
}
