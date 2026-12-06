import { timingSafeEqual, createHash } from 'node:crypto'
import { Buffer } from 'node:buffer'
const brokerUrl='https://sispro-eight.vercel.app/api/drive-token-broker'
const redirectUrl='https://sispro-eight.vercel.app/drive-callback.html'
const tokenUrl='https://oauth2.googleapis.com/token'
const driveScope='https://www.googleapis.com/auth/drive.file'
const keyOk=k=>typeof k==='string'&&/^[0-9a-f]{64}$/.test(k)
const clientOk=id=>typeof id==='string'&&/^[\w-]{1,230}\.apps\.googleusercontent\.com$/.test(id)
const field=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&/^[\x21-\x7e]+$/.test(v)
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const digest=v=>createHash('sha256').update(v).digest()
const err=()=>Object.assign(new Error('O Drive institucional não está disponível.'),{status:503})
async function readJson(r,max){
 const reader=r.body?.getReader()
 if(!reader)throw err()
 const chunks=[];let n=0
 try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw err()}chunks.push(Buffer.from(value))}}
 finally{reader.releaseLock()}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
function tokenResult(p){
 if(!field(p?.access_token,4096)||p.token_type?.toLowerCase()!=='bearer')throw err()
 const value={access_token:p.access_token,token_type:'Bearer'}
 if(p.scope!==undefined){
  if(typeof p.scope!=='string'||p.scope.length>2048||!p.scope.split(/\s+/).includes(driveScope))throw err()
  value.scope=p.scope
 }
 if(p.refresh_token!==undefined){if(!field(p.refresh_token,4096))throw err();value.refresh_token=p.refresh_token}
 return value
}
export function createBrokerHandler({env=process.env,fetcher=globalThis.fetch}={}){
 return async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  const deny=n=>res.status(n).json({error:'O Drive institucional não está disponível.'})
  try{
   if(req.method!=='POST'){res.setHeader('Allow','POST');return deny(405)}
   const key=env.SISPRO_DRIVE_BROKER_SECRET,auth=req.headers.authorization
   const bearer=typeof auth==='string'&&auth.length===71&&auth.startsWith('Bearer ')?auth.slice(7):''
   if(env.PRODUCTIVITY_DRIVE_ENABLED!=='approved'||!keyOk(key)||!keyOk(bearer)||!timingSafeEqual(digest(key),digest(bearer)))return deny(403)
   if(!/^application\/json(?:;|$)/i.test(String(req.headers['content-type']||'')))return deny(415)
   const len=Number(req.headers['content-length']||0)
   if(!Number.isSafeInteger(len)||len<0||len>10000)return deny(413)
   const raw=Buffer.isBuffer(req.body)?req.body.toString('utf8'):typeof req.body==='string'?req.body:JSON.stringify(req.body)
   if(typeof raw!=='string'||Buffer.byteLength(raw)>10000)return deny(413)
   let command
   try{command=JSON.parse(raw)}catch{return deny(400)}
   const id=env.GOOGLE_CLIENT_ID,secret=env.GOOGLE_CLIENT_SECRET
   if(!clientOk(id)||!field(secret,512))return deny(503)
   if(exact(command,['action'])&&command.action==='config')return res.status(200).json({clientId:id})
   let grant
   if(exact(command,['action','code','verifier'])&&command.action==='authorization_code'&&field(command.code,4096)&&
      typeof command.verifier==='string'&&/^[A-Za-z0-9._~-]{43,128}$/.test(command.verifier))
    grant={grant_type:'authorization_code',code:command.code,code_verifier:command.verifier,redirect_uri:redirectUrl}
   else if(exact(command,['action','refreshToken'])&&command.action==='refresh_token'&&field(command.refreshToken,4096))
    grant={grant_type:'refresh_token',refresh_token:command.refreshToken}
   else return deny(400)
   const r=await fetcher(tokenUrl,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6500),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:id,client_secret:secret,...grant})})
   if(!r.ok)return deny(503)
   return res.status(200).json(tokenResult(await readJson(r,16000)))
  }catch{return deny(503)}
 }
}
export function createBrokerClient({fetcher=globalThis.fetch,read}){
 let cfg
 async function request(body){
  const value=await (cfg??=read())
  if(value?.enabled!==true||!keyOk(value.secret))throw err()
  const r=await fetcher(brokerUrl,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8500),
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+value.secret},body:JSON.stringify(body)})
  if(!r.ok)throw err()
  return readJson(r,16000)
 }
 return {
  async clientId(){
   const {clientId}=await request({action:'config'})
   if(!clientOk(clientId))throw err()
   return clientId
  },
  async exchange(p){
   if(p.grant_type==='authorization_code'&&p.redirect_uri===redirectUrl)
    return tokenResult(await request({action:'authorization_code',code:p.code,verifier:p.code_verifier}))
   if(p.grant_type==='refresh_token')
    return tokenResult(await request({action:'refresh_token',refreshToken:p.refresh_token}))
   throw err()
  }
 }
}
