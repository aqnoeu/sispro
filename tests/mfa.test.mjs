import test from 'node:test'
import assert from 'node:assert/strict'
import {CloudClient} from '../src/services/cloud/client.js'
import {readMfaStatus,prepareMfa,verifyMfa,discardMfa} from '../src/services/cloud/mfa.mjs'
const factor='12345678-1234-1234-1234-123456789abc',challenge='12345678-1234-1234-1234-123456789abd'
function mock({enrolled=true,aal2=true,qrCode=null}={}){
 const calls=[],client={pendingMfa:null,session:null,clearSavedSession(){},async authorizeSession(s,u){this.session=s;return u},async request(path,opts){
 calls.push({path,opts})
 if(path.endsWith('/user'))return {id:'user',factors:enrolled?[{id:factor,status:'verified',factor_type:'totp'}]:[]}
 if(path.endsWith('/factors'))return {id:factor,totp:{secret:'ABCDEF2345',qr_code:qrCode}}
 if(path.endsWith('/challenge'))return {id:challenge}
 if(path.endsWith('/verify'))return {access_token:'verified',expires_in:60}
 if(path.endsWith('/sispro_mfa_status'))return {required:true,aal2:opts.token==='verified'&&aal2}
 return null
 }}
 return {client,calls,s:{token:'initial',uid:'user',expires:Date.now()+60000}}
}
test('existing factor does not authorize until AAL2, OTP sent only to auth',async()=>{
 const {client,calls,s}=mock();await prepareMfa(client,s);assert.equal(client.session,null)
 assert.equal(client.pendingMfa.view.secret,null)
 await assert.rejects(verifyMfa(client,'123',factor))
 await verifyMfa(client,'123456',factor);assert.equal(client.session.token,'verified');assert.equal(client.pendingMfa,null)
 assert.deepEqual(calls.find(c=>c.path.endsWith('/verify')).opts.body,{challenge_id:challenge,code:'123456'})
})
test('new factor secret is transient; cancelling discards session',async()=>{
 const {client,s,calls}=mock({enrolled:false});await prepareMfa(client,s)
 assert.equal(client.pendingMfa.view.secret,'ABCDEF2345');assert.equal(client.session,null)
 await discardMfa(client);assert.equal(client.pendingMfa,null);assert.ok(calls.some(c=>c.path.includes('/logout')))
})
test('verification response without AAL2 is rejected',async()=>{
 const {client,s}=mock({aal2:false});await prepareMfa(client,s)
 await assert.rejects(verifyMfa(client,'123456',factor));assert.equal(client.session,null);assert.equal(client.pendingMfa,null)
})
test('invalid status cannot fail open',async()=>{await assert.rejects(readMfaStatus({request:async()=>({required:false})},'initial'))})

function restoringClient({policy,mfaEnabled=true,statusCode=200}={}){
 const saved=new Map(), paths=[]
 const storage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)}
 const client=new CloudClient({url:'https://fixture.supabase.co',key:'sb_publishable_fixture',storage,mfaEnabled,
  fetcher:async url=>{
   const path=new URL(url).pathname
   paths.push(path)
   if(path==='/auth/v1/user')return Response.json({id:'ceo',email:'ceo@example.test'})
   if(path==='/rest/v1/rpc/sispro_mfa_status')return Response.json(policy??{},{status:statusCode})
   if(path==='/rest/v1/sispro_profiles')return Response.json([{user_id:'ceo',display_name:'CEO',role:'admin',active:true,platform_role:'ceo'}])
   if(path==='/rest/v1/sispro_test_pgm_workspaces')return Response.json([])
   throw new Error('Unexpected request '+path)
  }})
 storage.setItem(client.storageKey,JSON.stringify({token:'saved-token',uid:'ceo',expires:Date.now()+60000,mode:'ceo'}))
 return {client,paths,saved}
}
const authAndStatus=['/auth/v1/user','/rest/v1/rpc/sispro_mfa_status']

test('a saved session that now requires MFA goes back to login without reading the profile or enrolling',async()=>{
 const {client,paths,saved}=restoringClient({policy:{required:true,aal2:false}})
 assert.equal(await client.restoreSession(),null)
 assert.equal(client.session,null)
 assert.equal(client.pendingMfa,null)
 assert.equal(saved.size,0)
 assert.deepEqual(paths,authAndStatus)
})

test('a malformed policy response never restores the profile',async()=>{
 const {client,paths,saved}=restoringClient({policy:{required:false}})
 assert.equal(await client.restoreSession(),null)
 assert.equal(saved.size,0)
 assert.deepEqual(paths,authAndStatus)
})

test('a temporary status service failure does not restore the session and preserves retry',async()=>{
 const {client,paths,saved}=restoringClient({statusCode:503})
 await assert.rejects(client.restoreSession(),{status:503})
 assert.equal(client.session,null)
 assert.equal(saved.size,1)
 assert.deepEqual(paths,authAndStatus)
})

test('MFA-confirmed sessions and accounts with optional MFA still restore',async()=>{
 for(const policy of [{required:true,aal2:true},{required:false,aal2:false}]){
  const {client,paths}=restoringClient({policy})
  assert.equal((await client.restoreSession()).role,'CEO')
  assert.deepEqual(paths,[...authAndStatus,'/rest/v1/sispro_profiles','/rest/v1/sispro_test_pgm_workspaces'])
 }
})

test('the unactivated feature does not call the new RPC when restoring',async()=>{
 const {client,paths}=restoringClient({mfaEnabled:false})
 assert.equal((await client.restoreSession()).role,'CEO')
 assert.deepEqual(paths,['/auth/v1/user','/rest/v1/sispro_profiles','/rest/v1/sispro_test_pgm_workspaces'])
})

test('provider SVG prologue is dropped and remote QR URLs are not accepted',async()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><rect width="3" height="3"/></svg>'
 const local=mock({enrolled:false,qrCode:'<?xml version="1.0"?>\n<!-- provider metadata -->\n'+svg})
 const view=await prepareMfa(local.client,local.s)
 assert.equal(decodeURIComponent(view.qr.split(',')[1]),svg)
 const remote=mock({enrolled:false,qrCode:'https://example.invalid/qr'})
 assert.equal((await prepareMfa(remote.client,remote.s)).qr,null)
})
