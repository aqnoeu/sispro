import test from 'node:test'
import assert from 'node:assert/strict'
import { createCommunicationQueue } from '../src/features/comunicacoes/queue.mjs'
const date='13/12/2026'
const accounts=[
 ['triage','a','distributor','d'],['triage2','a','distributor','d2'],['ana','a','procurador','a1',true],['pgm','a','procurador','a1'],['bruno','a','procurador','a2',true],
 ['outside','b','distributor','od'],['other-org','b','procurador','b1',true],['inactive','a','distributor','old',false,false],
].map(([session,institution,role,effectiveUid,assignable=false,active=true])=>({session,institution,role,effectiveUid,active,assignable,name:session}))
const rows=[
 {id:'new',institution:'a',distributor:'d',due:date},
 {id:'own',institution:'a',distributor:'d',status:'assigned',assignee:'a1',due:date},
 {id:'other',institution:'a',distributor:'d',status:'assigned',assignee:'a2',due:date},
 {id:'foreign',institution:'b',distributor:'od',due:date},
]
const build=linkDeadline=>createCommunicationQueue({accounts,communications:rows,linkDeadline,now:()=> '2026-12-06T18:00:00Z'})
const ids=(q,id)=>q.view(id).rows.map(r=>r.id)
test('fila estrita: distribuidor da instituição e caixa pessoal por identidade efetiva, inclusive PGM',()=>{
 const q=build(()=> 'p')
 assert.deepEqual(ids(q,'triage'),['new']);assert.deepEqual(ids(q,'outside'),['foreign']);assert.deepEqual(ids(q,'triage2'),[])
 assert.deepEqual(ids(q,'ana'),['own']);assert.deepEqual(ids(q,'pgm'),['own']);assert.deepEqual(ids(q,'bruno'),['other'])
 assert.deepEqual(q.view('triage').recipients.map(r=>r.id),['a1','a2'])
 assert.throws(()=>q.view('inactive'),e=>e.status===403)
})
test('somente distribuidor local atribui; devolução só pelo titular e volta sem destinatário e com histórico',async()=>{
 const q=build(()=> 'p')
 await assert.rejects(q.assign('outside',{id:'new',revision:0,assignee:'b1'}),{status:403})
 await assert.rejects(q.assign('triage',{id:'new',revision:0,assignee:'b1'}),{status:403})
 await assert.rejects(q.assign('ana',{id:'new',revision:0,assignee:'a2'}),{status:403})
 await assert.rejects(q.returnToQueue('bruno',{id:'own',revision:0,reason:'Indevido'}),{status:403})
 await assert.rejects(q.returnToQueue('ana',{id:'own',revision:0,reason:' '}),/Informe/)
 await q.returnToQueue('pgm',{id:'own',revision:0,reason:'Matéria de outro gabinete',assignee:'a2'})
 assert.deepEqual(ids(q,'bruno'),['other']);assert.deepEqual(ids(q,'triage2'),[])
 await assert.rejects(q.assign('triage2',{id:'own',revision:1,assignee:'a2'}),{status:403})
 const r=q.view('triage').rows.find(r=>r.id==='own');assert.equal(r.status,'returned');assert.equal(r.assignee,null);assert.equal(r.history[0].note,'Matéria de outro gabinete')
 await assert.rejects(q.assign('triage',{id:'own',revision:0,assignee:'a2'}),{status:409})
 await q.assign('triage',{id:'own',revision:r.revision,assignee:'a2'})
 assert.deepEqual(ids(q,'bruno'),['own','other'])
 assert.deepEqual(q.view('bruno').rows[0].history.map(h=>h.action),['Devolvida','Encaminhada'])
})
test('receber é idempotente, preserva data, vincula uma vez e não concede leitura cruzada',async()=>{
 const links=[];const q=build((row,actor)=>{links.push({row,actor});return 'prazo-existente'})
 const pair=await Promise.all([q.receive('ana',{id:'own',revision:0}),q.receive('pgm',{id:'own',revision:0})])
 assert.deepEqual(pair,[{deadlineId:'prazo-existente'},{deadlineId:'prazo-existente'}])
 assert.equal(links.length,1);assert.equal(links[0].row.due,date);assert.equal(links[0].actor.uid,'a1')
 assert.deepEqual(ids(q,'ana'),[]);assert.deepEqual(ids(q,'triage'),['new'])
 await assert.rejects(q.receive('bruno',{id:'own',revision:0}),{status:403})
})
test('falha de vinculação mantém atribuição, vencimento e revisão, sem receber parcialmente',async()=>{
 const q=build(()=>{throw Error('Prazo indisponível')})
 await assert.rejects(q.receive('ana',{id:'own',revision:0}),/Prazo indisponível/)
 assert.deepEqual(q.view('ana').rows.map(r=>[r.id,r.due,r.revision,r.history]),[['own',date,0,[]]])
})
