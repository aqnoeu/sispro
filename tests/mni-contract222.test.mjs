import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {rows} from './mni/generate-222-samples.mjs'
import {OPS,request222,soapAction} from '../src/utils/mniContract222.mjs'
import {simulate222} from '../src/utils/mniSimulation222.mjs'
import {configuration} from '../src/utils/mniSimulation.mjs'
const manifest=JSON.parse(readFileSync(new URL('../docs/mni/contract-222-evidence.json',import.meta.url)))
test('MNI 2.2.2: fixtures match bytes validated offline against original XSD',()=>{
 assert.equal(createHash('sha256').update(JSON.stringify(rows())).digest('hex'),manifest.samplesSha256)
 assert.equal(rows().length,4)
 assert.match(request222(OPS[1]),/identificadorAviso/)
 assert.doesNotMatch(request222(OPS[1]),/numeroProcesso/)
 assert.match(request222(OPS[3]),/tipoDividaAtiva/)
 assert.throws(()=>soapAction('unknown'))
})
test('MNI 2.2.2: real operations remain blocked and permissions rechecked',()=>{
 const c=configuration('TJES','1'),p={contextKey:'fixture',operationsEnabled:false,canProtocol:false}
 assert.equal(simulate222(p,OPS[3],c).code,'permission')
 assert.equal(simulate222({...p,operationsEnabled:true},OPS[0],c).code,'blocked')
 assert.equal(simulate222(p,OPS[0],{...c,endpoint:'https://invalid.example'}).code,'blocked')
 assert.equal(simulate222(p,OPS[0],c,'timeout').code,'timeout')
})
