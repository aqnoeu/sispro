import test from 'node:test'
import assert from 'node:assert/strict'
import { parseHeaderSearchResult, normalizeProcessQuery } from '../src/utils/headerProcessSearch.mjs'

const number = '0000001-00.2026.8.08.0011'
const digits = '00000010020268080011'

test('matches a complete CNJ with or without punctuation', () => {
  assert.equal(normalizeProcessQuery(number), digits)
  assert.equal(normalizeProcessQuery(digits), digits)
  assert.equal(normalizeProcessQuery('  ' + number + ' '), digits)
  for (const value of ['', '0000001', 'a' + digits, digits + '9', null]) assert.equal(normalizeProcessQuery(value), null)
})

test('restricted presentation carries only number and responsible, never a link', () => {
  assert.deepEqual(parseHeaderSearchResult({kind:'restricted',number,responsible:'Procuradora Fictícia',
    party:'Privado',caseValue:'R$ 10,00',caseClass:'Privado',routeNumber:number},digits),
  {kind:'restricted',number,responsible:'Procuradora Fictícia'})
  assert.equal(parseHeaderSearchResult(null,digits),null)
})

test('the full link is bound to the requested CNJ', () => {
  assert.equal(parseHeaderSearchResult({kind:'full',number,routeNumber:digits},digits).routeNumber,digits)
  assert.throws(()=>parseHeaderSearchResult({kind:'full',number,routeNumber:'//exemplo.invalid'},digits))
  assert.throws(()=>parseHeaderSearchResult({kind:'full',number:'0000002-00.2026.8.08.0011',routeNumber:digits},digits))
})
