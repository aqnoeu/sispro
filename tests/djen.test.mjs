import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeDjenHandler} from '../server/djen.mjs'

const origin='https://sispro-eight.vercel.app',db='https://ciaqa.supabase.co'
const env={DJEN_ENABLED:'approved',VITE_SUPABASE_URL:db,VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'}
const date='2026-12-11'
const good={siglaTribunal:'TJES',datadisponibilizacao:date,numero_processo:'00000018020000000000',hash:'fictitiousHash1',
 nomeOrgao:'Vara Fictícia',tipoComunicacao:'Intimação',texto:'<b>Teor que não deve sair no retorno</b>',
 destinatarioadvogados:[{advogado:{numero_oab:'012345',uf_oab:'ES',nome:'Nome não deve sair no retorno'}}]}
const json=(x,init={})=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'},...init})
function fixture({profile={oab:'12345',uf:'ES'},upstream=()=>json({status:'success',count:1,items:[good]}),profileStatus=200,config=env}={}){
 const calls=[]
 const handler=makeDjenHandler({env:config,request:async (url,init)=>{
  calls.push({url:String(url),init})
  return String(url).startsWith(db)?json({profile},{status:profileStatus}):upstream()
 }})
 const invoke=async(req={})=>{
  let code,body
  const headersOut={}
  const res={setHeader(k,v){headersOut[k]=v},status(n){code=n;return res},json(data){body=data;return res}}
  await handler({method:'POST',headers:{origin,authorization:'Bearer qa.fixture.jwt','content-type':'application/json'},body:{mode:'standard',from:'2026-12-08',to:date,page:1},...req},res)
  return {code,body,headersOut}
 }
 return {calls,invoke}
}
test('queries the fixed DJEN API with the authenticated profile OAB; returns minimal data',async()=>{
 const {calls,invoke}=fixture(),out=await invoke()
 assert.equal(out.code,200)
 assert.equal(out.headersOut['Cache-Control'],'private, no-store')
 assert.deepEqual(JSON.parse(calls[0].init.body),{mode_arg:'standard',action_arg:'read',entry_arg:{}})
 const url=new URL(calls[1].url)
 assert.equal(url.origin,'https://comunicaapi.pje.jus.br')
 assert.equal(url.pathname,'/api/v1/comunicacao')
 assert.deepEqual(Object.fromEntries(url.searchParams),{siglaTribunal:'TJES',numeroOab:'12345',ufOab:'ES',
  dataDisponibilizacaoInicio:'2026-12-08',dataDisponibilizacaoFim:date,pagina:'1',itensPorPagina:'20'})
 assert.equal(calls[1].init.method,undefined)
 assert.equal(Object.hasOwn(calls[1].init.headers,'Authorization'),false)
 assert.deepEqual(out.body.rows,[{process:'0000001-80.2000.0.00.0000',hash:'fictitiousHash1',date,kind:'Intimação',
 courtUnit:'Vara Fictícia',link:'https://comunicaapi.pje.jus.br/api/v1/comunicacao/fictitiousHash1/certidao'}])
})
test('denies missing auth, wrong origin or enabled flag, spoofed OAB and invalid dates before reaching any service',async()=>{
 const {invoke,calls}=fixture()
 assert.equal((await invoke({headers:{origin,'content-type':'application/json'}})).code,401)
 assert.equal((await invoke({headers:{origin:'https://else.invalid',authorization:'Bearer qa.fixture.jwt'}})).code,403)
 assert.equal((await invoke({body:{mode:'standard',from:date,to:date,page:1,oab:'456'}})).code,400)
 assert.equal((await invoke({body:{mode:'standard',from:'2026-02-30',to:'2026-03-01',page:1}})).code,400)
 assert.equal((await invoke({body:{mode:'standard',from:'2026-10-01',to:date,page:1}})).code,400)
 assert.equal((await fixture({config:{...env,DJEN_ENABLED:''}}).invoke()).code,403)
 assert.equal(calls.length,0)
})
test('checks session and profile before reaching the DJEN',async()=>{
 for(const [f,want] of [[fixture({profileStatus:403}),403],[fixture({profile:{}}),422]]){
  assert.equal((await f.invoke()).code,want);assert.equal(f.calls.length,1)
 }
})
test('foreign attorney, court, date, invalid cert and upstream outage do not look like an empty list',async()=>{
 const variants=[
  {...good,siglaTribunal:'TJSP'},{...good,datadisponibilizacao:'2026-12-01'},
  {...good,hash:'../../evil'},{...good,destinatarioadvogados:[]},
  {...good,destinatarioadvogados:[{advogado:{numero_oab:'654321',uf_oab:'ES'}}]}
 ]
 for(const row of variants)assert.equal((await fixture({upstream:()=>json({count:1,items:[row]})}).invoke()).code,502)
 assert.equal((await fixture({upstream:()=>new Response('403',{status:403})}).invoke()).code,502)
 const empty=(await fixture({upstream:()=>json({status:'success',count:0,items:[]})}).invoke())
 assert.equal(empty.code,200);assert.equal(empty.body.count,0)
})
test('handles 20 records per page and normalizes a day written as DD/MM/YYYY',async()=>{
 const pageFixture=fixture({upstream:()=>json({count:21,items:Array.from({length:20},(_,i)=>({...good,hash:'fictitiousHash'+i,datadisponibilizacao:'11/12/2026'}))})})
 const r=await pageFixture.invoke()
 assert.equal(r.code,200);assert.equal(r.body.rows.length,20);assert.equal(r.body.rows[0].date,date);assert.equal(r.body.more,true)
})
