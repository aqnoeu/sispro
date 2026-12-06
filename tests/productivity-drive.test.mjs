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
const connection=(suffix)=>({ready:true,established:true,refreshToken:'existing-token-'+suffix,integrityKey:suffix.repeat(64),folderId:'fixture-folder-'+suffix,registryGenesisId:'fixture-registry-'+suffix,accountTag:'fixture-account-'+suffix})
const actors={
 ['test.actor.one']:{uid:U,institutionId:A,cabinetId:C,level:3,testInstitution:false,institutionReports:false,driveAdmin:false,activeCabinets:[],scopeVersion:'scope-actor-one'},
 ['test.actor.two']:{uid:X,institutionId:A,cabinetId:C,level:2,testInstitution:false,institutionReports:false,driveAdmin:false,activeCabinets:[],scopeVersion:'scope-actor-two'},
 ['test.actor.three']:{uid:X,institutionId:B,cabinetId:D,level:3,testInstitution:false,institutionReports:false,driveAdmin:false,activeCabinets:[],scopeVersion:'scope-actor-three'},
 ['test.actor.sibling']:{uid:X,institutionId:A,cabinetId:D,level:3,testInstitution:false,institutionReports:false,driveAdmin:false,activeCabinets:[],scopeVersion:'scope-sibling'},
 ['test.actor.chief']:{uid:X,institutionId:A,cabinetId:null,level:3,testInstitution:false,institutionReports:true,driveAdmin:true,activeCabinets:[C,D],scopeVersion:'scope-chief'}
}
function fixture(){
 const files=new Map(),hits=[],vaults=new Map([[A,{revision:1,value:connection('a')}],[B,{revision:1,value:connection('b')}]])
 const overrides={};let next=0,listStale=false, legacyRevision=1, legacyIdentity='fake-google-account'
 const env={PRODUCTIVITY_DRIVE_ENABLED:'approved',PRODUCTIVITY_ORIGIN:origin,PRODUCTIVITY_SUPABASE_URL:supabase,
 PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-only',SISPRO_DRIVE_OAUTH_CLIENT_ID:'fixture.apps.googleusercontent.com',SISPRO_DRIVE_OAUTH_CLIENT_SECRET:'fixture-existing-app-secret'}
 async function fetcher(input,o){
  const url=new URL(input);hits.push([url.origin,url.pathname,o.method??'GET'])
  if(url.origin===supabase){
   const actor=o.headers.Authorization?.slice(7)
   if(url.pathname.endsWith('/sispro_productivity_context_for_mode')){
    assert.deepEqual(JSON.parse(o.body),{target_mode:'pgm'});
    const c=overrides[actor];return Response.json(c&&actor==='test.actor.one'?c:{},{status:c&&actor==='test.actor.one'?200:403})
   }
   if(url.pathname.endsWith('/sispro_productivity_legacy_drive')){
    assert.equal(actor,'fixture-service-only');assert.deepEqual(JSON.parse(o.body),{target_institution:A})
    return Response.json({ownerId:U,revision:legacyRevision,value:{client_id:'existing.apps.googleusercontent.com',client_secret:'legacy-fixture-secret',refresh_token:'legacy-fixture-refresh'}})
   }
   if(url.pathname.endsWith('/sispro_productivity_context'))return Response.json(overrides[actor]??actors[actor]??{}, {status:overrides[actor]===false||!actors[actor]?403:200})
   if(url.pathname.endsWith('/sispro_institution_drive_read')||url.pathname.endsWith('/sispro_institution_drive_write')){
    assert.equal(actor,'fixture-service-only')
    const body=JSON.parse(o.body), current=vaults.get(body.target_institution)??null
    if(url.pathname.endsWith('_read'))return Response.json(current)
    if(body.expected_revision!==(current?.revision??null))return Response.json({}, {status:409})
    assert.ok(!JSON.stringify(body).includes(row.atividade))
    const revision=(current?.revision??0)+1
    vaults.set(body.target_institution,{revision,value:structuredClone(body.new_value)})
    return Response.json(revision)
   }
   if(url.pathname.endsWith('/sispro_read_workspace'))return Response.json({data:{prazos:{
    a:{processo:'QA-minuta',item:'Parecer sintético',parte:'Sintética',minuta:{status:'concluida',atualizadoEm:'2027-01-01T01:00:00.000Z'}},
    other:{processo:'ignorar',item:'Minuta em aberto',minuta:{status:'rascunho',atualizadoEm:'2026-12-06T12:00:00.000Z'}}
   }}})
   assert.fail('Supabase received something other than authorized reads')
  }
  if(url.origin==='https://oauth2.googleapis.com')return Response.json({token_type:'Bearer',access_token:'opaque-fixture-token',scope:'https://www.googleapis.com/auth/drive.file',refresh_token:'fictional-new-token'})
  assert.equal(url.origin,'https://www.googleapis.com')
  if(url.pathname.endsWith('/generateIds'))return Response.json({ids:Array.from({length:Number(url.searchParams.get('count')??1)},()=> 'fixture-next-'+String(++next).padStart(6,'0'))})
  if(url.pathname.endsWith('/about'))return Response.json({user:{permissionId:legacyIdentity,emailAddress:'institucional@example.invalid'}})
  if(url.pathname==='/drive/v3/files'&&o.method==='POST'){
   const meta=JSON.parse(o.body);if(files.has(meta.id))return Response.json({}, {status:409})
   files.set(meta.id,{meta,data:{}});return Response.json({id:meta.id})
  }
  if(url.pathname.startsWith('/upload/')){
   const parts=o.body.split('\r\n')
   const meta=JSON.parse(parts[3]),data=JSON.parse(parts[7])
   assert.match(o.headers['Content-Type'],/^multipart\/related/)
   if(files.has(meta.id))return Response.json({}, {status:409})
   files.set(meta.id,{meta,data});return Response.json({id:meta.id})
  }
  if(url.pathname==='/drive/v3/files'){
   const q=url.searchParams.get('q'), match=q.match(/'([^']+)' in parents/)?.[1]
   const results=listStale?[]:[...files.values()].filter(({meta})=>meta.parents?.includes(match)&&q.includes(meta.appProperties.sisproLedger))
    .map(x=>x.meta).sort((a,b)=>b.name.localeCompare(a.name)).slice(0,1)
   return Response.json({files:results})
  }
  const f=files.get(url.pathname.split('/').at(-1))
  return Response.json((url.searchParams.get('alt')==='media'?f?.data:f?.meta)??{}, {status:f?200:404})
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
 return {send,files,hits,fetcher,env,overrides,vaults,rotateLegacy(account){legacyRevision++;legacyIdentity=account},setListStale(value){listStale=value}}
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
 assert.ok(f.hits.filter(([o])=>o===supabase).every(([,p])=>p.endsWith('sispro_productivity_context')||p.endsWith('sispro_read_workspace')||p.endsWith('sispro_institution_drive_read')))
 assert.equal(f.files.size,2);assert.equal(f.files.get(made.body.revision).meta.parents[0],'fixture-folder-a')
 assert.equal((await f.send('test.actor.sibling',action('test.actor.sibling','list'))).body.rows.length,0)
 assert.ok(!JSON.stringify([...f.files.values()]).includes(row.atividade))
})
test('revision CAS uses same pre-generated Drive ID and 409 instead of overwrite',async()=>{
 const f=fixture(), store=createDriveBookStore({config:alpha,institutionId:A,fetcher:f.fetcher,accessToken:async()=> 'fixture'}), scope={institutionId:A,cabinetId:C,month}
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

test('chief connects existing OAuth client via PKCE without creating any ledger in Supabase',async()=>{
 const f=fixture(), chief='test.actor.chief', peer='test.actor.two'
 f.vaults.delete(A)
 assert.equal((await f.send(peer,{action:'drive-start'})).status,403)
 assert.equal((await f.send(chief,{action:'capability'})).status,200)
 assert.equal((await f.send(chief,action(chief,'institution'))).status,403)
 const start=await f.send(chief,{action:'drive-start'})
 assert.equal(start.status,200)
 const link=new URL(start.body.url)
 assert.equal(link.origin,'https://accounts.google.com')
 assert.equal(link.searchParams.get('client_id'),'fixture.apps.googleusercontent.com')
 assert.equal(link.searchParams.get('redirect_uri'),origin+'/drive-callback.html')
 assert.equal(link.searchParams.get('code_challenge_method'),'S256')
 const fields={action:'drive-complete',code:'fixture-code',state:start.body.state}
 assert.equal((await f.send(peer,fields)).status,403)
 assert.equal((await f.send(chief,{...fields,state:'bad-state'})).status,400)
 const completed=await f.send(chief,fields)
 assert.equal(completed.status,200);assert.equal(completed.body.connected,true);assert.equal(completed.body.account,'institucional@example.invalid')
 assert.equal((await f.send(chief,fields)).status,400)
 assert.equal((await f.send(chief,{action:'drive-check'})).status,200)
 const folder=f.vaults.get(A).value.folderId
 const output=await f.send(chief,{action:'drive-disconnect'})
 assert.equal(output.body.connected,false);assert.ok(f.files.has(folder));assert.equal(f.vaults.get(A).value.refreshToken,undefined)
 assert.equal(f.vaults.get(B).value.refreshToken,connection('b').refreshToken)
})
test('revocation and institution switch invalidate old cabinet context and fail closed',async()=>{
 const f=fixture(), actor='test.actor.one'
 f.overrides[actor]=false
 assert.equal((await f.send(actor,action(actor,'list'))).status,403)
 f.overrides[actor]={...actors['test.actor.three'],uid:U,scopeVersion:'scope-after-switch'}
 assert.equal((await f.send(actor,action(actor,'list'))).status,409)
 const allowed=await f.send(actor,{...action(actor,'list'),scopeVersion:'scope-after-switch'})
 assert.equal(allowed.status,200);assert.deepEqual(allowed.body.rows,[])
})
test('automatic registry reserves a single genesis for concurrent first saves with the same scope',async()=>{
 const f=fixture(),a='test.actor.one',b='test.actor.two'
 const results=await Promise.all([f.send(a,action(a,'save',{expected:'0',id:null,row})),
 f.send(b,action(b,'save',{expected:'0',id:null,row:{...row,atividade:'Outra'}}))])
 assert.equal(results.filter(r=>r.status===200).length,1)
 assert.equal(results.filter(r=>r.status===409).length,1)
 assert.equal(f.files.size,2)
})

test('bound Proc. de Teste reuses existing Drive; same cabinet shares durable book; other cabinet cannot read it', async()=>{
 const f=fixture(),owner='test.actor.one',member='test.actor.two',sibling='test.actor.sibling'
 for(const a of [owner,member,sibling])f.overrides[a]={...actors[a],testInstitution:true}
 f.vaults.delete(A)
 assert.equal((await f.send(member,{action:'capability',mode:'pgm'})).status,403)
 assert.equal((await f.send(owner,{action:'capability',mode:'pgm'})).status,200)
 assert.equal(f.files.size,0)
 assert.equal((await f.send(owner,action(owner,'save',{mode:'pgm',expected:'0',id:null,row}))).status,200)
 assert.equal((await f.send(member,action(member,'list',{mode:'standard'}))).body.rows[0].atividade,row.atividade)
 assert.deepEqual((await f.send(sibling,action(sibling,'list',{mode:'standard'}))).body.rows,[])
 const stored=JSON.stringify(f.vaults.get(A))
 assert.doesNotMatch(stored,/legacy-fixture|Manifestação/)
 f.rotateLegacy('different-google-account')
 assert.equal((await f.send(member,action(member,'list',{mode:'standard'}))).status,409)
})
