import test from 'node:test'
import assert from 'node:assert/strict'
import {readMfaStatus,prepareMfa,verifyMfa,discardMfa} from '../src/services/cloud/mfa.mjs'
const factor='12345678-1234-1234-1234-123456789abc',challenge='12345678-1234-1234-1234-123456789abd'
function mock({enrolled=true,aal2=true}={}){
 const calls=[],client={pendingMfa:null,session:null,clearSavedSession(){},async authorizeSession(s,u){this.session=s;return u},async request(path,opts){
 calls.push({path,opts})
 if(path.endsWith('/user'))return {id:'user',factors:enrolled?[{id:factor,status:'verified',factor_type:'totp'}]:[]}
 if(path.endsWith('/factors'))return {id:factor,totp:{secret:'ABCDEF2345'}}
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
