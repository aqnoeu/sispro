import test from 'node:test'
import assert from 'node:assert/strict'
import {createDocumentsEndpoint} from '../server/drive-documents/endpoint.mjs'
import {createFiles} from '../supabase/functions/sispro-drive-test/files.mjs'
const institutionId='10000000-0000-4000-8000-000000000001',cabinetId='20000000-0000-4000-8000-000000000001',otherCabinet='20000000-0000-4000-8000-000000000002',uid='30000000-0000-4000-8000-000000000001'
const incoming='https://fixture.supabase.co',origin='https://sispro-eight.vercel.app',key='0'.repeat(64)
function mock({differentCabinet=false,process=true,level=2}={}){
 const seen=[],levels={autos:level,processos:level},files=[]
 const route=createDocumentsEndpoint({env:{SUPABASE_URL:incoming,SUPABASE_ANON_KEY:'public-fixture',SUPABASE_SERVICE_ROLE_KEY:'service-fixture'},
  Provider:({partition})=>({list(){files.push(partition);return []}}),
  fetcher:async(url,opts)=>{
   const name=new URL(url).pathname.split('/').at(-1); seen.push(name)
   if(name==='sispro_institutional_context'){assert.deepEqual(JSON.parse(opts.body),{target_mode:'standard'});return Response.json({institutionId,cabinetId,levels})}
   if(name==='sispro_productivity_context')return Response.json({uid,institutionId,cabinetId:differentCabinet?otherCabinet:cabinetId,scopeVersion:'fixture-scope',testInstitution:false})
   if(name==='sispro_read_workspace')return Response.json({data:{processos:process?{ours:{numero:'123-fictício'}}:{}},levels})
   assert.match(opts.headers.Authorization,/Bearer (service-fixture|0{64})/)
   if(name==='sispro_drive_broker_config')return Response.json({enabled:true,secret:key})
   if(name==='sispro_institution_drive_read')return Response.json({revision:1,value:{ready:true,refreshToken:'fake-token'}})
   if(name==='drive-token-broker')return Response.json({access_token:'fake-access',token_type:'Bearer'})
   assert.fail('Unexpected provider argument '+name)
  }})
 const go=(data)=>route(new Request('https://edge.example.invalid',{method:'POST',
  headers:{'Content-Type':'application/json',Authorization:'Bearer aaa.bbb.ccc',Origin:origin},body:JSON.stringify(data)}))
 return {go,seen,files}
}
test('cross-cabinet and missing process fail before connection lookup or Google contact',async()=>{
 for(const options of [{differentCabinet:true},{process:false},{level:0}]){
  const {go,seen,files}=mock(options)
  assert.equal((await go({action:'files-list',processId:'ours'})).status,403)
  assert.equal(seen.some(k=>k.includes('drive')),false);assert.deepEqual(files,[])
 }
})
test('read-only cabinet can list but cannot initiate an upload',async()=>{
 const {go,seen,files}=mock({level:1})
 assert.equal((await go({action:'files-upload-start',processId:'ours'})).status,403)
 assert.equal(seen.some(k=>k.includes('drive')),false)
 assert.equal((await go({action:'files-list',processId:'ours'})).status,200)
 assert.match(files[0],/^[a-f0-9]{64}$/)
 assert.equal((await go({action:'files-read',processId:'other',fileId:'drive:private'})).status,403)
})
test('Google listing scope never accepts or downloads a foreign partition row', async()=>{
 const partition='f'.repeat(64),other='e'.repeat(64),seen=[]
 const files=createFiles({token:'fake',userId:'fixture',processId:'ours',partition,numero:'123',
  fetcher:async u=>{
   const url=new URL(u); seen.push(url)
   const q=url.searchParams.get('q');assert.match(q,new RegExp(partition))
   return Response.json({files:[
    {id:'allowed',name:'Sintético',appProperties:{sisproInstitutionScope:partition}},
    {id:'other',name:'Sem acesso',appProperties:{sisproInstitutionScope:other}}
   ]})
  }})
 assert.deepEqual((await files.list()).map(f=>f.id),['drive:allowed'])
 await assert.rejects(files.read('drive:other'))
 assert.ok(seen.every(u=>u.pathname==='/drive/v3/files'))
})
