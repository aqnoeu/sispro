import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrokerClient,createBrokerHandler} from '../server/productivity/drive-token-broker.mjs'
const key='f7'.repeat(32),clientId='fixture.apps.googleusercontent.com',clientSecret='synthetic-only'
const env={PRODUCTIVITY_DRIVE_ENABLED:'approved',SISPRO_DRIVE_BROKER_SECRET:key,GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:clientSecret}
const scope='https://www.googleapis.com/auth/drive.file'
const callback='https://sispro-eight.vercel.app/drive-callback.html'
function setup(fetcher,override={}){
 const invoke=createBrokerHandler({env:{...env,...override},fetcher})
 return async(body,{auth='Bearer '+key,method='POST',contentLength='0'}={})=>{
  let out
  await invoke({method,headers:{authorization:auth,'content-type':'application/json','content-length':contentLength},body},{
   setHeader(){},status(n){this.code=n;return this},
   json(v){out=Response.json(v,{status:this.code})}
  })
  return out
 }
}
test('broker authenticates before config or outbound calls; only returns public ID',async()=>{
 const run=setup(()=>assert.fail('Unexpected outbound call'))
 assert.equal((await run({action:'config'},{auth:'Bearer '+'0'.repeat(64)})).status,403)
 assert.equal((await run({action:'config'},{method:'GET'})).status,405)
 assert.equal((await run({action:'config'},{contentLength:'10001'})).status,413)
 assert.equal((await setup(()=>assert.fail(),{PRODUCTIVITY_DRIVE_ENABLED:'off'})({action:'config'})).status,403)
 assert.deepEqual(await (await run({action:'config'})).json(),{clientId})
 assert.equal((await run({action:'authorization_code',code:'x',verifier:'v'.repeat(43),redirect_uri:'https://elsewhere.invalid'})).status,400)
 assert.equal((await run({action:'refresh_token',refreshToken:'x',url:'https://elsewhere.invalid'})).status,400)
 assert.equal((await run({action:'authorization_code',code:'x',verifier:'bad'})).status,400)
})
test('Edge broker client uses fixed origin and broker only exchanges approved callback and Google provider',async()=>{
 const seen=[]
 const run=setup(async(url,opts)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(opts.redirect,'error')
  assert.equal(opts.body.get('client_secret'),clientSecret);assert.equal(opts.body.get('client_id'),clientId)
  const grant=opts.body.get('grant_type');seen.push(grant)
  if(grant==='authorization_code'){
   assert.equal(opts.body.get('redirect_uri'),callback);assert.equal(opts.body.get('code_verifier'),'v'.repeat(64))
  }else{
   assert.equal(opts.body.get('redirect_uri'),null);assert.equal(opts.body.get('refresh_token'),'fake-refresh')
  }
  return Response.json({access_token:'fake-access',token_type:'Bearer',refresh_token:'fake-refresh',scope,provider_metadata:'not forwarded'})
 })
 const client=createBrokerClient({read:async()=>({secret:key,enabled:true}),fetcher:async(url,opts)=>{
  assert.equal(url,'https://sispro-eight.vercel.app/api/drive-token-broker');assert.equal(opts.redirect,'error')
  return run(opts.body,{auth:opts.headers.Authorization})
 }})
 assert.equal(await client.clientId(),clientId)
 await assert.rejects(client.exchange({grant_type:'authorization_code',redirect_uri:'https://other.invalid'}))
 const details=await client.exchange({grant_type:'authorization_code',redirect_uri:callback,code:'fake-code',code_verifier:'v'.repeat(64)})
 assert.deepEqual(details,{access_token:'fake-access',token_type:'Bearer',scope,refresh_token:'fake-refresh'})
 assert.equal((await client.exchange({grant_type:'refresh_token',refresh_token:'fake-refresh'})).access_token,'fake-access')
 assert.deepEqual(seen,['authorization_code','refresh_token'])
})
test('disabled Vault and bad provider responses fail closed and do not echo input',async()=>{
 const client=createBrokerClient({read:async()=>({secret:key,enabled:false}),fetcher:()=>assert.fail()})
 await assert.rejects(client.clientId(),{status:503})
 const run=setup(async()=>Response.json({access_token:'test',token_type:'Bearer',scope:'not-drive'}))
 const result=await run({action:'refresh_token',refreshToken:'fake-unshared'})
 assert.equal(result.status,503);assert.doesNotMatch(await result.text(),/fake-unshared|not-drive/)
})

test('production entry resolves cabinet before Vault and never falls back to Edge OAuth keys',async()=>{
 const {createEndpoint}=await import('../server/productivity/endpoint.mjs')
 const url='https://fixture.supabase.co', origin='https://sispro-eight.vercel.app'
 const institutionId='10000000-0000-4000-8000-000000000001'
 const uid='20000000-0000-4000-8000-000000000001'
 const hit=[]
 const route=createEndpoint({useBroker:true,env:{PRODUCTIVITY_DRIVE_ENABLED:'approved',
 PRODUCTIVITY_SUPABASE_URL:url,PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
 SUPABASE_SERVICE_ROLE_KEY:'local-fixture-only',SISPRO_DRIVE_OAUTH_CLIENT_ID:clientId,SISPRO_DRIVE_OAUTH_CLIENT_SECRET:clientSecret},
 fetcher:async(url,opts)=>{
  const action=url.split('/').at(-1);hit.push(action)
  if(action==='sispro_productivity_context'){
   if(opts.headers.Authorization==='Bearer test.bad.jwt')return Response.json({}, {status:403})
   return Response.json({uid,institutionId,cabinetId:null,level:3,activeCabinets:[],
    driveAdmin:true,institutionReports:true,testInstitution:opts.headers.Authorization==='Bearer test.demo.jwt',scopeVersion:'test-version'})
  }
  if(action==='sispro_drive_broker_config'){
   assert.equal(opts.headers.Authorization,'Bearer local-fixture-only')
   return Response.json({enabled:false,secret:key})
  }
  assert.fail('Unexpected request '+action)
 }})
 const go=async(token,action='drive-start')=>{
  const res={setHeader(){},status(n){this.code=n;return this},json(){return this.code}}
  return route({method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer '+token},
   body:{action}},res)
 }
 assert.equal(await go('test.bad.jwt'),403)
 assert.deepEqual(hit,['sispro_productivity_context'])
 assert.equal(await go('test.good.jwt'),403)
 assert.deepEqual(hit,['sispro_productivity_context','sispro_productivity_context','sispro_drive_broker_config'])
 hit.length=0
 assert.equal(await go('test.good.jwt','capability'),200)
 assert.deepEqual(hit,['sispro_productivity_context'])
 hit.length=0
 assert.equal(await go('test.demo.jwt','capability'),200)
 assert.equal(await go('test.demo.jwt','drive-start'),403)
 assert.equal(await go('test.demo.jwt','institution'),403)
 assert.deepEqual(hit,['sispro_productivity_context','sispro_productivity_context','sispro_drive_broker_config','sispro_productivity_context','sispro_drive_broker_config'])
})
