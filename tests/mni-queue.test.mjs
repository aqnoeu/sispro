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

test('intimação persiste antes dos autos; arquivos verificados seguem ao Drive e ao índice', async()=>{
 const {createHash}=await import('node:crypto')
 const number='00000018020000000000'
 const bytes=Buffer.from('%PDF-1.4\nsem dados reais\n%%EOF\n')
 const sha=createHash('sha256').update(bytes).digest('hex')
 const payload=readSamples.replies.find(x=>x.label==='processo/cabeçalho e movimento').body
  .replace('<d:movimento dataHora=', '<d:movimento identificadorMovimento="70" nivelSigilo="0" dataHora=')
 const manifest=payload.replace('</t:processo>',`<d:documento nivelSigilo="0" idDocumento="90" tipoDocumento="1" hash="${sha}"/></t:processo>`)
 const full=manifest.replace(`hash="${sha}"/>`,`hash="${sha}"><d:conteudo>${bytes.toString('base64')}</d:conteudo></d:documento>`)
 const binding={...JSON.parse(env.MNI_222_NOTICE_BINDING),separatedScience:true}
 const flags={...env,MNI_AUTOS_SYNC_ENABLED:'approved',MNI_222_NOTICE_BINDING:JSON.stringify(binding)}
 const id='30000000-0000-4000-8500-000000000001'
 for(const failDrive of [false,true]){
  let ingested=false,committed=false
  const calls=[]
  const r={setHeader(){},status(code){this.code=code;return this},json(body){return {code:this.code,body}}}
  const result=await makeMniNoticeHandler({env:flags,driveFactory:async options=>{
   assert.equal(options.institution,institution)
   assert.equal(options.id,id)
   return {async upload(p){
    assert.equal(p.data,bytes.toString('base64'))
    if(failDrive)throw Error('Drive offline')
    return {id:'drive:real_file',hash:sha}
   }}
  },request:async (url,req)=>{
   const input=JSON.parse(url.includes('supabase')?req.body:'{}')
   if(url.endsWith('/sispro_communication_v3'))return Response.json({triageInstitutions:[{id:institution}]})
   if(url.endsWith('/sispro_mni_notice_ingest_v1')){ingested=true;return Response.json({added:2})}
   if(url.endsWith('/sispro_mni_autos_worker_v1')){
    assert.equal(ingested,true)
    assert.equal(req.headers.Authorization,'Bearer fixture.only.signature')
    if(input.action_arg==='claim')return Response.json(input.entry_arg.exclude.length?null:{id,number,lease:id,claimedAt:'2026-12-12T12:00:00Z',documents:{}})
    assert.equal(input.action_arg,'commit')
    assert.equal(input.entry_arg.partial,failDrive)
    assert.deepEqual(Object.keys(input.entry_arg.documents),failDrive?[]:['90'])
    assert.equal(input.entry_arg.movements['70'].id,'70')
    assert.doesNotMatch(req.body,new RegExp(bytes.toString('base64')))
    committed=true
    return Response.json({saved:true})
   }
   assert.equal(url,binding.endpoint)
   calls.push(req.headers.SOAPAction)
   if(calls.length===1)return new Response(xml)
   assert.equal(ingested,true)
   if(calls.length===2)return new Response(manifest)
   assert.match(req.body,/<t:documento>90<\/t:documento>/)
   return new Response(full)
  }})({method:'POST',headers,body:{mode:'standard',institution}},r)
  assert.equal(committed,true)
  assert.equal(calls.length,3)
  assert.match(calls[0],/consultarAvisosPendentes/)
  assert.ok(calls.slice(1).every(x=>x.endsWith('consultarProcesso"')))
  assert.deepEqual(result,{code:200,body:{added:2,existing:0,skipped:0,autos:{processed:1,partial:failDrive?1:0,files:failDrive?0:1}}})
 }
})

