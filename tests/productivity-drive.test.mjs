import test from 'node:test'
import assert from 'node:assert/strict'
import {createEndpoint} from '../server/productivity/endpoint.mjs'
import {createDriveBookStore} from '../server/productivity/drive-store.mjs'
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002'
const C='20000000-0000-4000-8000-000000000001',D='20000000-0000-4000-8000-000000000002'
const U='30000000-0000-4000-8000-000000000001',X='30000000-0000-4000-8000-000000000002'
const month='2026-12', origin='https://fixture.example.invalid', supabase='https://fixture.supabase.co'
const row={data:'2026-12-06',categoria:'Judicial',processo:'Processo sintético',parte:'Parte sintética',atividade:'Manifestação fictícia'}
const driveConf=(cab,suffix)=>({integrityKey:suffix.repeat(64),clientId:'fixture-oauth',clientSecret:'not-a-secret',refreshToken:'not-a-token',
 ledgers:{[cab]:{[month]:{folderId:'fixture-folder-'+suffix,genesisId:'fixture-genesis-'+suffix}}}})
const alpha=driveConf(C,'a'),beta=driveConf(D,'b')
const actors={
 ['test.actor.one']:{uid:U,institutionId:A,cabinetId:C,level:3,institutionReports:false,scopeVersion:'scope-actor-one'},
 ['test.actor.two']:{uid:X,institutionId:A,cabinetId:C,level:2,institutionReports:false,scopeVersion:'scope-actor-two'},
 ['test.actor.three']:{uid:X,institutionId:B,cabinetId:D,level:3,institutionReports:false,scopeVersion:'scope-actor-three'},
 ['test.actor.chief']:{uid:X,institutionId:A,cabinetId:null,level:3,institutionReports:true,scopeVersion:'scope-chief'}
}
function fixture(){
 const files=new Map(),hits=[]
 const overrides={};let next=0,listStale=false
 const env={PRODUCTIVITY_DRIVE_ENABLED:'approved',PRODUCTIVITY_ORIGIN:origin,PRODUCTIVITY_SUPABASE_URL:supabase,
 PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',PRODUCTIVITY_DRIVE_CONFIGURATION:JSON.stringify({[A]:alpha,[B]:beta})}
 async function fetcher(input,o){
  const url=new URL(input);hits.push([url.origin,url.pathname,o.method??'GET'])
  if(url.origin===supabase){
   const actor=o.headers.Authorization?.slice(7)
   if(url.pathname.endsWith('/sispro_productivity_context'))return Response.json(overrides[actor]??actors[actor]??{}, {status:actors[actor]?200:403})
   if(url.pathname.endsWith('/sispro_read_workspace'))return Response.json({data:{prazos:{
    a:{processo:'QA-minuta',item:'Parecer sintético',parte:'Sintética',minuta:{status:'concluida',atualizadoEm:'2027-01-01T01:00:00.000Z'}},
    other:{processo:'ignorar',item:'Minuta em aberto',minuta:{status:'rascunho',atualizadoEm:'2026-12-06T12:00:00.000Z'}}
   }}})
   assert.fail('Supabase received something other than authorized reads')
  }
  if(url.origin==='https://oauth2.googleapis.com')return Response.json({token_type:'Bearer',access_token:'opaque-fixture-token',scope:'https://www.googleapis.com/auth/drive.file'})
  assert.equal(url.origin,'https://www.googleapis.com')
  if(url.pathname.endsWith('/generateIds'))return Response.json({ids:['fixture-next-'+String(++next).padStart(6,'0')]})
  if(url.pathname.startsWith('/upload/')){
   const parts=o.body.split('\r\n')
   const meta=JSON.parse(parts[3]),data=JSON.parse(parts[7])
   assert.match(o.headers['Content-Type'],/^multipart\/related/)
   if(files.has(meta.id))return Response.json({}, {status:409})
   files.set(meta.id,{meta,data});return Response.json({id:meta.id})
  }
  if(url.pathname==='/drive/v3/files'){
   const q=url.searchParams.get('q'), match=q.match(/'([^']+)' in parents/)?.[1]
   const results=listStale?[]:[...files.values()].filter(({meta})=>meta.parents.includes(match)&&q.includes(meta.appProperties.sisproLedger))
    .map(x=>x.meta).sort((a,b)=>b.name.localeCompare(a.name)).slice(0,1)
   return Response.json({files:results})
  }
  const f=files.get(url.pathname.split('/').at(-1))
  return Response.json(f?.data??{}, {status:f?200:404})
 }
 function send(actor,command,headers={}){
  const route=createEndpoint({env,fetcher})
  return new Promise((resolve,reject)=>{
   const resultHeaders={}
   const req={method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer '+actor,...headers},body:command}
   const res={setHeader(k,v){resultHeaders[k]=v},status(code){this.code=code;return this},json(body){resolve({status:this.code,body,headers:resultHeaders})}}
   route(req,res).catch(reject)
  })
 }
 return {send,files,hits,fetcher,env,overrides,setListStale(value){listStale=value}}
}
const action=(actor,op,extra={})=>({action:op,month,scopeVersion:actors[actor].scopeVersion,...extra})
test('endpoint validates authorized cabinet and never persists productivity in Supabase',async()=>{
 const f=fixture();const a='test.actor.one', b='test.actor.three', peer='test.actor.two'
 assert.equal((await f.send(a,{action:'capability'})).status,200)
 assert.equal((await f.send(a,action(a,'list'),{origin:'https://wrong.example.invalid'})).status,403)
 assert.equal((await f.send(a,action(a,'list',{cabinetId:D}))).status,400)
 const made=await f.send(a,action(a,'save',{expected:'0',id:null,row}))
 assert.equal(made.status,200);assert.equal(made.body.rows[0].atividade,row.atividade)
 assert.equal(made.headers['Cache-Control'],'private, no-store')
 assert.equal((await f.send(peer,action(peer,'list'))).body.rows.length,1)
 assert.equal((await f.send(b,action(b,'list'))).body.rows.length,0)
 assert.ok(f.hits.filter(([o])=>o===supabase).every(([,p])=>p.endsWith('sispro_productivity_context')||p.endsWith('sispro_read_workspace')))
 assert.equal(f.files.size,1);assert.equal(f.files.get('fixture-genesis-a').meta.parents[0],'fixture-folder-a')
 assert.ok(!JSON.stringify([...f.files.values()]).includes(row.atividade))
})
test('revision CAS uses same pre-generated Drive ID and 409 instead of overwrite',async()=>{
 const f=fixture(), store=createDriveBookStore({config:alpha,institutionId:A,fetcher:f.fetcher}), scope={institutionId:A,cabinetId:C,month}
 const before=await store.head(scope)
 const results=await Promise.allSettled([store.save(scope,before,[row],false),store.save(scope,before,[{...row,atividade:'Outro'}],false)])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 assert.equal(results.find(r=>r.status==='rejected').reason.status,409)
 const now=await store.head(scope)
 assert.equal(now.revision,before.nextId)
 await store.save(scope,now,now.rows,true)
 f.setListStale(true)
 assert.equal((await store.head(scope)).closed,true)
 assert.equal(f.files.size,2)
})
test('leadership sees totals only; only allowed closing level; revocation and integrity fail closed',async()=>{
 const f=fixture(), a='test.actor.one', peer='test.actor.two', chief='test.actor.chief'
 const list=await f.send(a,action(a,'suggest'))
 assert.equal(list.body[0].data,'2026-12-31')
 const cap=await f.send(a,action(a,'capture',{expected:'0',sourceId:'a'}))
 assert.equal(cap.status,200);assert.equal(cap.body.rows[0].sourceId,'a')
 assert.equal((await f.send(peer,action(peer,'close',{expected:cap.body.revision}))).status,403)
 assert.equal((await f.send(a,action(a,'institution'))).status,403)
 assert.deepEqual((await f.send(chief,action(chief,'institution'))).body,{judicial:1,extrajudicial:0,total:1})
 assert.equal((await f.send(chief,action(chief,'list'))).status,403)
 const closed=await f.send(a,action(a,'close',{expected:cap.body.revision}))
 assert.equal(closed.body.closed,true)
 assert.equal((await f.send(a,action(a,'remove',{expected:closed.body.revision,id:closed.body.rows[0].id}))).status,409)
 f.files.get(closed.body.revision).data.tag='a'.repeat(32)
 assert.equal((await f.send(a,action(a,'list'))).status,503)
 f.overrides[a]={...actors[a],scopeVersion:'changed'}
 assert.equal((await f.send(a,action(a,'list'))).status,409)
})
