import test from 'node:test'
import assert from 'node:assert/strict'
import {createTestProductivity} from '../src/utils/productivity-test.mjs'
const month='2026-12'
test('authenticated test adapter exercises monthly workflow in isolated instance memory',async()=>{
 const first=createTestProductivity(),second=createTestProductivity()
 assert.notEqual(first.capability.scopeVersion,second.capability.scopeVersion)
 const a=(action,params={})=>first.execute({action,month,...params})
 const [demo]=await a('suggest')
 assert.match(demo.processo,/fictício/)
 const captured=await a('capture',{sourceId:demo.sourceId,expected:'0'})
 assert.equal(captured.rows.length,1)
 assert.deepEqual(await a('suggest'),[])
 assert.deepEqual(await a('institution'),{judicial:1,extrajudicial:0,total:1})
 await assert.rejects(a('close',{expected:'0'}),{status:409})
 assert.equal((await a('close',{expected:captured.revision})).closed,true)
 assert.deepEqual((await second.execute({action:'list',month})).rows,[])
 await assert.rejects(a('drive-status'),{status:400})
})
