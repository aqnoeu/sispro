import test from 'node:test'
import assert from 'node:assert/strict'
import { findWorkspaceProcess, normalizeProcessQuery } from '../src/utils/headerProcessSearch.mjs'

const number = '0000001-00.2026.8.08.0011'
const digits = '00000010020268080011'

test('matches a complete CNJ with or without punctuation', () => {
  assert.equal(normalizeProcessQuery(number), digits)
  assert.equal(normalizeProcessQuery(digits), digits)
  assert.equal(normalizeProcessQuery('  ' + number + ' '), digits)
  for (const value of ['', '0000001', 'a' + digits, digits + '9', null]) assert.equal(normalizeProcessQuery(value), null)
})

test('returns only safe fields for a unique match in the supplied workspace', () => {
  assert.deepEqual(findWorkspaceProcess([{ numero: number, responsavel: 'Dr. Exemplo', gabineteNome: 'Gabinete A', parte: 'Não exibir' }], digits),
    { number, responsible: 'Dr. Exemplo', cabinet: 'Gabinete A' })
  assert.equal(findWorkspaceProcess([{ numero: number }, { numero: digits }], digits), null)
  assert.equal(findWorkspaceProcess([{ numero: '0000002-00.2026.8.08.0011' }], digits), null)
  assert.equal(findWorkspaceProcess([], null), null)
})
