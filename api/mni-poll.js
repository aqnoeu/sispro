import process from 'node:process'
import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'
import { DOMParser } from '@xmldom/xmldom'
import { OPS, soapAction } from '../src/utils/mniContract222.mjs'
import { syncPendingNotices } from '../server/mni/notices.mjs'
import { isInstitutionId as uuid } from '../server/mni/lanes.mjs'
import { openMniCredential } from '../server/mni/vault-crypto.mjs'
import { boundedMniXml, mniEndpointFor } from '../server/mni/vault-transport.mjs'

const Parser=class extends DOMParser {constructor(){super({onError(){throw Error('XML inválido')}})}}
const keyShape=/^[A-Za-z0-9_-]{43}$/
function authorized(input,key){
 if(typeof input!=='string'||input.length!==50||typeof key!=='string'||!keyShape.test(key))return false
 const a=Buffer.from(input),b=Buffer.from('Bearer '+key)
 return a.length===b.length&&timingSafeEqual(a,b)
}
export function makeMniPollHandler({env=process.env,request=fetch}={}){
 return async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
  const deny=(code,error)=>res.status(code).json({error})
  if(req.method!=='POST'){res.setHeader('Allow','POST');return deny(405,'Método não autorizado.')}
  // No browser invocation, JWT, court URL, institution or credentials accepted from the scheduler.
  if(env.MNI_POLL_ENABLED!=='approved'||req.headers.origin||!authorized(req.headers.authorization,env.MNI_POLL_SCHEDULER_KEY))
   return deny(403,'Rotina indisponível.')
  if(req.body!==undefined&&req.body!==null&&req.body!=='')return deny(400,'Dados inválidos.')
  const url=env.MNI_SUPABASE_URL||env.VITE_SUPABASE_URL, service=env.MNI_SUPABASE_SERVICE_ROLE
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(service||'')||
    !keyShape.test(env.MNI_VAULT_KEY||'')||env.MNI_VAULT_KEY===env.MNI_POLL_SCHEDULER_KEY)
   return deny(503,'Rotina indisponível.')
  const global=AbortSignal.timeout(20000)
  async function rpc(action,job,rows){
   const body={action_arg:action}
   if(job){body.job_arg=job.id;body.lease_arg=job.lease}
   if(rows!==undefined)body.rows_arg=rows
   const response=await request(url+'/rest/v1/rpc/sispro_mni_poll_worker_v1',{method:'POST',headers:{
    Authorization:'Bearer '+service,apikey:service,'Content-Type':'application/json'},
    redirect:'error',cache:'no-store',body:JSON.stringify(body),signal:AbortSignal.any([global,AbortSignal.timeout(4500)])})
   if(!response.ok)throw Error()
   return response.json()
  }
  async function run(job){
   try{
    const scope=await rpc('open',job)
    if(scope===null)return 'skipped'
    const endpoint=mniEndpointFor(env,scope.institution,scope.degree)
    const credential=openMniCredential(scope,scope.sealed,env.MNI_VAULT_KEY)
    await syncPendingNotices({Parser,recipient:scope.recipient,
     credentials:{idConsultante:credential.login,senhaConsultante:credential.password},
     async exchange(packet){
      if(packet.headers.SOAPAction!=='"'+soapAction(OPS[0])+'"')throw Error()
      global.throwIfAborted()
      return boundedMniXml(await request(endpoint,{method:'POST',...packet,redirect:'error',cache:'no-store',
       signal:AbortSignal.any([global,AbortSignal.timeout(8000)])}))
     },
     async persist(rows){
      const result=await rpc('finish',job,rows)
      if(result===null)throw Error('Job no longer authorized')
      return result
     }
    })
    return 'processed'
   }catch{
    // When retry cannot be recorded the lease expires. Never return source data.
    const result=await rpc('retry',job).catch(()=>undefined)
    return result===null?'skipped':'retry'
   }
  }
  try{
   const jobs=[]
   for(let i=0;i<3;i++){
    const job=await rpc('claim')
    if(job===null)break
    if(!uuid(job.id)||!uuid(job.lease))throw Error()
    jobs.push(job)
   }
   const results=await Promise.all(jobs.map(run))
   return res.status(200).json({processed:results.filter(r=>r==='processed').length,retry:results.filter(r=>r==='retry').length,
    skipped:results.filter(r=>r==='skipped').length})
  }catch{return deny(503,'Rotina indisponível.')}
 }
}
export default makeMniPollHandler()
