import test from 'node:test'
import assert from 'node:assert/strict'
import {createProductivityService} from '../lab/server/productivity-service.mjs'

const a='20000000-0000-4000-8000-000000000001'
const b='20000000-0000-4000-8000-000000000002'
const ca='30000000-0000-4000-8000-000000000001'
const cb='30000000-0000-4000-8000-000000000002'
const u='10000000-0000-4000-8000-000000000001'
const row={data:'2026-12-03',categoria:'Judicial',processo:'QA',parte:'Parte fictícia',atividade:'Manifestação'}
const identity=(iid, cid, opts={})=>({uid:u,institutionId:iid,cabinetId:cid,level:3,institutionReports:false,scopeVersion:iid+':'+cid,...opts})
const make=()=>{
 const books=new Map();let authorize=async()=>identity(a,ca)
 const key=s=>s.institutionId+':'+s.cabinetId
 const bookStore={
  async read(scope){return books.get(key(scope))},
  async compareAndSwap(scope,expected,value){if((books.get(key(scope))?.revision??'0')!==expected)return false;books.set(key(scope),value);return true},
  async institutionReport(iid,month){
   const rows=[...books].filter(([k])=>k.startsWith(iid+':')).flatMap(([,v])=>v.rows.filter(r=>r.data.startsWith(month+'-')))
   return {judicial:rows.filter(r=>r.categoria==='Judicial').length,extrajudicial:rows.filter(r=>r.categoria==='Extrajudicial').length,rows}
  }
 }
 const service=createProductivityService({resolveContext:()=>authorize(),bookStore,readAuthorizedWorkspace:async()=>({prazos:{}})})
 return {service,bookStore,setAuthorize:value=>{authorize=typeof value==='function'?value:async()=>value}}
}
test('shared books use the verified composite scope, not a browser-selected lotação',async()=>{
 const {service,setAuthorize}=make(), auth=identity(a,ca)
 const added=await service.execute({scopeVersion:auth.scopeVersion,action:'save',expected:'0',id:null,row})
 assert.equal(added.rows.length,1)
 setAuthorize(identity(a,ca,{uid:'10000000-0000-4000-8000-000000000002'}))
 assert.equal((await service.execute({scopeVersion:auth.scopeVersion,action:'list'})).rows.length,1)
 for(const [iid,cid] of [[a,cb],[b,ca]]) {
  const other=identity(iid,cid);setAuthorize(other)
  await assert.rejects(service.execute({scopeVersion:auth.scopeVersion,action:'list'}),{status:409})
  assert.equal((await service.execute({scopeVersion:other.scopeVersion,action:'list'})).rows.length,0)
 }
 setAuthorize(auth)
 await assert.rejects(service.execute({scopeVersion:auth.scopeVersion,action:'list',cabinetId:cb}),{status:400})
})
test('only authorized institution leadership gets aggregate counts, never rows',async()=>{
 const {service,setAuthorize}=make(),auth=identity(a,ca),other=identity(b,cb)
 await service.execute({scopeVersion:auth.scopeVersion,action:'save',expected:'0',id:null,row})
 await assert.rejects(service.consolidated('2026-12'),{status:403})
 setAuthorize(other);await service.execute({scopeVersion:other.scopeVersion,action:'save',expected:'0',id:null,row:{...row,categoria:'Extrajudicial'}})
 setAuthorize(identity(a,null,{institutionReports:true}))
 assert.deepEqual(await service.consolidated('2026-12'),{judicial:1,extrajudicial:0,total:1})
 await assert.rejects(service.execute({scopeVersion:a+':null',action:'list'}),{status:403})
})
test('permission or lotação changed during write prevents storage',async()=>{
 const {service,setAuthorize,bookStore}=make(),auth=identity(a,ca)
 let calls=0;setAuthorize(async()=>calls++===0?auth:identity(b,cb))
 await assert.rejects(service.execute({scopeVersion:auth.scopeVersion,action:'save',expected:'0',id:null,row}),{status:409})
 assert.equal(await bookStore.read({institutionId:a,cabinetId:ca}),undefined)
})
test('concurrent writes cannot silently overwrite a shared book',async()=>{
 const {service}=make(),auth=identity(a,ca)
 const out=await Promise.allSettled(['A','B'].map(atividade=>service.execute({scopeVersion:auth.scopeVersion,action:'save',expected:'0',id:null,row:{...row,atividade}})))
 assert.equal(out.filter(x=>x.status==='fulfilled').length,1)
 assert.equal(out.find(x=>x.status==='rejected').reason.status,409)
})
