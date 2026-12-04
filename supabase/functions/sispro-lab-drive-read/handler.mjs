// Read-only edge handler for the Lab. No OAuth configure/start/complete, writes, or generic forwarding.
import {createFiles,boundedBytes} from '../sispro-drive-test/files.mjs'
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}})
const keys={status:['action'],'files-list':['action','processId'],'files-search':['action','processId','term'],'files-read':['action','processId','fileId'],'files-read-block':['action','processId','fileId','offset']}
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0}
export function createReadHandler({url,pub,service,secret,enabled,fetcher=(...a)=>fetch(...a)}){
 const rest=async(path,key,token,body)=>{const r=await fetcher(url+path,{method:body===undefined?'GET':'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('upstream');return r.json()}
 return async req=>{
  if(enabled!=='approved'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!pub||!service||!/^[a-f0-9]{64}$/.test(secret||'')||!equal(req.headers.get('X-Lab-Gateway'),secret)||req.headers.has('Origin')||req.method!=='POST')return reply({error:'Acesso não autorizado.'},403)
  const token=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];if(!token)return reply({error:'Sessão inválida.'},401)
  try{
   const b=JSON.parse(new TextDecoder().decode(await boundedBytes(req.body,4096))),allowed=Object.hasOwn(keys,b?.action)?keys[b.action]:null;
   if(!allowed||Object.keys(b).length!==allowed.length||!allowed.every(k=>Object.hasOwn(b,k)))return reply({error:'Operação não autorizada.'},403)
   const u=await rest('/auth/v1/user',pub,token);if(!u?.id||u.is_anonymous!==false)return reply({error:'Sessão inválida.'},403)
   const id=u.id,p=await rest('/rest/v1/sispro_profiles?select=user_id,active,role,platform_role&user_id=eq.'+encodeURIComponent(id),pub,token)
   const w=await rest('/rest/v1/sispro_test_pgm_workspaces?select=user_id,active,data&user_id=eq.'+encodeURIComponent(id),pub,token)
   if(!p?.some(x=>x.user_id===id&&x.active===true&&x.role==='admin'&&x.platform_role==='ceo')||!w?.some(x=>x.user_id===id&&x.active===true))return reply({error:'Acesso não autorizado.'},403)
   const row=w.find(x=>x.user_id===id&&x.active===true),processes=row.data?.processos
   if(b.action!=='status'&&(typeof b.processId!=='string'||b.processId.length>256||!processes||!Object.hasOwn(processes,b.processId)||!processes[b.processId]?.numero))return reply({error:'Processo não autorizado.'},403)
   const v=(await rest('/rest/v1/rpc/sispro_drive_test_secret_read',service,service,{target_user:id}))?.value||{}
   if(b.action==='status')return reply({configured:!!v.client_id,connected:!!v.refresh_token,account:v.account||'',busy:false})
   if(!v.refresh_token||!v.client_id||!v.client_secret)return reply({error:'Drive não conectado.'},409)
   const r=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:v.client_id,client_secret:v.client_secret,refresh_token:v.refresh_token,grant_type:'refresh_token'}),redirect:'error',signal:AbortSignal.timeout(20000)})
   if(!r.ok)throw Error('oauth');const t=await r.json();if(typeof t.access_token!=='string'||!t.access_token)throw Error('oauth')
   // Only GET calls to Drive are possible even if the shared provider grows new methods.
   const provider=createFiles({token:t.access_token,userId:id,processId:b.processId,numero:processes[b.processId].numero,fetcher:(target,options={})=>{if(new URL(target).origin!=='https://www.googleapis.com'||(options.method||'GET')!=='GET')throw Error('read only');return fetcher(target,{...options,redirect:'error'})}})
   if(b.action==='files-list')return reply(await provider.list())
   if(b.action==='files-search'&&typeof b.term==='string'&&b.term.length<=200)return reply(await provider.list(b.term))
   if(b.action==='files-read')return reply(await provider.read(b.fileId))
   if(b.action==='files-read-block'&&Number.isSafeInteger(b.offset))return reply(await provider.readBlock(b.fileId,b.offset))
   return reply({error:'Operação inválida.'},400)
  }catch{return reply({error:'Não foi possível consultar o documento.'},403)}
 }
}
