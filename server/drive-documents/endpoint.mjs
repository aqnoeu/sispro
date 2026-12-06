import {createHash} from 'node:crypto'
import {boundedBytes,createFiles,openUpload,sealUpload} from '../../supabase/functions/sispro-drive-test/files.mjs'
import {createBrokerClient} from '../productivity/drive-token-broker.mjs'

const origin='https://sispro-eight.vercel.app'
const scopes='https://www.googleapis.com/auth/drive.file'
const actions=new Map([
 ['files-list',[]],['files-search',['term']],['files-upload',['name','data','versionOf']],
 ['files-read',['fileId']],['files-read-block',['fileId','offset']],
 ['files-upload-start',['name','total','sha','versionOf']],
 ['files-upload-chunk',['handle','offset','data']],['files-upload-status',['handle']]
])
const writes=new Set(['files-upload','files-upload-start','files-upload-chunk','files-upload-status'])
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v)
const valid=(s,n)=>typeof s==='string'&&s.length>0&&s.length<=n
const digest=s=>createHash('sha256').update(s).digest('hex')
const failure=(status,message)=>Object.assign(new Error(message),{status})
const unavailable=()=>failure(503,'O Drive institucional está indisponível.')
const forbidden=()=>failure(403,'Processo inexistente ou sem acesso aos autos.')
const effective=(levels,write)=>['processos','autos'].every(k=>Number.isInteger(levels?.[k])&&levels[k]>=(write?2:1)&&levels[k]<=3)
export function createDocumentsEndpoint({env,fetcher=globalThis.fetch,Provider=createFiles}){
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type',
  'Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'}
 const respond=(data,status=200)=>Response.json(data,{status,headers:cors})
 return async function serve(req){
  try{
   if(req.headers.get('origin')!==origin)throw forbidden()
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
   if(req.method!=='POST')return respond({error:'Método não autorizado.'},405)
   if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return respond({error:'Dados inválidos.'},415)
   const bearer=req.headers.get('authorization')||''
   if(bearer.length>8192||!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(bearer))return respond({error:'Sessão não autorizada.'},401)
   const cap=7*1024*1024,length=Number(req.headers.get('content-length')||0)
   if(!Number.isSafeInteger(length)||length<0||length>cap)return respond({error:'PDF acima do limite.'},413)
   let raw,cmd
   try{raw=await boundedBytes(req.body,cap)}catch{return respond({error:'PDF acima do limite.'},413)}
   try{cmd=JSON.parse(new TextDecoder().decode(raw))}catch{return respond({error:'Dados inválidos.'},400)}
   const fields=actions.get(cmd?.action)
   if(!fields||Array.isArray(cmd)||!valid(cmd.processId,256)||
      Object.keys(cmd).some(k=>k!=='action'&&k!=='processId'&&!fields.includes(k)))return respond({error:'Dados inválidos.'},400)
   const max=cmd.action==='files-upload'?cap:cmd.action==='files-upload-chunk'?3*1024*1024:16000
   if(raw.length>max)return respond({error:'PDF acima do limite.'},413)
   const url=env.SUPABASE_URL,pub=env.SUPABASE_ANON_KEY,service=env.SUPABASE_SERVICE_ROLE_KEY
   if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!pub||!service)throw unavailable()
   async function rpc(name,body,admin=false,size=20000){
    const r=await fetcher(url+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
     headers:{apikey:admin?service:pub,Authorization:admin?'Bearer '+service:bearer,'Content-Type':'application/json'},body:JSON.stringify(body)})
    if(!r.ok)throw (!admin&&[401,403].includes(r.status)?forbidden():unavailable())
    return JSON.parse(new TextDecoder().decode(await boundedBytes(r.body,size)))
   }
   const write=writes.has(cmd.action), ctrl={target_mode:'standard'}
   const [ctx,productivity]=await Promise.all([rpc('sispro_institutional_context',ctrl),rpc('sispro_productivity_context',{})])
   if(!id(ctx?.institutionId)||!id(ctx.cabinetId)||!id(productivity?.uid)||ctx.institutionId!==productivity.institutionId||
      ctx.cabinetId!==productivity.cabinetId||typeof productivity.testInstitution!=='boolean'||!effective(ctx.levels,write))throw forbidden()
   const workspace=await rpc('sispro_read_workspace',{},false,6*1024*1024)
   const processes=workspace?.data?.processos
   if(!effective(workspace?.levels,write)||!processes||!Object.hasOwn(processes,cmd.processId)||!valid(processes[cmd.processId]?.numero,256))throw forbidden()
   const brokerConfig=await rpc('sispro_drive_broker_config',{},true)
   if(brokerConfig?.enabled!==true)throw unavailable()
   const target={target_institution:ctx.institutionId}
   const conn=await rpc(productivity.testInstitution?'sispro_productivity_legacy_drive':'sispro_institution_drive_read',target,true)
   const value=conn?.value
   if(!Number.isSafeInteger(conn?.revision)||!value)throw unavailable()
   let token
   if(productivity.testInstitution){
    if(!id(conn.ownerId)||!/^[-_a-zA-Z0-9]+\.apps\.googleusercontent\.com$/.test(value.client_id||'')||
       !valid(value.client_secret,512)||!valid(value.refresh_token,4096))throw unavailable()
    const response=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',cache:'no-store',
     signal:AbortSignal.timeout(9000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
      client_id:value.client_id,client_secret:value.client_secret,refresh_token:value.refresh_token,grant_type:'refresh_token'})})
    if(!response.ok)throw unavailable()
    const result=JSON.parse(new TextDecoder().decode(await boundedBytes(response.body,16000)))
    if(result.token_type?.toLowerCase()!=='bearer'||(result.scope&&!String(result.scope).split(/\s+/).includes(scopes)))throw unavailable()
    token=result.access_token
   }else{
    if(value.ready!==true||!valid(value.refreshToken,4096))throw unavailable()
    token=(await createBrokerClient({fetcher,read:async()=>brokerConfig}).exchange({grant_type:'refresh_token',refresh_token:value.refreshToken})).access_token
   }
   if(!valid(token,4096))throw unavailable()
   const partition=digest(JSON.stringify(['sispro-autos-v1',ctx.institutionId,ctx.cabinetId,cmd.processId]))
   // Include login and connection scope in the encrypted resumable handle; never put Google credentials in it.
   const binding=digest(JSON.stringify([productivity.uid,productivity.scopeVersion,partition,conn.ownerId??null,conn.revision]))
   const provider=Provider({token,userId:binding,processId:cmd.processId,numero:processes[cmd.processId].numero,partition,fetcher})
   switch(cmd.action){
    case 'files-list':return respond(await provider.list())
    case 'files-search':return respond(await provider.list(typeof cmd.term==='string'?cmd.term:''))
    case 'files-upload':return respond(await provider.upload(cmd))
    case 'files-read':return respond(await provider.read(cmd.fileId))
    case 'files-read-block':return respond(await provider.readBlock(cmd.fileId,cmd.offset))
    case 'files-upload-start':{
     const result=await provider.begin(cmd)
     return respond('file' in result?result:{handle:await sealUpload(service,result.session),next:0})
    }
    case 'files-upload-chunk':case 'files-upload-status':{
     let state;try{state=await openUpload(service,cmd.handle,binding,cmd.processId)}catch{return respond({error:'Sessão de envio inválida ou expirada.'},409)}
     return respond(await provider.transfer(state,{offset:cmd.offset,data:cmd.data,statusOnly:cmd.action==='files-upload-status'}))
    }
   }
  }catch(e){return e?.status===403?respond({error:e.message},403):respond({error:'O Drive institucional está indisponível.'},503)}
 }
}
