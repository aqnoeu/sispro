import test from 'node:test'
import assert from 'node:assert/strict'
import {validateActivity,summarize,compareActivities,exportCsv,parseCsv} from '../src/utils/productivity.mjs'
const row=validateActivity({data:'2026-12-02',categoria:'Judicial',processo:'0000000-00.2026.8.08.0000',parte:'Parte fictícia; "A"',atividade:'Contestação'})
test('validates real calendar dates and activity categories',()=>{
 assert.throws(()=>validateActivity({...row,data:'2026-02-30'}))
 assert.throws(()=>validateActivity({...row,categoria:'Outra'}))
 assert.throws(()=>validateActivity({...row,atividade:' '}))
})
test('aggregates by month and category without losing multiple activities',()=>{
 assert.deepEqual(summarize([row,{...row,categoria:'Extrajudicial'},{...row,data:'2026-11-01'}],'2026-12'),{judicial:1,extrajudicial:1,total:2,activities:[['Contestação',2]]})
})
test('reconciliation accounts for duplicate rows',()=>{
 assert.deepEqual(compareActivities([row,row],[row]),{missing:[row],extra:[]})
 assert.deepEqual(compareActivities([row],[row,row]),{missing:[],extra:[row]})
})
test('CSV round trip with semicolons and quotes',()=>{
 assert.deepEqual(parseCsv(exportCsv([row])),[row])
 assert.throws(()=>parseCsv('Data;Categoria'))
})
test('CSV neutralizes formulas',()=>assert.ok(exportCsv([{...row,parte:'=1+1'}]).includes("'=1+1")))
