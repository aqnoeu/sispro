import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {makeMniConnectionHandler} from '../api/mni-conexao.js'
import {openMniCredential} from '../server/mni/vault-crypto.mjs'
import {readSamples} from './mni/generate-read-222-samples.mjs'
const scope={institution:'10000000-0000-4000-8500-000000000001',cabinet:'30000000-0000-4000-8500-000000000001',
 owner:'00000000-0000-4000-8500-000000000001',member:'60000000-0000-4000-8500-000000000001',role:'70000000-0000-4000-8500-000000000001'}
const session='40000000-0000-4000-8500-000000000001'
const env={MNI_VAULT_ENABLED:'approved',MNI_VAULT_KEY:randomBytes(32).toString('base64url'),
 MNI_SUPABASE_URL:'https://example.supabase.co',MNI_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',MNI_SUPABASE_SERVICE_ROLE:'foo.bar.baz',
 MNI_VAULT_ENDPOINTS:JSON.stringify([{institution:scope.institution,court:'TJES',degree:'1',endpoint:'https://fixture.tjes.jus.br/ws'}])}
const headers={origin:'https://sispro-eight.vercel.app','content-type':'application/json',
 authorization:'Bearer fixture.'+Buffer.from(JSON.stringify({sub:scope.owner,session_id:session,aal:'aal2'})).toString('base64url')+'.fixture'}
const empty={revision:null,verifiedAt:null}
const saved={revision:'20000000-0000-4000-8500-000000000001',verifiedAt:'2026-12-13T02:00:00Z'}
const body={mode:'standard',action:'connect',court:'TJES',degree:'1',revision:null,login:'fixture-individual',password:'fictitious-login-only'}
const emptyXml=readSamples.replies.find(x=>x.label==='avisos/lista vazia').body
const sampleXml=readSamples.replies.find(x=>x.label==='avisos/dois avisos').body
const deniedXml=emptyXml.replace('>true<','>false<')
function simulate(request,input=body,config=env){
 const res={setHeader(){},status(c){this.code=c;return this},json(body){return {code:this.code,body}}}
 return makeMniConnectionHandler({env:config,request})({method:'POST',headers,body:input},res)
}
test('Conectar ao PJe: só valida lista, cifra a credencial e retorna estado mínimo',async()=>{
 for(const xml of [emptyXml,sampleXml]){
  const ordered=[]
  const result=await simulate(async(url,r)=>{
   assert.equal(r.redirect,'error')
   if(url.endsWith('/sispro_mni_vault_status_v1')){
    assert.equal(r.headers.Authorization,headers.authorization)
    assert.deepEqual(JSON.parse(r.body),{mode_arg:'standard',degree_arg:'1'})
    ordered.push('status');return Response.json({...empty,scope})
   }
   if(url=== 'https://fixture.tjes.jus.br/ws'){
    assert.equal(r.headers.Authorization,undefined)
    assert.match(r.headers.SOAPAction,/consultarAvisosPendentes"$/)
    assert.doesNotMatch(r.body,/consultarTeorComunicacao|consultarProcesso|entregarManifestacaoProcessual/)
    ordered.push('soap');return new Response(xml)
   }
   assert.match(url,/sispro_mni_vault_write_v1$/);assert.equal(r.headers.Authorization,'Bearer foo.bar.baz')
   const x=JSON.parse(r.body);assert.deepEqual(x.scope_arg,scope)
   assert.equal(x.actor_arg,scope.owner);assert.equal(x.session_arg,session);assert.equal(x.aal_arg,'aal2')
   ordered.push(x.action_arg)
   if(x.action_arg==='reserve')return Response.json({reserved:true})
   assert.equal(x.action_arg,'save')
   assert.doesNotMatch(r.body,/fixture-individual|fictitious-login-only|EXEMPLO FICTÍCIO/)
   assert.deepEqual(openMniCredential({...scope,court:'TJES',degree:'1',operation:'consultarAvisosPendentes'},x.sealed_arg,env.MNI_VAULT_KEY),
    {login:body.login,password:body.password})
   return Response.json(saved)
  })
  assert.deepEqual(ordered,['status','reserve','soap','save'])
  assert.deepEqual(result,{code:200,body:{connected:true,...saved}})
 }
})
test('conexão recusada, limitada, sem sessão ou sem escopo não salva nem expõe credencial',async()=>{
 const never=()=>assert.fail('chamada inesperada')
 assert.equal((await simulate(never,body,{...env,MNI_VAULT_ENABLED:'off'})).code,403)
 assert.equal((await simulate(never,{...body,endpoint:'https://example.invalid'})).code,400)
 assert.equal((await simulate(()=>Response.json({},{status:403}))).code,403)
 let reached=0
 const result=await simulate((url,r)=>{
  if(url.endsWith('sispro_mni_vault_status_v1'))return Response.json({...empty,scope})
  if(url.endsWith('sispro_mni_vault_write_v1')){assert.equal(JSON.parse(r.body).action_arg,'reserve');return Response.json({reserved:true})}
  reached++;return new Response(deniedXml)
 })
 assert.equal(reached,1);assert.equal(result.code,422)
 assert.doesNotMatch(JSON.stringify(result),/fixture-individual|fictitious-login-only/)
 assert.equal((await simulate((url,r)=>{
  if(url.endsWith('sispro_mni_vault_status_v1'))return Response.json({...empty,scope})
  if(url.endsWith('sispro_mni_vault_write_v1'))return Response.json({reserved:false})
  assert.fail('não deve acionar o PJe')
 })).code,429)
})
test('status e revogação não chamam o tribunal; revisão obsoleta não opera',async()=>{
 const req=(url,r)=>{
  if(url.endsWith('sispro_mni_vault_status_v1'))return Response.json({...saved,scope})
  assert.match(url,/sispro_mni_vault_write_v1$/)
  const x=JSON.parse(r.body)
  assert.equal(x.action_arg,'revoke');assert.equal(x.revision_arg,saved.revision);assert.equal(x.sealed_arg,null)
  return Response.json(empty)
 }
 const start={mode:'standard',court:'TJES',degree:'1'}
 assert.deepEqual(await simulate(req,{...start,action:'status'}),{code:200,body:{connected:true,...saved}})
 assert.deepEqual(await simulate(req,{...start,action:'revoke',revision:saved.revision}),{code:200,body:{connected:false,...empty}})
 assert.equal((await simulate(req,{...start,action:'revoke',revision:session})).code,409)
})
