import {clean,object} from './integrations.mjs'
const enc=new TextEncoder(),dec=new TextDecoder()
export const BLOCK=256*1024,PDF_MAX=100*1024*1024,SESSION_MAX=200*1024*1024,JSON_MAX=5*1024*1024
const err=(status=403)=>Object.assign(Error('Operação não autorizada.'),{status})
const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('')
const sha=async b=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',b)))
export function encode(b){let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
export function decode(s){if(typeof s!=='string'||s.length>Math.ceil(BLOCK/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw err(400);let b;try{b=Uint8Array.from(atob(s),c=>c.charCodeAt(0))}catch{throw err(400)}if(!b.length||b.length>BLOCK)throw err(400);return b}
export class PrivateStore{
 constructor(storage,secret,session){this.storage=storage;this.session=session;this.key=crypto.subtle.importKey('raw',Uint8Array.from(secret.match(/../g),s=>parseInt(s,16)),'AES-GCM',false,['encrypt','decrypt'])}
 async put(name,bytes){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(this.session+':'+name)},await this.key,bytes));await this.storage.put('private:'+name,{iv,cipher})}
 async get(name){const r=await this.storage.get('private:'+name);if(!r)return null;try{return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv,additionalData:enc.encode(this.session+':'+name)},await this.key,r.cipher))}catch{throw err(409)}}
 async del(name){await this.storage.delete('private:'+name)}
 async read(name){const h=await this.get(name+':head');if(!h)return null;const m=JSON.parse(dec.decode(h));if(!/^[a-f0-9-]{36}$/.test(m.gen)||!Number.isSafeInteger(m.length)||m.length<1||m.length>JSON_MAX)throw err(409);const b=new Uint8Array(m.length);for(let i=0;i<Math.ceil(m.length/BLOCK);i++){const p=await this.get(name+':'+m.gen+':'+i);if(!p||p.length!==Math.min(BLOCK,m.length-i*BLOCK))throw err(409);b.set(p,i*BLOCK)}return JSON.parse(dec.decode(b))}
 async write(name,value){const b=enc.encode(JSON.stringify(value));if(b.length>JSON_MAX)throw err(413);const h=await this.get(name+':head'),old=h?JSON.parse(dec.decode(h)):null,gen=crypto.randomUUID(),n=Math.ceil(b.length/BLOCK);try{for(let i=0;i<n;i++)await this.put(name+':'+gen+':'+i,b.subarray(i*BLOCK,(i+1)*BLOCK));await this.put(name+':head',enc.encode(JSON.stringify({gen,length:b.length})))}catch(e){for(let i=0;i<n;i++)await this.del(name+':'+gen+':'+i);throw e}if(old)for(let i=0;i<Math.ceil(old.length/BLOCK);i++)await this.del(name+':'+old.gen+':'+i)}
}
export function libraryCopy(result,u,saved,action,entry={}){
 if(!['standard','pgm'].includes(u.profileMode)||!object(result?.context)||result.context.uid!==u.uid||!Array.isArray(result.entries))throw err()
 const ctx=result.context,base=JSON.stringify([ctx.key,ctx.canWrite,ctx.canShare,ctx.canCabinet,result.entries.map(e=>[e.id,e.revision,e.owner_uid,e.scope]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))])
 if(saved&&saved.base!==base)throw err(409)
 const changes={...(saved?.changes||{})},rows=new Map(result.entries.map(e=>[e.id,e]))
 for(const [id,e] of Object.entries(changes)){if(e===null)rows.delete(id);else rows.set(id,e)}
 if(action==='list')return {view:{entries:[...rows.values()],context:{...ctx}}}
 if(!ctx.canWrite||!object(entry)||entry.contextKey!==ctx.key||!['save','delete'].includes(action))throw err()
 clean(entry)
 const prior=entry.id?rows.get(entry.id):null
 if(entry.id&&(!prior||prior.owner_uid!==u.uid||prior.revision!==entry.revision||prior.scope!=='personal'&&!ctx.canShare))throw err(409)
 if(action==='delete'){if(!prior)throw err(400);changes[prior.id]=null;return {copy:{base,changes},view:{deleted:true}}}
 if(!['model','snippet','header','signature'].includes(entry.kind)||!['personal','cabinet','institution'].includes(entry.scope)||entry.scope!=='personal'&&!ctx.canShare||entry.scope==='cabinet'&&!ctx.canCabinet||typeof entry.title!=='string'||!entry.title.trim()||entry.title.length>120||!object(entry.payload)||enc.encode(JSON.stringify(entry.payload)).length>800000||prior&&(prior.kind!==entry.kind||prior.scope!==entry.scope))throw err(400)
 if(!prior&&[...rows.values()].filter(e=>e.owner_uid===u.uid).length>=100)throw err(413)
 const id=prior?.id||crypto.randomUUID(),row={...prior,id,owner_uid:u.uid,scope:entry.scope,kind:entry.kind,title:entry.title.trim(),payload:entry.payload,revision:crypto.randomUUID(),updated_at:new Date().toISOString()}
 changes[id]=row;return {copy:{base,changes},view:row}
}
const ref=id=>typeof id==='string'&&/^private:[a-f0-9-]{36}$/.test(id)
const row=f=>({id:'private:'+f.id,name:f.name,date:f.date,source:'private',size:f.total,hash:f.integrity||'',versionOf:f.versionOf||''})
const exact=(b,k)=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x))
export async function fileOperation(store,b,ctx,canWrite){
 const {processId,numero}=ctx
 if(typeof processId!=='string'||!/^[a-zA-Z0-9_-]{1,256}$/.test(processId)||typeof numero!=='string'||!numero||b.processId!==processId)throw err()
 const index=await store.read('files')||{},same=f=>f.processId===processId&&f.numero===numero,save=()=>store.write('files',index),action=b.action
 if(action==='list'){if(!exact(b,['action','processId']))throw err(400);return Object.values(index).filter(f=>same(f)&&f.complete).map(row)}
 if(action==='start'){
  if(!canWrite||!exact(b,['action','processId','name','total','versionOf']))throw err()
  if(typeof b.name!=='string'||!b.name.trim()||b.name.length>200||/[\x00-\x1f\/\\]/.test(b.name)||!Number.isSafeInteger(b.total)||b.total<5||b.total>PDF_MAX)throw err(400)
  if(b.versionOf&&(!ref(b.versionOf)||!same(index[b.versionOf.slice(8)]||{})||!index[b.versionOf.slice(8)]?.complete))throw err()
  if(Object.keys(index).length>=100||Object.values(index).reduce((n,f)=>n+f.total,0)+b.total>SESSION_MAX)throw err(413)
  const id=crypto.randomUUID();index[id]={id,processId,numero,name:b.name,total:b.total,versionOf:b.versionOf,date:new Date().toISOString(),next:0,hashes:[],complete:false};await save();return {handle:'private:'+id,next:0}
 }
 if(!ref(b.handle||b.fileId))throw err(400)
 const f=index[(b.handle||b.fileId).slice(8)];if(!f||!same(f))throw err()
 if(action==='status'){if(!canWrite||!exact(b,['action','processId','handle']))throw err();return f.complete?{file:row(f)}:{next:f.next}}
 if(action==='chunk'){
  if(!canWrite||!exact(b,['action','processId','handle','offset','data']))throw err()
  if(f.complete||b.offset!==f.next)throw err(409)
  const data=decode(b.data);if(data.length!==Math.min(BLOCK,f.total-f.next)||f.next===0&&new TextDecoder().decode(data.subarray(0,5))!=='%PDF-')throw err(400)
  const part=f.next/BLOCK;await store.put('pdf:'+f.id+':'+part,data);f.hashes.push(await sha(data));f.next+=data.length
  if(f.next===f.total){f.complete=true;f.integrity=await sha(enc.encode(f.hashes.join('')))}
  await save();return f.complete?{file:row(f)}:{next:f.next}
 }
 if(action==='read'){
  if(!exact(b,['action','processId','fileId','offset'])||!f.complete||!Number.isSafeInteger(b.offset)||b.offset<0||b.offset>=f.total||b.offset%BLOCK)throw err(400)
  const part=b.offset/BLOCK,data=await store.get('pdf:'+f.id+':'+part)
  if(!data||data.length!==Math.min(BLOCK,f.total-b.offset)||await sha(data)!==f.hashes[part])throw err(409)
  return {data:encode(data),total:f.total,next:b.offset+data.length}
 }
 throw err()
}
