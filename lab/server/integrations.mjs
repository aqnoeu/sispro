// Never calls a production write API. Session-bound, fail closed on permission or source change.
import {accessLevel} from '../../src/utils/mechanicAccess.js'
export const COPY_MAX=4*1024*1024
const encoder=new TextEncoder()
const denied=(status=403)=>Object.assign(new Error('Operação não autorizada.'),{status})
export const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const mechanics=Object.freeze({processos:'processos',prazos:'prazos',agenda:'agenda',autosMetadata:'autos',etiquetasCatalogo:'processos',etiquetasVinculos:'processos',precedentes:'jurisprudencia',pareceres_jurisprudencia:'jurisprudencia',teses_juridicas:'jurisprudencia',referencias_juridicas:'jurisprudencia',teses:'jurisprudencia',pareceres:'jurisprudencia'})
const permitted=(u,k,n)=>Object.hasOwn(mechanics,k)&&u.profileMode!=='ceo'&&accessLevel(u,mechanics[k])>=n&&(!['prazos','autosMetadata'].includes(k)||accessLevel(u,'processos')>=1)
export function clean(value,depth=0){
 if(depth>40)throw denied(400)
 if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return
 if(!object(value)&&!Array.isArray(value))throw denied(400)
 for(const [k,v] of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(k))throw denied(400);clean(v,depth+1)}
}
const size=v=>encoder.encode(JSON.stringify(v)).length
const stable=v=>Array.isArray(v)?v.map(stable):object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b))
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(stable(v))))),x=>x.toString(16).padStart(2,'0')).join('')
export function filterWorkspace(raw,u){
 if(!object(raw?.data))throw denied(503)
 return Object.fromEntries(Object.entries(raw.data).filter(([k,v])=>permitted(u,k,1)&&object(v)))
}
export async function workspaceView(raw,u,copy){
 const data=filterWorkspace(raw,u),levels=raw.levels||u.levels||{}
 const base=await hash({uid:u.uid,mode:u.profileMode,revision:raw.revision,levels,data})
 if(copy&&copy.base!==base)throw denied(409)
 return {data:{...data,...(copy?.changes||{})},revision:copy?.revision||base,levels,base}
}
export async function changeWorkspace(raw,u,copy,expected,changes){
 if(!object(changes)||!Object.keys(changes).length||size(changes)>COPY_MAX)throw denied(413)
 clean(changes)
 const view=await workspaceView(raw,u,copy)
 if(expected!==view.revision)throw denied(409)
 const next={...(copy?.changes||{})}
 for(const [k,rows] of Object.entries(changes)){
  if(!permitted(u,k,2)||!object(rows)||Object.values(rows).some(v=>!object(v)))throw denied()
  const old=view.data[k]||{}
  if(Object.keys(old).some(id=>!Object.hasOwn(rows,id))&&!permitted(u,k,3))throw denied()
  next[k]=rows
 }
 if(size(next)>COPY_MAX)throw denied(413)
 return {base:view.base,revision:crypto.randomUUID(),changes:next}
}
export function libraryView(result,u){
 if(!['standard','pgm'].includes(u.profileMode)||!object(result?.context)||result.context.uid!==u.uid||!Array.isArray(result.entries))throw denied()
 // Existing library templates can be used; writes to institutional catalog are not allowed.
 return {...result,context:{...result.context,canWrite:false,canShare:false,canCabinet:false}}
}
export function driveCommand(b){
 if(!object(b)||typeof b.action!=='string')throw denied()
 const keys={status:['action'], 'files-list':['action','processId'],'files-search':['action','processId','term'],'files-read':['action','processId','fileId'],'files-read-block':['action','processId','fileId','offset']}
 const allowed=Object.hasOwn(keys,b.action)?keys[b.action]:null
 if(!allowed||Object.keys(b).length!==allowed.length||!allowed.every(k=>Object.hasOwn(b,k)))throw denied()
 if(b.action!=='status'&&(typeof b.processId!=='string'||!b.processId||b.processId.length>256))throw denied(400)
 if(Object.hasOwn(b,'term')&&(typeof b.term!=='string'||b.term.length>200))throw denied(400)
 if(Object.hasOwn(b,'fileId')&&(typeof b.fileId!=='string'||!/^drive:[-_a-zA-Z0-9]{1,256}$/.test(b.fileId)))throw denied(400)
 if(Object.hasOwn(b,'offset')&&(!Number.isSafeInteger(b.offset)||b.offset<0||b.offset>=100*1024*1024))throw denied(400)
 return b
}
