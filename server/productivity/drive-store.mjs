import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto'
const google='https://www.googleapis.com'
const oauth='https://oauth2.googleapis.com/token'
const magic='sispro-productivity-v1'
const maxBytes=262144
export const monthOk=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x)
export const googleId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{10,160}$/.test(x)
export const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x)
export const fault=(status,message='Produtividade indisponível.')=>Object.assign(new Error(message),{status})
const validScope=x=>{if(!uuid(x?.institutionId)||!uuid(x?.cabinetId)||!monthOk(x?.month))throw fault(403)}
const sign=(value,key)=>createHmac('sha256',key).update(value).digest('hex')
const stableScope=s=>[s.institutionId,s.cabinetId,s.month].join(':')
const configText=x=>typeof x==='string'&&x.length>0&&x.length<4096
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const padded=x=>String(x).padStart(12,'0')
async function bounded(response,max=maxBytes){
 const reader=response.body?.getReader()
 if(!reader)throw fault(503)
 const chunks=[];let n=0
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw fault(503)}chunks.push(Buffer.from(value));}}
 finally{reader.releaseLock()}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw fault(503)}
}
export function readDriveConfiguration(text,iid){
 if(!uuid(iid)||typeof text!=='string'||text.length>48384)return null
 let all;try{all=JSON.parse(text)}catch{return null}
 const c=all?.[iid]
 if(!object(c)||![c.clientId,c.clientSecret,c.refreshToken].every(configText)||!/^[0-9a-f]{64}$/.test(c.integrityKey||'')||!object(c.ledgers))return null
 const seenIds=new Set();const seenScopes=new Set()
 for(const [cab,months] of Object.entries(c.ledgers)){
  if(!uuid(cab)||!object(months))return null
  for(const [month,record] of Object.entries(months)){
   if(!monthOk(month)||!object(record)||!googleId(record.folderId)||!googleId(record.genesisId)||record.driveId&&!googleId(record.driveId))return null
   if(seenIds.has(record.genesisId)||seenScopes.has(cab+':'+month))return null
   seenIds.add(record.genesisId);seenScopes.add(cab+':'+month)
  }
 }
 return c
}
export function createDriveBookStore({config,institutionId,fetcher=globalThis.fetch}){
 const key=Buffer.from(config.integrityKey,'hex')
 let access
 async function token(){
  if(!access)access=(async()=>{
   const response=await fetcher(oauth,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),body:new URLSearchParams({
    grant_type:'refresh_token',client_id:config.clientId,client_secret:config.clientSecret,refresh_token:config.refreshToken
   })})
   if(!response.ok)throw fault(503)
   const r=await bounded(response,16000)
   if(!configText(r.access_token)||r.token_type?.toLowerCase()!=='bearer')throw fault(503)
   if(r.scope&&!String(r.scope).split(' ').includes('https://www.googleapis.com/auth/drive.file'))throw fault(503)
   return r.access_token
  })()
  return access
 }
 async function call(path,query={},options={}){
  const url=new URL(path,google);url.search=new URLSearchParams(query)
  return fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000),headers:{Authorization:'Bearer '+await token(),...options.headers}})
 }
 function ledger(s){validScope(s);if(s.institutionId!==institutionId)throw fault(403);const r=config.ledgers[s.cabinetId]?.[s.month];if(!r)throw fault(503,'Competência ainda não configurada no Drive institucional.');return r}
 function digest(s){return sign(magic+'|'+stableScope(s),key).slice(0,36)}
 function cipherKey(s){return Buffer.from(sign('encrypt:'+stableScope(s),key),'hex')}
 function encode(d,s){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',cipherKey(s),iv)
  cipher.setAAD(Buffer.from(magic+'|'+stableScope(s)+'|'+d.revision))
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(d),'utf8'),cipher.final()])
  return JSON.stringify({iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:encrypted.toString('base64')})
 }
 function decode(r,id,s){
  if(!object(r)||typeof r.data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(r.data)||
     !/^[0-9a-f]{24}$/.test(r.iv||'')||!/^[0-9a-f]{32}$/.test(r.tag||''))throw fault(503)
  let d
  try{
   const decipher=createDecipheriv('aes-256-gcm',cipherKey(s),Buffer.from(r.iv,'hex'))
   decipher.setAAD(Buffer.from(magic+'|'+stableScope(s)+'|'+id))
   decipher.setAuthTag(Buffer.from(r.tag,'hex'))
   d=JSON.parse(Buffer.concat([decipher.update(Buffer.from(r.data,'base64')),decipher.final()]).toString('utf8'))
  }catch{throw fault(503)}
  if(d.schema!==magic||d.scope!==digest(s)||d.revision!==id||!googleId(d.nextId)||d.nextId===id||
     !Number.isSafeInteger(d.generation)||d.generation<1||d.generation>999999999999||
     !Array.isArray(d.rows)||d.rows.length>250||typeof d.closed!=='boolean')throw fault(503)
  return d
 }
 async function snapshot(id,s){
  const r=await call('/drive/v3/files/'+id,{alt:'media',supportsAllDrives:'true'})
  if(r.status===404)return null
  if(!r.ok)throw fault(503)
  return decode(await bounded(r,maxBytes*2),id,s)
 }
 async function head(s){
  const l=ledger(s), q="'"+l.folderId+"' in parents and trashed = false and appProperties has { key='sisproLedger' and value='"+digest(s)+"' }"
  const args={q,spaces:'drive',supportsAllDrives:'true',includeItemsFromAllDrives:'true',pageSize:'1',fields:'incompleteSearch,files(id,name,parents,trashed)',orderBy:'name desc'}
  if(l.driveId)Object.assign(args,{corpora:'drive',driveId:l.driveId})
  const result=await call('/drive/v3/files',args)
  if(!result.ok)throw fault(503)
  const listing=await bounded(result,16000)
  if(listing.incompleteSearch||!Array.isArray(listing.files)||listing.files.length>1)throw fault(503)
  const listed=listing.files[0]
  if(listed&&(!googleId(listed.id)||listed.trashed||!listed.parents?.includes(l.folderId)))throw fault(503)
  let current=await snapshot(listed?.id??l.genesisId,s)
  if(listed&&(!current||listed.name!==padded(current.generation)+'.json'))throw fault(503)
  if(!current)return {revision:'0',nextId:l.genesisId,rows:[],closed:false,generation:0}
  if(!listed&&current.generation!==1)throw fault(503)
  for(let i=0;i<8;i++){
   const next=await snapshot(current.nextId,s)
   if(!next)return current
   if(next.generation!==current.generation+1||next.previous!==current.revision)throw fault(503)
   current=next
  }
  throw fault(503,'O índice do Drive ainda está sincronizando. Tente novamente.')
 }
 async function save(s,prior,rows,closed){
  const l=ledger(s)
  if(!googleId(prior?.nextId)||!Array.isArray(rows)||rows.length>250||typeof closed!=='boolean')throw fault(400)
  const generated=await call('/drive/v3/files/generateIds',{count:'1',space:'drive',type:'files'})
  if(!generated.ok)throw fault(503)
  const ids=(await bounded(generated,16000)).ids
  if(!Array.isArray(ids)||ids.length!==1||!googleId(ids[0])||ids[0]===prior.nextId)throw fault(503)
  const next={schema:magic,scope:digest(s),revision:prior.nextId,previous:prior.revision,nextId:ids[0],generation:prior.generation+1,rows,closed}
  const blob=encode(next,s)
  if(Buffer.byteLength(blob)>maxBytes)throw fault(413)
  const boundary='sispro_'+randomBytes(20).toString('hex')
  const meta={id:next.revision,name:padded(next.generation)+'.json',mimeType:'application/json',parents:[l.folderId],appProperties:{sisproLedger:digest(s)}}
  const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+
   '\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+blob+'\r\n--'+boundary+'--\r\n'
  const result=await call('/upload/drive/v3/files',{uploadType:'multipart',supportsAllDrives:'true',fields:'id'},{
   method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body
  })
  if(result.status===409)throw fault(409,'Outra pessoa atualizou a planilha. Recarregue e tente novamente.')
  if(!result.ok||(await bounded(result,16000)).id!==next.revision)throw fault(503,'Não foi possível confirmar a gravação. Reabra a planilha antes de tentar novamente.')
  return next
 }
 return Object.freeze({head,save})
}
