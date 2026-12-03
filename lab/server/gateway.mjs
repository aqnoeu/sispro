// Lab-only gateway. No provider credentials or Supabase tokens are returned to the browser.
import { CloudClient } from '../../src/services/cloud/client.js'
import {workspaceView,changeWorkspace,libraryView,driveCommand,COPY_MAX} from './integrations.mjs'
import {PrivateStore,libraryCopy,fileOperation,BLOCK} from './private-storage.mjs'
import {accessLevel} from '../../src/utils/mechanicAccess.js'
import {productivityFixtureAllowed, productivityFixture} from './productivity-fixture.mjs'
const COOKIE='__Host-sispro-lab', TTL=30*60*1000
const routePrefix='/api/lab/'
const operations=new Set(['login','session','profile','logout','workspace','workspace-copy','library-list','library-copy','drive-read','private-file','productivity'])
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')
const randomId=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const encoder=new TextEncoder(), decoder=new TextDecoder()
const fail=(status=403)=>Object.assign(new Error('Acesso não autorizado.'),{status})
const response=(data,status=200,cookie)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(cookie?{'Set-Cookie':cookie}:{})}})
const setCookie=(value,age)=>COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age
const clearCookie=()=>setCookie('',0)
const cookieId=request=>{const values=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));return values.length===1&&/^[a-f0-9]{64}$/.test(values[0].slice(COOKIE.length+1))?values[0].slice(COOKIE.length+1):null}
function enabled(env){try{const u=new URL(env.LAB_ORIGIN);return env.LAB_AUTH_ENABLED==='approved'&&u.protocol==='https:'&&u.origin===env.LAB_ORIGIN&&/^[a-f0-9]{64}$/.test(env.LAB_SESSION_KEY||'')&&/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.LAB_SUPABASE_URL||'')&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.LAB_SUPABASE_KEY||'')&&env.LAB_SESSIONS&&env.LAB_RATE}catch{return false}}
const bodyLimit=op=>op==='workspace-copy'?COPY_MAX+4096:op==='library-copy'?900000:op==='productivity'?200*1024:op==='private-file'?Math.ceil(BLOCK/3)*4+4096:4096
async function json(request,max=4096){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw fail(415)
 const reader=request.body?.getReader();if(!reader)throw fail(400)
 let total=0, chunks=[]
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw fail(413)}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length}
 let b;try{b=JSON.parse(decoder.decode(bytes))}catch{throw fail(400)}
 if(!b||typeof b!=='object'||Array.isArray(b))throw fail(400);return b
}
const exact=(obj,keys)=>Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
const keyBytes=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16))
async function cryptKey(env){return crypto.subtle.importKey('raw',keyBytes(env.LAB_SESSION_KEY),'AES-GCM',false,['encrypt','decrypt'])}
async function seal(env,record,id){const iv=crypto.getRandomValues(new Uint8Array(12));const key=await cryptKey(env);const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(id)},key,encoder.encode(JSON.stringify(record)));return {iv:hex(iv),cipher:hex(new Uint8Array(encrypted)),expires:record.expires}}
async function unseal(env,record,id){const key=await cryptKey(env);return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:keyBytes(record.iv),additionalData:encoder.encode(id)},key,keyBytes(record.cipher))))}
const safeUser=u=>({uid:u.uid,email:u.email,displayName:u.displayName,isAdmin:u.isAdmin,role:u.role,workspace:u.workspace,sectorId:u.sectorId,sectorName:u.sectorName,sectorSigla:u.sectorSigla,isCloud:true,profileMode:u.profileMode,canTestPgm:u.canTestPgm,isTestPgm:u.isTestPgm,accessLevel:u.accessLevel,levels:Object.fromEntries(Object.entries(u.levels||{}).filter(([,v])=>Number.isInteger(v)&&v>=0&&v<=3))})
const summary=(u,expires,env)=>({user:{...safeUser(u),...(env.LAB_COPY_ENABLED==='approved'&&productivityFixtureAllowed(env,u)?{productivityFixture:true}:{})},expires})
function client(env,fetcher,record){
 const storage=record?{getItem:()=>JSON.stringify(record),setItem(){},removeItem(){}}:null
 return new CloudClient({url:env.LAB_SUPABASE_URL,key:env.LAB_SUPABASE_KEY,fetcher,storage})
}
function status(e){return [400,401,403,409,413,415,429].includes(e?.status)?e.status:503}
const deny=e=>response({error:status(e)===429?'Muitas tentativas. Tente novamente mais tarde.':status(e)===503?'Não foi possível concluir a operação no servidor.':'Acesso não autorizado ou sessão expirada.'},status(e))
function validLogin(b){return exact(b,['email','password'])&&typeof b.email==='string'&&b.email.length>0&&b.email.length<=254&&typeof b.password==='string'&&b.password.length>0&&b.password.length<=1024}
function stub(namespace,id){return namespace.get(namespace.idFromName(id))}
async function call(namespace,id,path,body){return stub(namespace,id).fetch('https://lab.internal/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Internal-Id':id},body:JSON.stringify(body)})}
// Cloudflare Durable Objects are internal bindings only. Do not expose them as routes.
export class LabSession {
 constructor(state,env,fetcher=(...args)=>globalThis.fetch(...args)){this.storage=state.storage;this.env=env;this.fetcher=fetcher;this.tail=Promise.resolve()}
 serial(fn){const p=this.tail.then(fn,fn);this.tail=p.catch(()=>{});return p}
 fetch(request){return this.serial(()=>this.handle(request))}
 alarm(){return this.serial(async()=>{await this.storage.deleteAll();await this.storage.deleteAlarm()})}
 async clear(){await this.storage.deleteAll();await this.storage.deleteAlarm()}
 async save(id,c,expires){const s=c.session;const record={token:s.token,uid:s.uid,mode:s.mode,expires};await this.storage.setAlarm(expires);await this.storage.put('session',await seal(this.env,record,id))}
 async restore(id){
  const sealed=await this.storage.get('session')
  if(!sealed||sealed.expires<=Date.now()){await this.clear();throw fail(401)}
  let r;try{r=await unseal(this.env,sealed,id)}catch{await this.clear();throw fail(401)}
  if(r.expires!==sealed.expires||r.expires<=Date.now()){await this.clear();throw fail(401)}
  const c=client(this.env,this.fetcher,r)
  let u;try{u=await c.restoreSession()}catch(e){if(e.status===401||e.status===403)await this.clear();throw e}
  if(!u||!c.session||c.session.uid!==r.uid||c.session.mode!==r.mode||r.expires<=Date.now()){await this.clear();throw fail(403)}
  return {c,u,expires:r.expires}
 }
 private(id){return new PrivateStore(this.storage,this.env.LAB_SESSION_KEY,id)}
 async copy(id){return this.private(id).read('workspace')}
 async handle(req){
  try{
   if(!enabled(this.env))throw fail(403)
   const id=req.headers.get('X-Lab-Internal-Id'),op=new URL(req.url).pathname.slice(1)
   if(!/^[a-f0-9]{64}$/.test(id||'')||req.method!=='POST'||!operations.has(op))throw fail(403)
   const b=await json(req,bodyLimit(op))
   if(op==='login'){
    if(!validLogin(b)||await this.storage.get('session'))throw fail(400)
    const c=client(this.env,this.fetcher)
    try{
     const u=await c.signIn(b.email,b.password)
     const authUser=await c.request('/auth/v1/user',{token:c.session.token})
     if(authUser?.id!==u.uid||authUser.is_anonymous!==false)throw fail(403)
     const expires=Math.min(c.session.expires,Date.now()+TTL)
     if(expires<=Date.now())throw fail(401)
     await this.save(id,c,expires);return response(summary(u,expires,this.env))
    }catch(e){await this.clear();if(c.session)await c.signOut().catch(()=>{});throw e}
   }
   if(op==='logout'){
    if(!exact(b,[]))throw fail(400)
    // Delete the Lab session before calling upstream. Never revoke other sessions.
    const sealed=await this.storage.get('session');await this.clear()
    if(sealed)try{const r=await unseal(this.env,sealed,id);await client(this.env,this.fetcher).request('/auth/v1/logout?scope=local',{token:r.token,method:'POST'})}catch{/* local session revoked even if upstream is unavailable */}
    return response({ok:true})
   }
   const {c,u,expires}=await this.restore(id)
   if(op==='session'&&exact(b,[]))return response(summary(u,expires,this.env))
   if(op==='profile'&&exact(b,['mode'])&&['ceo','pgm'].includes(b.mode)){
    if(c.session.user.profileMode!=='ceo'||!c.session.user.canTestPgm)throw fail(403);
    const next=await c.switchProfile(b.mode);if(Date.now()>=expires)throw fail(401);await this.clear();await this.save(id,c,expires);return response(summary(next,expires,this.env))
   }
   if(op==='productivity'&&productivityFixtureAllowed(this.env,u)&&this.env.LAB_COPY_ENABLED==='approved'){
    const store=this.private(id);
    const workspace=['suggest','capture'].includes(b.action)?(await workspaceView(await c.read(),u,await this.copy(id))).data:undefined;
    const out=productivityFixture(await store.read('productivity'),b,workspace,Math.min(accessLevel(u,'prazos'),accessLevel(u,'processos')));
    if(Date.now()>=expires)throw fail(401);
    if(out.write)await store.write('productivity',out.write);
    return response(out.view)
   }
   // Data access is separately gated for stage 4. No arbitrary URL, table, RPC or target uid is accepted.
   if(op==='workspace'&&exact(b,[])&&this.env.LAB_WORKSPACE_READ_ENABLED==='approved'){
    const data=await c.read();if(Date.now()>=expires)throw fail(401)
    const view=await workspaceView(data,u,await this.copy(id));return response({data:view.data,revision:view.revision,levels:view.levels})
   }
   if(op==='workspace-copy'&&exact(b,['expected','changes'])&&this.env.LAB_WORKSPACE_READ_ENABLED==='approved'&&this.env.LAB_COPY_ENABLED==='approved'){
    const raw=await c.read(),copy=await changeWorkspace(raw,u,await this.copy(id),b.expected,b.changes);
    if(Date.now()>=expires)throw fail(401);
    await this.private(id).write('workspace',copy);return response({revision:copy.revision})
   }
   if(op==='library-list'&&exact(b,[])&&this.env.LAB_WORKSPACE_READ_ENABLED==='approved'){
    const result=await c.minutaLibrary('list',{});if(Date.now()>=expires)throw fail(401);
    if(this.env.LAB_COPY_ENABLED!=='approved')return response(libraryView(result,u));
    return response(libraryCopy(result,u,await this.private(id).read('library'),'list').view)
   }
   if(op==='library-copy'&&exact(b,['action','entry'])&&this.env.LAB_WORKSPACE_READ_ENABLED==='approved'&&this.env.LAB_COPY_ENABLED==='approved'&&['save','delete'].includes(b.action)){
    const result=await c.minutaLibrary('list',{}),store=this.private(id),out=libraryCopy(result,u,await store.read('library'),b.action,b.entry);
    if(Date.now()>=expires)throw fail(401);await store.write('library',out.copy);return response(out.view)
   }
   if(op==='private-file'&&this.env.LAB_WORKSPACE_READ_ENABLED==='approved'&&this.env.LAB_COPY_ENABLED==='approved'&&this.env.LAB_PRIVATE_FILES_ENABLED==='approved'&&u.profileMode!=='ceo'&&accessLevel(u,'autos')>=1&&accessLevel(u,'processos')>=1){
    if(b.action==='status'&&exact(b,['action']))return response({connected:true,configured:true,busy:false,account:'',driveAvailable:u.profileMode==='pgm'&&this.env.LAB_DRIVE_READ_ENABLED==='approved'&&/^[a-f0-9]{64}$/.test(this.env.LAB_DRIVE_GATEWAY_SECRET||'')});
    const view=await workspaceView(await c.read(),u,await this.copy(id)),process=view.data.processos?.[b.processId];
    if(!Object.hasOwn(view.data.processos||{},b.processId)||!process?.numero)throw fail(403);
    const result=await fileOperation(this.private(id),b,{processId:b.processId,numero:process.numero},accessLevel(u,'autos')>=2);
    if(Date.now()>=expires)throw fail(401);return response(result)
   }
   if(op==='drive-read'&&this.env.LAB_DRIVE_READ_ENABLED==='approved'&&u.profileMode==='pgm'&&/^[a-f0-9]{64}$/.test(this.env.LAB_DRIVE_GATEWAY_SECRET||'')){
    const command=driveCommand(b);
    // Dedicated endpoint, not spoofing the official browser origin.
    const r=await this.fetcher(this.env.LAB_SUPABASE_URL+'/functions/v1/sispro-lab-drive-read',{method:'POST',headers:{apikey:this.env.LAB_SUPABASE_KEY,Authorization:'Bearer '+c.session.token,'X-Lab-Gateway':this.env.LAB_DRIVE_GATEWAY_SECRET,'Content-Type':'application/json'},body:JSON.stringify(command),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(120000)});
    if(!r.ok)throw fail(r.status===401||r.status===403?403:503);
    // Bounded response, never forwarding upstream headers or tokens.
    const reader=r.body?.getReader();if(!reader)throw fail(503);let total=0,chunks=[];
    try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>7*1024*1024){await reader.cancel();throw fail(413)}chunks.push(value)}}finally{reader.releaseLock()}
    const bytes=new Uint8Array(total);let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length}
    if(Date.now()>=expires)throw fail(401);return response(JSON.parse(decoder.decode(bytes)))
   }
   throw fail(403)
  }catch(e){return deny(e)}
 }
}
export class LabRateLimit {
 constructor(state){this.storage=state.storage;this.tail=Promise.resolve()}
 fetch(){const p=this.tail.then(async()=>{const now=Date.now(),old=await this.storage.get('rate');const entry=old&&old.until>now?old:{count:0,until:now+60000};if(entry.count>=5)return response({error:'Limite de tentativas.'},429);entry.count++;await this.storage.put('rate',entry);await this.storage.setAlarm(entry.until);return response({ok:true})});this.tail=p.catch(()=>{});return p}
 alarm(){const p=this.tail.then(async()=>{const entry=await this.storage.get('rate');if(entry&&entry.until>Date.now()){await this.storage.setAlarm(entry.until);return}await this.storage.deleteAll();await this.storage.deleteAlarm()});this.tail=p.catch(()=>{});return p}
}
export function createGateway(env){
 return async request=>{
  const url=new URL(request.url)
  if(!url.pathname.startsWith(routePrefix))return response({error:'Não localizado.'},404)
  const op=url.pathname.slice(routePrefix.length)
  if(!enabled(env))return response({error:'Acesso indisponível.'},503)
  if(url.origin!==env.LAB_ORIGIN||url.search||request.method!=='POST'||!operations.has(op)||request.headers.get('origin')!==env.LAB_ORIGIN||request.headers.get('X-Sispro-Lab')!=='1'||(request.headers.get('Sec-Fetch-Site')&&!['same-origin','none'].includes(request.headers.get('Sec-Fetch-Site'))))return response({error:'Acesso não autorizado.'},403)
  try{
   const b=await json(request,bodyLimit(op)),old=cookieId(request)
   if(op==='login'){
    if(!validLogin(b))throw fail(400)
    // CF-Connecting-IP is set by Cloudflare at ingress; never trust a client-supplied forwarding chain.
    const ip=request.headers.get('CF-Connecting-IP');if(!ip||ip.length>64)throw fail(403)
    const hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(env.LAB_SESSION_KEY+':'+ip))))
    const rate=await stub(env.LAB_RATE,hash).fetch('https://lab.internal/rate',{method:'POST'})
    if(!rate.ok)return response({error:'Muitas tentativas. Tente novamente mais tarde.'},429)
    if(old){const revoked=await call(env.LAB_SESSIONS,old,'logout',{});if(!revoked.ok)throw fail(403)}
    const id=randomId(),r=await call(env.LAB_SESSIONS,id,op,b)
    if(!r.ok)return response(await r.json(),r.status,clearCookie())
    const result=await r.json();return response(result,200,setCookie(id,Math.max(0,Math.floor((result.expires-Date.now())/1000))))
   }
   if(!old)return response({error:'Sessão expirada.'},401,clearCookie())
   const r=await call(env.LAB_SESSIONS,old,op,b)
   return response(await r.json(),r.status,op==='logout'||r.status===401?clearCookie():undefined)
  }catch(e){return deny(e)}
 }
}
export default {async fetch(request,env){
 const path=new URL(request.url).pathname
 if(path.startsWith('/api/'))return createGateway(env)(request)
 // Static assets only; do not provision or enable a real origin before explicit approval.
 if(!enabled(env)||new URL(request.url).origin!==env.LAB_ORIGIN)return response({error:'Acesso indisponível.'},503)
 return env.ASSETS?env.ASSETS.fetch(request):response({error:'Não localizado.'},404)
}}
