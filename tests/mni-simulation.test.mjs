import test from 'node:test'
import assert from 'node:assert/strict'
import {configuration,authorize,requestXML,responseXML,simulate,appendAudit,OPERATIONS,NS} from '../src/utils/mniSimulation.mjs'
const profile={contextKey:'fixture',operationsEnabled:false,canProtocol:true}
test('MNI: fixed court/grau; no URL or real operation',()=>{
 const c=configuration('TJES','1')
 assert.equal(c.mode,'simulation');assert.equal(c.officialValidated,false);assert.ok(c.endpoint.startsWith('urn:'))
 assert.throws(()=>configuration('https://invalid.example','1'));assert.throws(()=>configuration('TJES','3'))
 for(const op of OPERATIONS){assert.ok(requestXML(op,c).includes(NS));assert.throws(()=>requestXML(op,{...c,endpoint:'https://invalid.example'}));assert.throws(()=>requestXML(op,{...c,operationsEnabled:true}))}
 assert.throws(()=>authorize({...profile,operationsEnabled:true},OPERATIONS[0]))
 assert.throws(()=>authorize({...profile,canProtocol:false},OPERATIONS[3]))
 assert.doesNotThrow(()=>authorize(profile,OPERATIONS[3]))
})
test('MNI: fixed fiction, no real data or secret, bounded audit',()=>{
 const c=configuration('TJES','2')
 const r=requestXML(OPERATIONS[3],{...c,password:'SECRET',processo:'REAL'})
 assert.ok(r.includes('SIMULADO-001'));assert.ok(!r.includes('SECRET'));assert.ok(!r.includes('REAL'))
 const denied=simulate({...profile,canProtocol:false},OPERATIONS[3],c)
 assert.equal(denied.code,'permission');assert.equal(denied.result,null)
 const timed=simulate(profile,OPERATIONS[0],c,'timeout')
 assert.equal(timed.code,'timeout')
 let h=[];for(let i=0;i<30;i++)h=appendAudit(h,timed.event)
 assert.equal(h.length,20);assert.ok(!JSON.stringify(h).includes('fixture'));assert.ok(!JSON.stringify(h).includes('senha'))
 assert.throws(()=>responseXML('unknown'))
})
