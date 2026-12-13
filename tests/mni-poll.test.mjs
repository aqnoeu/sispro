import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {makeMniPollHandler} from '../api/mni-poll.js'
import {sealMniCredential} from '../server/mni/vault-crypto.mjs'
import {readSamples} from './mni/generate-read-222-samples.mjs'
const env={MNI_POLL_ENABLED:'approved',MNI_POLL_SCHEDULER_KEY:randomBytes(32).toString('base64url'),
 MNI_VAULT_KEY:randomBytes(32).toString('base64url'),MNI_SUPABASE_URL:'https://example.supabase.co',MNI_SUPABASE_SERVICE_ROLE:'fixture.only.signature'}
const u=(prefix,n)=>prefix+'000000-0000-4000-8500-00000000000'+n
const lane=(n)=>({id:u('17',n),lease:u('18',n),institution:u('19',n),cabinet:null,owner:u('1a',n),degree:'1',court:'TJES',
 operation:'consultarAvisosPendentes',recipient:'00000000000000',login:'fixture-lane-'+n,password:'private-fixture-'+n})
const A=lane(1), B=lane(2), C=lane(3)
env.MNI_VAULT_ENDPOINTS=JSON.stringify([A,B,C].map((l,i)=>({institution:l.institution,court:l.court,degree:l.degree,endpoint:'https://fixture.tjes.jus.br/lane'+i})))
const auth={authorization:'Bearer '+env.MNI_POLL_SCHEDULER_KEY}
const xml=readSamples.replies.find(x=>x.label==='avisos/dois avisos').body
const empty=readSamples.replies.find(x=>x.label==='avisos/lista vazia').body
const scope=l=>({institution:l.institution,cabinet:l.cabinet,owner:l.owner,court:l.court,degree:l.degree,operation:l.operation,recipient:l.recipient,
 sealed:sealMniCredential(l,l,env.MNI_VAULT_KEY)})
const run=(request,change={},config=env)=>{
 const res={setHeader(){},status(code){this.code=code;return this},json(body){return {code:this.code,body}}}
 return makeMniPollHandler({env:config,request})({method:'POST',headers:auth,...change},res)
}
test('o executor não atende navegadores, não aceita escopo externo e nasce desligado',async()=>{
 const never=()=>assert.fail('requisição indevida')
 assert.equal((await run(never,{headers:{...auth,origin:'https://sispro-eight.vercel.app'}})).code,403)
 assert.equal((await run(never,{body:{institution:A.institution}})).code,400)
 assert.equal((await run(never,{}, {...env,MNI_POLL_ENABLED:'off'})).code,403)
 assert.equal((await run(never,{headers:{authorization:'Bearer user.jwt.not.scheduler'}})).code,403)
})
test('uma faixa indisponível não retém a outra e uma autorização revogada não consulta PJe',async()=>{
 const q=[A,B,C],called=[],events=[]
 const result=await run(async(url,r)=>{
  assert.equal(r.redirect,'error')
  if(url.includes('supabase.co')){
   const x=JSON.parse(r.body);assert.equal(r.headers.Authorization,'Bearer fixture.only.signature')
   if(x.action_arg==='claim'){const l=q.shift();return Response.json(l?{id:l.id,lease:l.lease}:null)}
   const l=[A,B,C].find(l=>l.id===x.job_arg);assert.equal(x.lease_arg,l.lease)
   events.push([l.id,x.action_arg])
   if(x.action_arg==='open')return Response.json(l===C?null:scope(l))
   if(l===A){assert.equal(x.action_arg,'retry');return Response.json({recorded:true})}
   assert.equal(l,B);assert.equal(x.action_arg,'finish');assert.equal(x.rows_arg.length,2)
   assert.doesNotMatch(r.body,/private-fixture|fixture-lane|senha|destinatario/)
   return Response.json({added:2})
  }
  called.push(url);assert.match(r.headers.SOAPAction,/consultarAvisosPendentes"$/)
  assert.doesNotMatch(r.body,/consultarProcesso|consultarTeorComunicacao|entregarManifestacaoProcessual/)
  if(url.endsWith('/lane0')){assert.match(r.body,/private-fixture-1/);return new Response(null,{status:503})}
  assert.ok(url.endsWith('/lane1'));assert.match(r.body,/private-fixture-2/);return new Response(xml)
 })
 assert.deepEqual(result,{code:200,body:{processed:1,retry:1,skipped:1}})
 assert.deepEqual(new Set(called),new Set(['https://fixture.tjes.jus.br/lane0','https://fixture.tjes.jus.br/lane1']))
 assert.ok(events.some(e=>e[0]===B.id&&e[1]==='finish'))
 assert.ok(events.some(e=>e[0]===A.id&&e[1]==='retry'))
})
test('lista vazia encerra o lease; revogação durante a consulta não grava o retorno',async()=>{
 let claim=0, finish=false,retry=false
 for(const revoked of [false,true]){
  claim=0;finish=false;retry=false
  const result=await run((url,r)=>{
   if(url.endsWith('/lane0'))return new Response(empty)
   const b=JSON.parse(r.body)
   if(b.action_arg==='claim')return Response.json(claim++===0?{id:A.id,lease:A.lease}:null)
   if(b.action_arg==='open')return Response.json(scope(A))
   if(b.action_arg==='finish'){finish=true;assert.deepEqual(b.rows_arg,[]); return Response.json(revoked?null:{added:0})}
   assert.equal(b.action_arg,'retry');retry=true;return Response.json(null)
  })
  assert.equal(finish,true);assert.equal(retry,revoked)
  assert.deepEqual(result.body,revoked?{processed:0,retry:0,skipped:1}:{processed:1,retry:0,skipped:0})
 }
})
