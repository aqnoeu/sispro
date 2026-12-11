import test from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { OPS } from '../src/utils/mniContract222.mjs'
import { parseRead222 } from '../src/utils/mniReadClient222.mjs'
import { projectPendingNotices, syncPendingNotices } from '../server/mni/notices.mjs'
import { makeMniNoticeHandler } from '../api/mni-avisos.js'
import { readSamples } from './mni/generate-read-222-samples.mjs'
const [list]=OPS
const xml=readSamples.replies.find(x=>x.label==='avisos/dois avisos').body
const recipient='00000000000000'
const parse=body=>parseRead222(list,body,DOMParser)
const institution='10000000-0000-4000-8500-000000000001'
const uid='00000000-0000-4000-8500-000000000001'
const session='40000000-0000-4000-8500-000000000001'
const env={MNI_NOTICE_SYNC_ENABLED:'approved',MNI_SUPABASE_URL:'https://example.supabase.co',MNI_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
 MNI_SUPABASE_SERVICE_ROLE:'fixture.only.signature',MNI_222_NOTICE_BINDING:JSON.stringify({court:'TJES',degree:'1',endpoint:'https://fixture.tjes.jus.br/ws',
 institution,distributor:uid,recipient,idConsultante:'FIXTURE',senhaConsultante:'xml-test-only'})}
const headers={origin:'https://sispro-eight.vercel.app','content-type':'application/json',
 authorization:'Bearer fixture.'+Buffer.from(JSON.stringify({sub:uid,session_id:session,aal:'aal1'})).toString('base64url')+'.fixture'}

test('MNI 2.2.2: retorna apenas metadados da conta autorizada, sem inferir vencimento',()=>{
 const data=projectPendingNotices(parse(xml),recipient)
 assert.equal(data.skipped,0);assert.equal(data.rows.length,2)
 assert.deepEqual(Object.keys(data.rows[0]),['id','process','classCode','type','availableAt'])
 assert.equal(projectPendingNotices(parse(xml), '00000000000001').skipped,2)
 assert.equal(projectPendingNotices(parse(xml.replaceAll('nivelSigilo="0"','nivelSigilo="1"')),recipient).rows.length,0)
 assert.equal(projectPendingNotices(parse(xml.replaceAll('numeroDocumentoPrincipal="00000000000000"','')),recipient).rows.length,0)
 for(const invalid of [xml.replace('200001010000002','200001010000001'),xml.replace('20261211','20261311'), xml.replace('00000018020000000000','00000018020000000001')])
  assert.throws(()=>projectPendingNotices(parse(invalid),recipient))
})
test('somente listagem chega ao transporte e grava o lote uma vez por execução',async()=>{
 const result=await syncPendingNotices({Parser:DOMParser,recipient,credentials:{idConsultante:'mock',senhaConsultante:'mock'},exchange(req){
  assert.match(req.headers.SOAPAction,/consultarAvisosPendentes"$/)
  assert.doesNotMatch(req.body,/consultarTeorComunicacao|consultarProcesso|entregarManifestacao/)
  return xml
 },persist(rows){assert.equal(rows.length,2);return {added:1}}})
 assert.deepEqual(result,{added:1,existing:1,skipped:0})
})
async function run(config, req, callback){
 const r={setHeader(){},status(code){this.code=code;return this},json(body){return {code:this.code,body}}}
 return makeMniNoticeHandler({env:config,request:callback})({method:'POST',headers,body:{mode:'standard',institution},...req},r)
}
test('servidor nega sem habilitação, sem sessão validada ou instituição e não toca tribunal',async()=>{
 const never=()=>{assert.fail('Unexpected network request')}
 assert.equal((await run({...env,MNI_NOTICE_SYNC_ENABLED:'off'},null,never)).code,403)
 assert.equal((await run(env,{body:{institution:'10000000-0000-4000-8500-000000000002',mode:'standard'}},never)).code,403)
 assert.equal((await run(env,{body:{institution,mode:'standard',endpoint:'https://fixture.invalid'}},never)).code,400)
 let calls=0
 assert.equal((await run(env,null,(url)=>{
  calls++;assert.match(url,/sispro_communication_v3$/);return Response.json({triageInstitutions:[]})
 })).code,403)
 assert.equal(calls,1)
})
test('caminho completo do servidor: autorização, SOAP de avisos e RPC privado com dados mínimos',async()=>{
 const calls=[]
 const result=await run(env,null,(url,req)=>{
  calls.push(url);assert.equal(req.redirect,'error')
  if(url.endsWith('/sispro_communication_v3')){
   assert.equal(req.headers.Authorization,headers.authorization)
   assert.equal(JSON.parse(req.body).operation,'access')
   return Response.json({triageInstitutions:[{id:institution}]})
  }
  if(url==='https://fixture.tjes.jus.br/ws'){
   assert.equal(req.headers.Authorization,undefined);assert.match(req.headers.SOAPAction,/consultarAvisosPendentes"$/)
   return new Response(xml)
  }
  assert.match(url,/sispro_mni_notice_ingest_v1$/)
  assert.equal(req.headers.Authorization,'Bearer fixture.only.signature')
  const input=JSON.parse(req.body);assert.equal(input.actor_arg,uid);assert.equal(input.session_arg,session)
  assert.equal(input.rows_arg.length,2);assert.doesNotMatch(req.body,/xml-test-only|EXEMPLO FICTÍCIO|destinatario|vencimento/)
  return Response.json({added:2})
 })
 assert.equal(calls.length,3)
 assert.deepEqual(result,{code:200,body:{added:2,existing:0,skipped:0}})
})
