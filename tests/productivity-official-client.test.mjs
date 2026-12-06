import test from 'node:test'
import assert from 'node:assert/strict'
import {CloudClient} from '../src/services/cloud/client.js'
const capability={available:true,canAccessCabinet:true,institutionReports:false,scopeVersion:'trusted-fixture'}
const options={url:'https://fixture.supabase.co',key:'sb_publishable_fixture',productivityEnabled:true}
function setup(fetcher,cap=capability,mode='standard'){
 const client=new CloudClient({...options,fetcher})
 client.session={mode,user:{productivity:cap},token:'fake',uid:'user',expires:Date.now()+30000}
 return client
}
test('official productivity attaches current authorized context to every operation',async()=>{
 const client=setup(async(url,init)=>{
  assert.match(url,/sispro_productivity_official$/)
  assert.deepEqual(JSON.parse(init.body),{action_arg:'save',month_arg:'2026-12',payload:{expected:'0',scopeVersion:'trusted-fixture'}})
  return Response.json({revision:'next',rows:[]})
 })
 assert.equal((await client.productivity({action:'save',month:'2026-12',expected:'0',scopeVersion:'forged'})).revision,'next')
})
test('official productivity does not call transport for disabled or unprivileged use',async()=>{
 const noNetwork=()=>assert.fail('Unexpected call')
 await assert.rejects(setup(noNetwork,null).productivity({action:'list'}),{status:403})
 await assert.rejects(setup(noNetwork,capability,'pgm').productivity({action:'list'}),{status:403})
 await assert.rejects(setup(noNetwork).productivity({action:'institution'}),{status:403})
 const c=setup(noNetwork);c.productivityEnabled=false
 assert.equal(await c.readProductivityCapability('fake'),null)
 await assert.rejects(c.productivity({action:'list'}),{status:403})
})
test('unavailable feature does not revoke authenticated session',async()=>{
 const c=setup(async()=>Response.json({code:'42501'},{status:403}))
 assert.equal(await c.readProductivityCapability('fake'),null)
 assert.equal(c.session.uid,'user')
})