test('PDF MNI só pode sair pelo vínculo autorizado e presente no índice',async()=>{
 const fileId='drive:permitted',number='00000018020000000000',body={mode:'standard',action:'pdf',number,fileId,offset:0}
 const r={setHeader(){},status(code){this.code=code;return this},json(body){return {code:this.code,body}}}
 for(const allowed of [false,true]){
  let opened=false
  const result=await makeMniNoticeHandler({env,driveFactory:async()=>{opened=true;return {readBlock(id,offset){
   assert.equal(id,fileId);assert.equal(offset,0);return {data:'JVBERi0=',total:5,next:5}
  }}},request:async (url,req)=>{
   assert.match(url,/sispro_mni_case_read_v1$/);assert.equal(req.headers.Authorization,headers.authorization)
   return Response.json({id:uid,institution,number,sources:[{documents:{d:{id:allowed?fileId:'drive:other'}}}]})
  }})({method:'POST',headers,body},r)
  assert.equal(opened,allowed)
  assert.equal(result.code,allowed?200:403)
 }
})

test('MNI: faixas independentes vinculam a credencial e a persistência à instituição e ao grau',async()=>{
 const institutionB='10000000-0000-4000-8500-000000000002'
 const base=JSON.parse(env.MNI_222_NOTICE_BINDING)
 const {MNI_222_NOTICE_BINDING:legacy,...flags}=env
 const config={...flags,MNI_222_NOTICE_BINDINGS:JSON.stringify([
  {...base,endpoint:'https://fixture.tjes.jus.br/a1',idConsultante:'FIXTURE_A1'},
  {...base,endpoint:'https://fixture.tjes.jus.br/a2',degree:'2',idConsultante:'FIXTURE_A2'},
  {...base,institution:institutionB,endpoint:'https://fixture.tjes.jus.br/b1',idConsultante:'FIXTURE_B1'}
 ])}
 let a2=false,respondA2
 const a2Arrived=new Promise(resolve=>{respondA2=resolve})
 const seen=new Set()
 const requests=(scope)=>async (url,req)=>{
  if(url.endsWith('/sispro_communication_v3'))return Response.json({triageInstitutions:[{id:scope}]})
  if(url.endsWith('/sispro_mni_notice_ingest_v1')){
   const body=JSON.parse(req.body)
   assert.equal(body.institution_arg,scope)
   seen.add(scope+':'+body.degree_arg)
   assert.doesNotMatch(req.body,/FIXTURE_[AB]|xml-test-only/)
   return Response.json({added:2})
  }
  if(scope===institutionB){assert.match(url,/\/b1$/);assert.match(req.body,/FIXTURE_B1/);return new Response(xml)}
  assert.match(url,/\/a[12]$/)
  if(url.endsWith('/a2')){assert.match(req.body,/FIXTURE_A2/);a2=true;respondA2();return new Response(null,{status:503})}
  assert.match(req.body,/FIXTURE_A1/)
  await Promise.race([a2Arrived,new Promise((_,reject)=>{const h=setTimeout(()=>reject(Error('As consultas rodaram em série')),700);h.unref()})])
  return new Response(xml)
 }
 const [a,b]=await Promise.all([
  run(config,null,requests(institution)),
  run(config,{body:{mode:'standard',institution:institutionB}},requests(institutionB))
 ])
 assert.equal(a2,true)
 assert.deepEqual(a,{code:200,body:{added:2,existing:0,skipped:0,connections:[
  {court:'TJES',degree:'1',status:'ok'},{court:'TJES',degree:'2',status:'failed'}
 ]}})
 assert.equal(b.code,200);assert.deepEqual(seen,new Set([institution+':1',institutionB+':1']))
 const denied=await run(config,{body:{mode:'standard',institution:institutionB}},async url=>{
  assert.match(url,/sispro_communication_v3$/)
  return Response.json({triageInstitutions:[{id:institution}]})
 })
 assert.equal(denied.code,403)
})

