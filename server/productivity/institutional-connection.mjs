// Same web OAuth callback as the existing Drive; never uses the PGM-test connection.
import {createHash,randomBytes} from 'node:crypto'
import {fault,googleId} from './drive-store.mjs'
const google='https://www.googleapis.com', tokenUrl='https://oauth2.googleapis.com/token'
const driveScope='https://www.googleapis.com/auth/drive.file'
const fMime='application/vnd.google-apps.folder'
const random=()=>randomBytes(32).toString('hex')
const accountDigest=x=>createHash('sha256').update(x).digest('hex')
const okString=(x,n)=>typeof x==='string'&&x.length>0&&x.length<=n
const json=async r=>{if(!r.ok)throw fault(503,'O Google Drive não confirmou a conexão.');return r.json()}
const exact=(o,keys)=>Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
export function createInstitutionDriveConnection({env,origin,fetcher,read,write,context,revalidate,broker}){
 const appId=env.SISPRO_DRIVE_OAUTH_CLIENT_ID,appSecret=env.SISPRO_DRIVE_OAUTH_CLIENT_SECRET
 const configured=/^[\w-]+\.apps\.googleusercontent\.com$/.test(appId||'')&&okString(appSecret,512)
 const redirect=origin+'/drive-callback.html'
 const checkContext=async()=>{
  const c=await revalidate()
  if(c.uid!==context.uid||c.institutionId!==context.institutionId||c.scopeVersion!==context.scopeVersion||c.driveAdmin!==context.driveAdmin)throw fault(403)
 }
 async function exchange(params){
  if(broker)return broker.exchange(params)
  if(!configured)throw fault(503,'O Sispro não tem cliente OAuth institucional autorizado no servidor.')
  const r=await fetcher(tokenUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
   headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
    client_id:appId,client_secret:appSecret,...params
   })})
  const p=await json(r)
  if(!okString(p?.access_token,4096)||p.token_type?.toLowerCase()!=='bearer'||
     (p.scope&&!String(p.scope).split(' ').includes(driveScope)))throw fault(503,'O Google não concedeu o escopo institucional do Drive.')
  return p
 }
 async function request(path,access,params={},options={}){
  const u=new URL(path,google);u.search=new URLSearchParams(params)
  return fetcher(u,{...options,redirect:'error',signal:AbortSignal.timeout(9000),headers:{Authorization:'Bearer '+access,...options.headers}})
 }
 const status=(v,available=Boolean(broker)||configured)=>({configured:available,connected:v.ready===true&&okString(v.refreshToken,4096),recoverable:v.ready!==true&&okString(v.refreshToken,4096),
  account:v.ready===true?(v.accountDisplayName||'Conta Google institucional'):'',busy:false})
 const getCredentials=async()=>{
  const {value:v={}}=await read(context.institutionId)??{}
  if(!status(v).connected||!googleId(v.folderId)||!googleId(v.registryGenesisId)||!/^[0-9a-f]{64}$/.test(v.integrityKey||''))return null
  return v
 }
 async function verifyFolder(value,access,canCreate){
  const q={fields:'id,trashed,mimeType,appProperties',supportsAllDrives:'true'}
  const check=async()=>request('/drive/v3/files/'+value.folderId,access,q)
  let response=await check()
  if(response.status===404&&canCreate){
   const r=await request('/drive/v3/files',access,{supportsAllDrives:'true',fields:'id'},{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:value.folderId,name:'Produtividade - Sistema Procuradorias',mimeType:fMime,appProperties:{sisproInstitution:value.accountTag}})})
   if(!r.ok&&r.status!==409)throw fault(503,'Não foi possível preparar a pasta privada no Drive institucional.')
   response=await check()
  }
  const folder=await json(response)
  if(folder.id!==value.folderId||folder.trashed||folder.mimeType!==fMime||folder.appProperties?.sisproInstitution!==value.accountTag)
   throw fault(503,'A pasta institucional não foi confirmada; nenhum lançamento foi gravado.')
 }
 async function finish(value,rev,access){
  await checkContext()
  await verifyFolder(value,access,value.ready!==true&&!value.established)
  await checkContext()
  const ready={...value,ready:true,established:true}
  await write(context.institutionId,rev,ready)
  return status(ready)
 }
 async function command(body){
  if(!context.driveAdmin)throw fault(403,'Somente o Procurador-Geral pode gerenciar essa conexão.')
  const {action}=body
  if(!['drive-status','drive-start','drive-complete','drive-check','drive-disconnect'].includes(action)||
     !exact(body,action==='drive-complete'?['action','code','state']:['action']))throw fault(400)
  const current=await read(context.institutionId), rev=current?.revision??null, v=current?.value??{}
  if(action==='drive-status')return status(v,broker?Boolean(await broker.clientId().catch(()=>null)):configured)
  if(action==='drive-start'){
   const clientId=broker?await broker.clientId():configured?appId:null
   if(!clientId)throw fault(503,'O Sispro não tem cliente OAuth institucional autorizado no servidor.')
   if(v.refreshToken)throw fault(409,'Esta instituição já tem uma autorização. Use Verificar conexão.')
   const state=random(),verifier=random(),challenge=createHash('sha256').update(verifier).digest('base64url')
   await checkContext()
   await write(context.institutionId,rev,{...v,pending:{state,verifier,uid:context.uid,expires:Date.now()+600000}})
   const url=new URL('https://accounts.google.com/o/oauth2/v2/auth')
   url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirect,response_type:'code',scope:driveScope,state,
    code_challenge:challenge,code_challenge_method:'S256',access_type:'offline',prompt:'consent select_account'})
   return {url:url.href,state}
  }
  if(action==='drive-complete'){
   const {pending,...clean}=v
   if(!okString(body.code,4096)||!okString(body.state,128)||body.state!==pending?.state||pending.uid!==context.uid||pending.expires<=Date.now())
    throw fault(400,'Autorização inválida ou expirada.')
   await checkContext()
   const used=await write(context.institutionId,rev,clean)
   const t=await exchange({grant_type:'authorization_code',code:body.code,code_verifier:pending.verifier,redirect_uri:redirect})
   if(!okString(t.refresh_token,4096)||!String(t.scope||'').split(' ').includes(driveScope))throw fault(503,'O Google não concedeu acesso durável à conta institucional.')
   const about=await json(await request('/drive/v3/about',t.access_token,{fields:'user(permissionId,emailAddress,displayName)'}))
   if(!okString(about.user?.permissionId,256))throw fault(503,'Não foi possível confirmar a identidade Google.')
   const accountTag=accountDigest(context.institutionId+':'+about.user.permissionId)
   if(clean.accountTag&&clean.accountTag!==accountTag)throw fault(409,'Reconecte a mesma conta Google institucional para preservar os livros existentes.')
   let folderId=clean.folderId,registryGenesisId=clean.registryGenesisId
   if(!folderId||!registryGenesisId){
    const reserved=await json(await request('/drive/v3/files/generateIds',t.access_token,{count:'2',space:'drive',type:'files'}))
    if(reserved.ids?.length!==2||reserved.ids.some(id=>!googleId(id))||reserved.ids[0]===reserved.ids[1])throw fault(503)
    ;[folderId,registryGenesisId]=reserved.ids
   }
   const next={...clean,folderId,registryGenesisId,accountTag,accountDisplayName:okString(about.user.emailAddress,254)?about.user.emailAddress:'Conta Google institucional',
    integrityKey:clean.integrityKey??random(),refreshToken:t.refresh_token,ready:false}
   await checkContext()
   const nextRev=await write(context.institutionId,used,next)
   return finish(next,nextRev,t.access_token)
  }
  if(action==='drive-check'){
   if(!okString(v.refreshToken,4096))throw fault(409,'Nenhuma conta institucional vinculada.')
   const t=await exchange({grant_type:'refresh_token',refresh_token:v.refreshToken})
   if(v.ready===true){await verifyFolder(v,t.access_token,false);await checkContext();return status(v)}
   return finish(v,rev,t.access_token)
  }
  if(action==='drive-disconnect'){
   await checkContext()
   const {refreshToken,pending,...retained}=v
   if(current)await write(context.institutionId,rev,{...retained,ready:false})
   return status({})
  }
 }
 return {command,getCredentials,accessToken:async v=>(await exchange({grant_type:'refresh_token',refresh_token:v.refreshToken})).access_token}
}
