import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSearchURL,normalizeResults,searchTJES,citation,draftRecord,PORTAL} from '../electron/tjes.mjs'
test('fixed HTTPS host, explicit core, page and CNJ',()=>{
 const u=new URL(buildSearchURL({core:'pje2g',query:'50325699220238080024',page:2}))
 assert.equal(u.origin,'https://sistemas.tjes.jus.br');assert.equal(u.searchParams.get('q'),'nr_processo:"5032569-92.2023.8.08.0024"');assert.equal(u.searchParams.get('page'),'2')
 assert.throws(()=>buildSearchURL({core:'__proto__',query:'abc'}));assert.throws(()=>buildSearchURL({core:'pje2g',query:'*:*'}));assert.throws(()=>buildSearchURL({core:'pje2g',query:'abc',page:0}))
})
test('fixture is not an actual decision; preserve source text, no fabricated fields',()=>{
 const d=normalizeResults({docs:[{nr_processo:'fixture',ementa:'Texto de teste',acordao:'Inteiro teor teste'}],total:1},'pje2g')
 assert.equal(d.total,1);assert.equal(d.rows[0].relator,'');assert.equal(d.rows[0].inteiroTeor,'Inteiro teor teste');assert.match(citation(d.rows[0]),/Texto de teste/);assert.equal(draftRecord(d.rows[0]).link,PORTAL)
 assert.throws(()=>normalizeResults({},'pje2g'));assert.throws(()=>normalizeResults({docs:[{}]},'pje2g'));assert.throws(()=>citation({ementa:'Teste'}))
})
test('fetch omits credentials, rejects redirects and distinguishes HTTP failure from empty results',async()=>{
 const params={core:'pje2g',query:'teste'}
 const empty=await searchTJES(params,async(url,options)=>{assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.method,'GET');return Response.json({docs:[],total:0})})
 assert.deepEqual(empty,{rows:[],total:0})
 await assert.rejects(searchTJES(params,async()=>new Response('blocked',{status:403})),/403/)
 await assert.rejects(searchTJES(params,async()=>new Response('<html>erro</html>')),/JSON/)
})
