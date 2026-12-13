import { Buffer } from 'node:buffer'
import process from 'node:process'
import { DOMParser } from '@xmldom/xmldom'
import { OPS, soapAction } from '../src/utils/mniContract222.mjs'
import { syncPendingNotices } from '../server/mni/notices.mjs'
import { synchronizeCase } from '../server/mni/autos.mjs'
import { openCaseDrive,makeCaseStore,driveFileOk } from '../server/mni/case-drive.mjs'

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const MAX_XML=1024*1024
const bearer=/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const SafeParser=class extends DOMParser{constructor(){super({onError(){throw Error('XML inválido.')}})}}
async function boundedXml(res,limit=MAX_XML){
 if(!res.ok||!res.body||Number(res.headers.get('content-length')||0)>limit)throw Error()
 const reader=res.body.getReader(), parts=[];let size=0
 try{for(;;){const {done,value}=await reader.read();if(done)break
  size+=value.length;if(size>limit)throw Error();parts.push(value)
 }}catch(e){await reader.cancel().catch(()=>{});throw e}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts))
}
function loadBinding(env){
 const b=JSON.parse(env.MNI_222_NOTICE_BINDING||'null')
 if(!b||b.court!=='TJES'||!['1','2'].includes(b.degree)||!uuid.test(b.institution)||
    !uuid.test(b.distributor)||!/^[0-9A-Z]{14}$/.test(b.recipient)||
    typeof b.idConsultante!=='string'||!b.idConsultante||typeof b.senhaConsultante!=='string'||!b.senhaConsultante)throw Error()
 const endpoint=new URL(b.endpoint)
 if(endpoint.protocol!=='https:'||!endpoint.hostname.endsWith('.tjes.jus.br')||
    endpoint.username||endpoint.password||endpoint.port||endpoint.hash||endpoint.search)throw Error()
 return {...b,endpoint:endpoint.href}
}
export function makeMniNoticeHandler({env=process.env,request=fetch,driveFactory=openCaseDrive}={}){
 return async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const deny=(code,error)=>res.status(code).json({error})
  const origin=env.MNI_NOTICE_ORIGIN||'https://sispro-eight.vercel.app'
  if(req.method!=='POST'){res.setHeader('Allow','POST');return deny(405,'Método não autorizado.')}
  if(env.MNI_NOTICE_SYNC_ENABLED!=='approved'||req.headers.origin!==origin||
     req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))
   return deny(403,'Sincronização MNI indisponível.')
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return deny(415,'Dados inválidos.')
  const auth=req.headers.authorization
  if(typeof auth!=='string'||auth.length>8192||!bearer.test(auth))return deny(401,'Sessão não autorizada.')
  let args
  try{const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(!raw||raw.length>1024)throw Error()
    args=JSON.parse(raw)
    if(!args||!['standard','pgm'].includes(args.mode))throw Error()
    if(args.action==='pdf'){
      if(Object.keys(args).length!==5||!/^\d{20}$/.test(args.number)||!driveFileOk(args.fileId)||
        !Number.isSafeInteger(args.offset)||args.offset<0||args.offset%262144!==0)throw Error()
    }else if(Object.keys(args).length!==2||!uuid.test(args.institution))throw Error()
  }catch{return deny(400,'Dados inválidos.')}
  try{
   const b=loadBinding(env),url=env.MNI_SUPABASE_URL||env.VITE_SUPABASE_URL
   const key=env.MNI_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY
   const service=env.MNI_SUPABASE_SERVICE_ROLE
   if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||'')||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(service||''))throw Error()
   if(args.action!=='pdf'&&args.institution!==b.institution)return deny(403,'Instituição indisponível.')
   async function supabase(path,{token=auth,apiKey=key,method='POST',body}={}){
    return request(url+path,{method,headers:{Authorization:token,apikey:apiKey,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)})
   }
   async function admin(name,body){
    const r=await supabase('/rest/v1/rpc/'+name,{token:'Bearer '+service,apiKey:service,body})
    if(!r.ok)throw Error()
    return r.json()
   }
   if(args.action==='pdf'){
    const response=await supabase('/rest/v1/rpc/sispro_mni_case_read_v1',{body:{mode_arg:args.mode,number_arg:args.number}})
    if(!response.ok)return deny(403,'Autos restritos.')
    const c=await response.json()
    if(c?.institution!==b.institution||c.number!==args.number||!uuid.test(c.id)||
      !c.sources?.some(s=>Object.values(s.documents||{}).some(d=>d.id===args.fileId)))return deny(403,'Autos restritos.')
    const drive=await driveFactory({admin,request,institution:c.institution,id:c.id,number:c.number,testDrive:c.testDrive})
    return res.status(200).json(await drive.readBlock(args.fileId,args.offset))
   }
   // The access RPC validates the JWT, session, MFA, active role and institutional membership.
   const access=await supabase('/rest/v1/rpc/sispro_communication_v3',{body:{operation:'access',entry:{},mode_arg:args.mode}})
   if(!access.ok||!(await access.json()).triageInstitutions?.some(i=>i.id===b.institution))
    return deny(403,'Sincronização reservada ao distribuidor e ao PGM.')
   const claims=JSON.parse(Buffer.from(auth.split('.')[1],'base64url').toString('utf8'))
   if(!uuid.test(claims.sub)||!uuid.test(claims.session_id)||!['aal1','aal2'].includes(claims.aal)||claims.is_anonymous===true)
    return deny(403,'Sessão não autorizada.')
   const data=await syncPendingNotices({Parser:SafeParser,recipient:b.recipient,
    credentials:{idConsultante:b.idConsultante,senhaConsultante:b.senhaConsultante},
    async exchange(req){
     if(req.headers.SOAPAction!=='"'+soapAction(OPS[0])+'"')throw Error()
     const response=await request(b.endpoint,{method:'POST',...req,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)})
     return boundedXml(response)
    },
    async persist(rows){
     if(!rows.length)return {added:0}
     const response=await supabase('/rest/v1/rpc/sispro_mni_notice_ingest_v1',{
      token:'Bearer '+service,apiKey:service,body:{institution_arg:b.institution,distributor_arg:b.distributor,
       actor_arg:claims.sub,session_arg:claims.session_id,aal_arg:claims.aal, mode_arg:args.mode,court_arg:b.court,degree_arg:b.degree,rows_arg:rows}})
     if(!response.ok)throw Error()
     return response.json()
    }})
   // The notice is already durable. A failed Drive/PJe sync must never undo the queue import.
   // Separate opt-in and per-binding guarantee; no process/document call without both.
   if(env.MNI_AUTOS_SYNC_ENABLED==='approved'&&b.separatedScience===true){
    const worker=(action,entry)=>admin('sispro_mni_autos_worker_v1',{
     institution_arg:b.institution,degree_arg:b.degree,distributor_arg:b.distributor,actor_arg:claims.sub,
     session_arg:claims.session_id,aal_arg:claims.aal,mode_arg:args.mode,action_arg:action,entry_arg:entry
    })
    const stop=Date.now()+24000
    data.autos={processed:0,partial:0,files:0}
    try{
     // Bound work per sync; untouched and failed jobs stay durable for the next sync.
     const exclude=[]
     while(exclude.length<6&&Date.now()+3500<stop){
      const job=await worker('claim',{exclude})
      if(!job)break
      exclude.push(job.number)
      const limited=(url,options={})=>{
       const left=stop-Date.now()
       if(left<1)throw Error()
       return request(url,{...options,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(left)]):AbortSignal.timeout(left)})
      }
      const drive=()=>driveFactory({admin,request:limited,institution:b.institution,id:job.id,number:job.number,testDrive:job.testDrive})
      try{
       const r=await synchronizeCase({
        Parser:SafeParser,allowsSeparatedScience:true,
        caseRef:{institution:b.institution,number:job.number,court:b.court,degree:b.degree},
        credentials:{idConsultante:b.idConsultante,senhaConsultante:b.senhaConsultante},
        async exchange(req){
         if(req.headers.SOAPAction!=='"'+soapAction(OPS[2])+'"')throw Error()
         return boundedXml(await limited(b.endpoint,{method:'POST',...req,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)}),8*1024*1024)
        },
        store:makeCaseStore({job,worker,getDrive:drive})
       })
       data.autos.processed++;data.autos.partial+=r.partial?1:0;data.autos.files+=r.files
      }catch(e){
       await worker('release',{number:job.number,lease:job.lease,restricted:e?.code==='case-restricted'}).catch(()=>{})
       data.autos.partial++
      }
     }
    }catch{data.autos.partial++}
   }
   return res.status(200).json(data)
  }catch{return deny(503,'A sincronização MNI não pôde ser concluída. Nenhum ato judicial foi solicitado.')}
 }
}
export default makeMniNoticeHandler()
