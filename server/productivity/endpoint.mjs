import {createDriveBookStore,fault,readDriveConfiguration,uuid} from './drive-store.mjs'
import {createInstitutionProductivity} from './service.mjs'
const allowedStatuses=new Set([400,401,403,405,409,413,415,429,503])
const MAX_INPUT=180000
const same=(res,status,value)=>res.status(status).json(value)
const officerToken=value=>typeof value==='string'&&/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)&&value.length<8192?value.slice(7):null
function supabaseSettings(env){
 const url=env.PRODUCTIVITY_SUPABASE_URL||env.VITE_SUPABASE_URL,key=env.PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||''))throw fault(503)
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
 typeof c.scopeVersion==='string'&&c.scopeVersion.length>2&&c.scopeVersion.length<=260
}
export function createEndpoint({env=process.env,fetcher=globalThis.fetch}={}){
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
   const command=reqBody(req)
   const {url,key}=supabaseSettings(env)
   const rpc=async(name,max)=>{
    const r=await fetcher(url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',cache:'no-store',
     signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+token,apikey:key,'Content-Type':'application/json'},body:'{}'})
    if(!r.ok)throw fault(r.status===401||r.status===403?r.status:r.status===429?429:503)
    return boundedJson(r,max)
   }
   const resolve=async()=>{const ctx=await rpc('sispro_productivity_context',12000);if(!contextOk(ctx))throw fault(403);return ctx}
   const context=await resolve()
   const config=readDriveConfiguration(env.PRODUCTIVITY_DRIVE_CONFIGURATION,context.institutionId)
   if(!config)throw fault(403)
   const execute=createInstitutionProductivity({context,config,store:createDriveBookStore({config,institutionId:context.institutionId,fetcher}),revalidate:resolve,
    readWorkspace:()=>rpc('sispro_read_workspace',5*1024*1024)})
   return same(res,200,await execute(command))
  }catch(error){
   const status=allowedStatuses.has(error?.status)?error.status:503
   return same(res,status,{error:error?.status===status?error.message:'Não foi possível concluir a operação.'})
  }
 }
}
