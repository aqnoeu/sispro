import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeProfessional,signatureLines} from '../src/utils/professionalProfile.mjs'
import {sealCredential,unsealCredential,storeCredential,hasCredential,removeCredential,judicialOperationsEnabled} from '../src/utils/judicialVault.mjs'
test('assinatura textual individual e validação OAB',()=>{
 assert.deepEqual(signatureLines({name:' Pessoa Exemplo ',position:'Procurador',oab:'12345',uf:'es',autoSignature:true}),['Pessoa Exemplo','Procurador','OAB/ES 12345'])
 assert.deepEqual(signatureLines({name:'Exemplo'}),[])
 assert.throws(()=>normalizeProfessional({name:'A',oab:'1',uf:'XX'}))
 assert.throws(()=>normalizeProfessional({name:'A\nB'}))
 assert.throws(()=>normalizeProfessional({autoSignature:true}))
})
test('cofre criptografado vincula tribunal e contexto, rejeita senha incorreta e adulteração',async()=>{
 const pass='frase secreta fictícia',password='senha-judicial-fictícia',scope='standard:uid:instituicao'
 const record=await sealCredential(scope,'TJES','conta-ficticia',password,pass)
 assert.ok(!record.includes(password)&&!record.includes('conta-ficticia')&&!record.includes(pass))
 assert.deepEqual(await unsealCredential(scope,'TJES',record,pass),{login:'conta-ficticia',password})
 await assert.rejects(unsealCredential(scope,'TJES',record,'outra frase secreta'))
 await assert.rejects(unsealCredential(scope,'STJ',record,pass))
 await assert.rejects(unsealCredential('standard:outro','TJES',record,pass))
 const altered=JSON.parse(record);altered.cipher=(altered.cipher[0]==='A'?'B':'A')+altered.cipher.slice(1)
 await assert.rejects(unsealCredential(scope,'TJES',JSON.stringify(altered),pass))
 assert.notEqual(record,await sealCredential(scope,'TJES','conta-ficticia',password,pass))
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
 await storeCredential(storage,scope,'TJES','conta-ficticia',password,pass)
 assert.equal(hasCredential(storage,scope,'TJES'),true)
 assert.equal(hasCredential(storage,scope,'STJ'),false)
 removeCredential(storage,scope,'TJES');assert.equal(hasCredential(storage,scope,'TJES'),false)
 assert.equal(judicialOperationsEnabled(),false)
})