test('MNI: configuração ambígua falha fechada antes de acessar tribunal ou banco',async()=>{
 const b=JSON.parse(env.MNI_222_NOTICE_BINDING)
 const {MNI_222_NOTICE_BINDING:legacy,...flags}=env
 for(const bindings of [[b,{...b,endpoint:'https://fixture.tjes.jus.br/second'}],[{...b,endpoint:'https://invalid.example/'}]]){
  const result=await run({...flags,MNI_222_NOTICE_BINDINGS:JSON.stringify(bindings)},null,async()=>assert.fail('requisição inesperada'))
  assert.equal(result.code,503)
 }
})

test('dois procuradores da mesma instituição recebem apenas seus autos mesmo com respostas fora de ordem',async()=>{
 const procuradorA='01000000-0000-4000-8500-000000000001'
 const procuradorB='01000000-0000-4000-8500-000000000002'
 const a={number:'00000018020000000000',fileId:'drive:processo_A',caseId:'03000000-0000-4000-8500-000000000001',data:'JVBERi1B'}
 const b={number:'00000028020000000000',fileId:'drive:processo_B',caseId:'03000000-0000-4000-8500-000000000002',data:'JVBERi1C'}
 const makeHeaders=(sub,sid)=>({...headers,authorization:'Bearer fixture.'+Buffer.from(JSON.stringify({sub,session_id:sid,aal:'aal1'})).toString('base64url')+'.fixture'})
 const headersA=makeHeaders(procuradorA,'04000000-0000-4000-8500-000000000001')
 const headersB=makeHeaders(procuradorB,'04000000-0000-4000-8500-000000000002')
 const authz=new Map([[headersA.authorization,a],[headersB.authorization,b]])
 let releaseA
 const waitA=new Promise(resolve=>{releaseA=resolve})
 const completions=[], reads=[]
 const handler=makeMniNoticeHandler({env,request:async (url,req)=>{
  assert.match(url,/sispro_mni_case_read_v1$/)
  const permitted=authz.get(req.headers.Authorization)
  const {number_arg,mode_arg}=JSON.parse(req.body)
  assert.equal(mode_arg,'standard')
  if(!permitted||number_arg!==permitted.number)return Response.json(null)
  if(permitted===a)await waitA
  return Response.json({institution,id:permitted.caseId,number:permitted.number,sources:[{documents:{doc:{id:permitted.fileId}}}]})
 },driveFactory:async({institution:scope,id,number})=>{
  const expected=number===a.number?a:b
  assert.equal(scope,institution);assert.equal(id,expected.caseId)
  return {readBlock(fileId,offset){
   assert.equal(fileId,expected.fileId);assert.equal(offset,0);reads.push(fileId)
   return {data:expected.data,total:6,next:6}
  }}
 }})
 const pdf=(header,c,override={})=>{
  const res={setHeader(){},status(code){this.code=code;return this},json(body){return {code:this.code,body}}}
  return handler({method:'POST',headers:header,body:{mode:'standard',action:'pdf',number:c.number,fileId:c.fileId,offset:0,...override}},res)
 }
 const pa=pdf(headersA,a).then(r=>{completions.push('A');return r})
 const pb=pdf(headersB,b).then(r=>{completions.push('B');releaseA();return r})
 const [ra,rb]=await Promise.all([pa,pb])
 assert.deepEqual(completions,['B','A'])
 assert.equal(ra.code,200);assert.equal(rb.code,200)
 assert.equal(ra.body.data,a.data);assert.equal(rb.body.data,b.data)
 const inversions=await Promise.all([pdf(headersA,b),pdf(headersB,a),pdf(headersA,a,{fileId:b.fileId}),pdf(headersB,b,{fileId:a.fileId})])
 assert.ok(inversions.every(r=>r.code===403&&!('data' in r.body)))
 assert.deepEqual(reads,[b.fileId,a.fileId])
})
