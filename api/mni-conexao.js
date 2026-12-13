import process from 'node:process'
import { Buffer } from 'node:buffer'
import { DOMParser } from '@xmldom/xmldom'
import { isInstitutionId as uuid } from '../server/mni/lanes.mjs'
import { sealMniCredential } from '../server/mni/vault-crypto.mjs'
import { OPS, soapAction } from '../src/utils/mniContract222.mjs'
import { createReadClient222 } from '../src/utils/mniReadClient222.mjs'
import { projectPendingNotices } from '../server/mni/notices.mjs'

const Parser=class extends DOMParser {constructor(){super({onError(){throw Error('XML inválido')}})}}
const bearer=/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const MAX_XML=1024*1024
async function boundedXml(response){
 if(!response.ok||!response.body||Number(response.headers.get('content-length')||0)>MAX_XML)throw Error()
 const reader=response.body.getReader(),chunks=[];let length=0
 try{for(;;){const {done,value}=await reader.read();if(done)break
  length+=value.length;if(length>MAX_XML)throw Error();chunks.push(value)
 }}catch{await reader.cancel().catch(()=>{});throw Error()}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
}
function endpointFor(env,institution,degree){
 const entries=JSON.parse(env.MNI_VAULT_ENDPOINTS||'[]')
 if(!Array.isArray(entries)||entries.length>128)throw Error()
 const matching=entries.filter(e=>e?.institution===institution&&e.court==='TJES'&&e.degree===degree)
 if(matching.length!==1||typeof matching[0].endpoint!=='string')throw Error()
 const u=new URL(matching[0].endpoint)
 if(u.protocol!=='https:'||!u.hostname.endsWith('.tjes.jus.br')||u.username||u.password||u.port||u.hash||u.search)throw Error()
 return u.href
}
function metadata(m){
 if(m?.revision===null&&m.verifiedAt===null)return {connected:false,revision:null,verifiedAt:null}
 if(!uuid(m?.revision)||typeof m.verifiedAt!=='string'||!Number.isFinite(Date.parse(m.verifiedAt)))throw Error()
 return {connected:true,revision:m.revision,verifiedAt:m.verifiedAt}
}
export function makeMniConnectionHandler({env=process.env,request=fetch}={}){
 return async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
  const error=(code,message)=>res.status(code).json({error:message})
  if(req.method!=='POST'){res.setHeader('Allow','POST');return error(405,'Método não autorizado.')}
  if(env.MNI_VAULT_ENABLED!=='approved'||req.headers.origin!==(env.MNI_NOTICE_ORIGIN||'https://sispro-eight.vercel.app')||
   req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))return error(403,'Conexão MNI indisponível.')
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return error(415,'Dados inválidos.')
  const auth=req.headers.authorization
  if(typeof auth!=='string'||auth.length>8192||!bearer.test(auth))return error(401,'Sessão não autorizada.')
  let a
  try{
   const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body)
   if(!raw||Buffer.byteLength(raw)>4096)throw Error()
   a=JSON.parse(raw)
   if(!['status','connect','revoke'].includes(a?.action)||!['1','2'].includes(a.degree)||a.court!=='TJES'||a.mode!=='standard')throw Error()
   const expected=['action','degree','court','mode',...(a.action==='status'?[]:['revision']),...(a.action==='connect'?['login','password']:[])]
   if(Object.keys(a).length!==expected.length||expected.some(k=>!Object.hasOwn(a,k)))throw Error()
   if(a.action!=='status'&&!(a.revision===null&&a.action==='connect')&&!uuid(a.revision))throw Error()
   if(a.action==='connect'&&(typeof a.login!=='string'||!a.login.trim()||a.login.length>256||
      typeof a.password!=='string'||!a.password||a.password.length>512))throw Error()
  }catch{return error(400,'Dados inválidos.')}
  try{
   const url=env.MNI_SUPABASE_URL||env.VITE_SUPABASE_URL
   const key=env.MNI_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_PUBLISHABLE_KEY
   const service=env.MNI_SUPABASE_SERVICE_ROLE
   if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||'')||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(service||''))throw Error()
   const rpc=(name,body,admin=false)=>request(url+'/rest/v1/rpc/'+name,{method:'POST',
    headers:{Authorization:admin?'Bearer '+service:auth,apikey:admin?service:key,'Content-Type':'application/json'},
    body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)})
   const response=await rpc('sispro_mni_vault_status_v1',{mode_arg:a.mode,degree_arg:a.degree})
   if(!response.ok)return error(response.status===401||response.status===403?403:503,'Não foi possível acessar o cofre MNI.')
   const current=await response.json(),currentMeta=metadata(current)
   const s=current.scope
   const actor=JSON.parse(Buffer.from(auth.split('.')[1],'base64url').toString('utf8'))
   if(!uuid(s?.owner)||!uuid(s.institution)||(s.cabinet!==null&&!uuid(s.cabinet))||!uuid(s.member)||!uuid(s.role)||
      actor.sub!==s.owner||!uuid(actor.session_id)||!['aal1','aal2'].includes(actor.aal)||actor.is_anonymous===true)
    return error(403,'Sessão ou contexto não autorizado.')
   if(a.action==='status')return res.status(200).json(currentMeta)
   if(a.revision!==currentMeta.revision)return error(409,'A conexão mudou. Recarregue o perfil.')
   const write=(action,sealed=null)=>rpc('sispro_mni_vault_write_v1',{
    mode_arg:a.mode,degree_arg:a.degree,action_arg:action,actor_arg:actor.sub,session_arg:actor.session_id,
    aal_arg:actor.aal,scope_arg:s,revision_arg:a.revision,sealed_arg:sealed
   },true)
   if(a.action==='connect'){
    const endpoint=endpointFor(env,s.institution,a.degree)
    const sealed=sealMniCredential({...s,court:a.court,degree:a.degree,operation:OPS[0]},a,env.MNI_VAULT_KEY)
    const lease=await write('reserve')
    if(!lease.ok)return error(403,'Sessão ou contexto não autorizado.')
    if((await lease.json())?.reserved!==true)return error(429,'Aguarde alguns segundos para tentar novamente.')
    try{
     const soap=await createReadClient222({Parser,async exchange(packet){
      if(packet.headers.SOAPAction!=='"'+soapAction(OPS[0])+'"')throw Error()
      return boundedXml(await request(endpoint,{method:'POST',...packet,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)}))
     }}).listarAvisos({idConsultante:a.login.trim(),senhaConsultante:a.password})
     // Validate the list shape and discard it. Never persist or return notices from this check.
     projectPendingNotices(soap,'00000000000000')
    }catch(e){
     return error(e?.code==='refused'?422:502,e?.code==='refused'?'O PJe recusou a conexão com esta credencial.':'O PJe não confirmou a conexão.')
    }
    const saved=await write('save',sealed)
    if(!saved.ok)return error(saved.status===409?409:saved.status===403?403:503,'A credencial não foi registrada. Recarregue o perfil.')
    return res.status(200).json(metadata(await saved.json()))
   }
   const revoked=await write('revoke')
   if(!revoked.ok)return error(revoked.status===409?409:revoked.status===403?403:503,'A credencial não foi revogada. Recarregue o perfil.')
   return res.status(200).json(metadata(await revoked.json()))
  }catch{return error(503,'Conexão MNI indisponível.')}
 }
}
export default makeMniConnectionHandler()
