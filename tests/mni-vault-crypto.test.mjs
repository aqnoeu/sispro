import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import {sealMniCredential,openMniCredential} from '../server/mni/vault-crypto.mjs'
const scope={institution:'10000000-0000-4000-8500-000000000001',cabinet:'30000000-0000-4000-8500-000000000001',
 owner:'00000000-0000-4000-8500-000000000001',court:'TJES',degree:'1',operation:'consultarAvisosPendentes'}
const input={login:'fixture-mni-person',password:'credential-used-only-in-test'}
const key=randomBytes(32).toString('base64url')
test('cofre MNI não contém dados em claro e cada gravação usa nonce próprio',()=>{
 const one=sealMniCredential(scope,input,key),two=sealMniCredential(scope,input,key)
 assert.notEqual(one,two);assert.ok(!one.includes(input.login)&&!one.includes(input.password))
 assert.deepEqual(openMniCredential(scope,one,key),input)
 assert.deepEqual(openMniCredential({...scope,cabinet:null},sealMniCredential({...scope,cabinet:null},input,key),key),input)
})
test('cofre MNI rejeita cópia para outra instituição, gabinete, titular, grau ou operação',()=>{
 const sealed=sealMniCredential(scope,input,key)
 for(const target of [{institution:'10000000-0000-4000-8500-000000000002'},{cabinet:null},
  {owner:'00000000-0000-4000-8500-000000000002'},{degree:'2'},{operation:'consultarTeorComunicacao'}]){
  assert.throws(()=>openMniCredential({...scope,...target},sealed,key),/could not be opened/)
 }
 const corrupt=sealed.split('.');corrupt[3]=(corrupt[3][0]==='A'?'B':'A')+corrupt[3].slice(1)
 assert.throws(()=>openMniCredential(scope,corrupt.join('.'),key))
 assert.throws(()=>openMniCredential(scope,sealed,randomBytes(32).toString('base64url')))
})
