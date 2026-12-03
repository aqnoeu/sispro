import test from 'node:test'
import assert from 'node:assert/strict'
import {productivityFixture, productivityFixtureAllowed} from '../lab/server/productivity-fixture.mjs'
import {makeSheetXml, makeReportPdf, spreadsheetDate, workbookBytes} from '../src/utils/productivity-files.mjs'
import {canOpenRoute} from '../src/utils/mechanicAccess.js'
import {PDFDocument} from 'pdf-lib'
import {strFromU8, unzipSync} from 'fflate'
const env={LAB_PRODUCTIVITY_FIXTURE_ENABLED:'approved',LAB_ORIGIN:'https://127.0.0.1:4175',LAB_SUPABASE_URL:'https://fixture.supabase.co',LAB_SUPABASE_KEY:'sb_publishable_fixture'}
const user={isCloud:true,profileMode:'standard',levels:{prazos:3,processos:3}}
const row={data:'2026-12-03',categoria:'Judicial',processo:'0000001-00.2026.8.08.0011',parte:'Pessoa fictícia',atividade:'Manifestação'}
const workspace={prazos:{fixture:{processo:row.processo,parte:row.parte,item:row.atividade,minuta:{status:'concluida',atualizadoEm:'2026-12-03T15:00:00Z'}},draft:{processo:row.processo,item:'Não concluída',minuta:{status:'rascunho',atualizadoEm:'2026-12-03T15:00:00Z'}}}}
const action=(state,b,level=3,source=workspace)=>productivityFixture(state,b,source,level)
const saved=()=>action(null,{action:'save',expected:'0',id:null,row}).write
test('requires isolated HTTPS fixture configuration and authorized operational profile',()=>{
 assert.equal(productivityFixtureAllowed(env,user),true)
 for(const [field,bad] of [['LAB_PRODUCTIVITY_FIXTURE_ENABLED',''],['LAB_ORIGIN','https://lab.example.invalid'],['LAB_SUPABASE_URL','https://real.supabase.co'],['LAB_SUPABASE_KEY','sb_publishable_real']]) assert.equal(productivityFixtureAllowed({...env,[field]:bad},user),false)
 for(const profileMode of ['ceo','pgm'])assert.equal(productivityFixtureAllowed(env,{...user,profileMode}),false)
 assert.equal(productivityFixtureAllowed(env,{...user,levels:{processos:3,prazos:0}}),false)
})
test('revision conflict, unauthorized target fields and levels fail closed',()=>{
 const state=saved()
 assert.throws(()=>action(state,{action:'save',expected:'0',id:null,row}),{status:409})
 assert.throws(()=>action(null,{action:'save',expected:'0',id:null,row,cabinetId:'other'}),{status:400})
 assert.throws(()=>action(null,{action:'save',expected:'0',id:null,row},1),{status:403})
 assert.throws(()=>action(state,{action:'remove',expected:state.revision,id:state.rows[0].id},2),{status:403})
 assert.equal(action(state,{action:'list'},1).view.canWrite,false)
 assert.equal(action(null,{action:'list'}).view.rows.length,0)
})
test('import review deduplicates and validates all rows before persistence',()=>{
 const state=saved(), updated=action(state,{action:'import',expected:state.revision,rows:[row,{...row,atividade:'Outra'},{...row,atividade:'Outra'}]}).write
 assert.equal(updated.rows.length,2)
 assert.throws(()=>action(state,{action:'import',expected:state.revision,rows:[{...row,atividade:'Nova'},{...row,data:'2026-02-30'}]}),{status:400})
 assert.equal(state.rows.length,1)
})
test('capture reads only concluded drafts and never writes their source',()=>{
 assert.deepEqual(action(null,{action:'suggest'}).view,[{sourceId:'fixture',...row}])
 assert.throws(()=>action(null,{action:'capture',expected:'0',sourceId:'draft'}),{status:409})
 const state=action(null,{action:'capture',expected:'0',sourceId:'fixture'}).write
 assert.equal(state.rows[0].sourceId,'fixture')
 assert.deepEqual(action(state,{action:'suggest'}).view,[])
 assert.throws(()=>action(state,{action:'capture',expected:state.revision,sourceId:'fixture'}),{status:409})
 assert.equal(workspace.prazos.fixture.minuta.status,'concluida')
})
test('closing keeps a report and locks row edits, deletion, and moving rows out',()=>{
 const state=saved(),id=state.rows[0].id,closed=action(state,{action:'close',expected:state.revision,month:'2026-12'}).write
 assert.equal(closed.closed['2026-12'].total,1)
 for(const b of [{action:'remove',id},{action:'save',id,row:{...row,data:'2027-01-01'}},{action:'save',id:null,row}])assert.throws(()=>action(closed,{expected:closed.revision,...b}),{status:409})
})
test('XLSX writes inline strings safely; PDF report is a parseable PDF',async()=>{
 const sheet=makeSheetXml([{...row,parte:'=<tag>&'}])
 assert.match(sheet,/t="inlineStr"/);assert.match(sheet,/=&lt;tag&gt;&amp;/);assert.doesNotMatch(sheet,/<f>/)
 const payload=unzipSync(await workbookBytes([row]));assert.match(strFromU8(payload['xl/worksheets/sheet1.xml']),/Manifestação/)
 assert.match(strFromU8(payload['xl/workbook.xml']),/Produtividade/)
 const pdf=await PDFDocument.load(await makeReportPdf('2026-12',{judicial:1,extrajudicial:0,total:1,activities:[['Manifestação',1]]}))
 assert.equal(pdf.getPageCount(),1)
})

test('navigation fails closed for ordinary Web, Desktop and non-enabled Lab sessions',()=>{
 for(const candidate of [null,{...user,productivityFixture:false},{...user,isCloud:false,productivityFixture:true},{...user,profileMode:'ceo',productivityFixture:true},{...user,profileMode:'pgm',productivityFixture:true},{...user,productivityFixture:true,levels:{processos:3,prazos:0}}])assert.equal(canOpenRoute(candidate,'/produtividade'),false)
 assert.equal(canOpenRoute({...user,productivityFixture:true},'/produtividade'),true)
})

test('XLSX understands string dates and both spreadsheet date systems',()=>{
 assert.equal(spreadsheetDate('03/12/2026'),'2026-12-03')
 assert.equal(spreadsheetDate('1'),'1900-01-01')
 assert.equal(spreadsheetDate('61'),'1900-03-01')
 assert.equal(spreadsheetDate('0',true),'1904-01-01')
 assert.equal(spreadsheetDate('2026-12-03'),'2026-12-03')
 assert.throws(()=>spreadsheetDate('60'))
})
