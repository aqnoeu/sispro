import test from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { SOAP, SERVICE, TYPES } from '../../src/utils/mniContract222.mjs'
import { createMniPolicy222, normalizeExistingCnj } from '../../server/mni-policy-222.mjs'

const raw = '0000001' + '2026' + '808' + '0001'
const dv = String(98n - BigInt(raw + '00') % 97n).padStart(2, '0')
const processNumber = raw.slice(0, 7) + dv + raw.slice(7)
const binding = {
  bindingId: 'example', institutionId: 'p1', court: 'TJES', degree: '1',
  scope: 'institutional', science: 'separate', version: '2.2.2',
}
const route = { bindingId: 'example', institutionId: 'p1', court: 'TJES', degree: '1' }
const session = 'simulated-session'

function make(overrides = {}) {
  const calls = []
  const usedIntents = new Set()
  const api = createMniPolicy222({
    binding, Parser: DOMParser,
    authorize: async (sessionId, ctx) => {
      calls.push('authorize')
      return {
        allowed: sessionId === session, actorId: 'distributor-fixture', subjectId: 'pgm-fixture', institutionId: 'p1',
        scope: 'institutional', processNumber: ctx.processNumber, allowedSecrecyLevels: [0, 1],
      }
    },
    checkIntent: async (_sessionId, intent, ctx) => {
      calls.push('intent')
      if (intent !== 'confirm-case' || ctx.processNumber !== processNumber || usedIntents.has(intent)) return false
      usedIntents.add(intent)
      return true
    },
    getCredentials: async (_, actor) => {
      calls.push('credentials:' + actor.subjectId)
      return { idConsultante: 'FIXTURE-ONLY', senhaConsultante: 'FIXTURE-NOT-CREDENTIAL' }
    },
    exchange: async (_ctx, request) => {
      const op = request.headers.SOAPAction.split('/').at(-1).slice(0, -1)
      calls.push(op)
      return `<s:Envelope xmlns:s="${SOAP}" xmlns:m="${SERVICE}" xmlns:t="${TYPES}"><s:Body><m:${op}Resposta><t:sucesso>true</t:sucesso><t:mensagem>FIXTURE</t:mensagem></m:${op}Resposta></s:Body></s:Envelope>`
    },
    validateResponse: async (ctx, xml) => {
      calls.push('validate')
      assert.match(xml.localName, /Resposta$/)
      return ctx.action === 'listarAvisos'
        ? { notices: [{ noticeId: 'n1', processNumber, visible: true, content: 'NÃO DEVOLVER' },
          { noticeId: 'n1', processNumber, visible: true },
          { noticeId: 'n2', processNumber }, { noticeId: 'n3', processNumber, visible: false }] }
        : { processNumber, secrecyLevel: 1, content: 'NÃO DEVOLVER' }
    },
    ...overrides,
  })
  return { api, calls }
}

test('CNJ usa módulo 97 e impede o sentinela de processo inicial nas consultas', () => {
  assert.equal(normalizeExistingCnj(processNumber), processNumber)
  assert.equal(normalizeExistingCnj(`0000001-${dv}.2026.8.08.0001`), processNumber)
  assert.throws(() => normalizeExistingCnj(processNumber.slice(0, 19) + '2'), { code: 'invalid-process-number' })
  assert.throws(() => normalizeExistingCnj('0'.repeat(20)), { code: 'invalid-process-number' })
})
test('listar só chama avisos, sem processo, teor, payload de documentos ou protocolo', async () => {
  const { api, calls } = make({ binding: { ...binding, science: 'unknown' } })
  assert.deepEqual(await api.listPending(session, route), [{ noticeId: 'n1', processNumber }])
  assert.deepEqual(calls, ['authorize', 'credentials:pgm-fixture', 'consultarAvisosPendentes', 'validate'])
  assert.deepEqual(Object.keys(api), ['listPending', 'openProcess'])
})
test('configuração desconhecida ou com ciência implícita impede consulta antes de ler credenciais', async () => {
  for (const science of ['unknown', 'on-process-access']) {
    const { api, calls } = make({ binding: { ...binding, science } })
    await assert.rejects(api.openProcess(session, { ...route, processNumber, intent: 'confirm-case' }), { code: 'possible-science' })
    assert.deepEqual(calls, [])
  }
})
test('ação explícita e vinculada ao processo, sem reaproveitar confirmação', async () => {
  const { api, calls } = make()
  await assert.rejects(api.openProcess(session, { ...route, processNumber }), { code: 'explicit-intent-required' })
  await assert.rejects(api.openProcess(session, { ...route, processNumber, intent: 'other' }), { code: 'explicit-intent-required' })
  assert.equal(calls.some(v => v.startsWith('credentials')), false)
  assert.deepEqual(await api.openProcess(session, { ...route, processNumber, intent: 'confirm-case' }), { processNumber, secrecyLevel: 1 })
  await assert.rejects(api.openProcess(session, { ...route, processNumber, intent: 'confirm-case' }), { code: 'explicit-intent-required' })
  assert.equal(calls.filter(v => v === 'consultarProcesso').length, 1)
})
test('instituição, grau, destino e identidade não podem ser substituídos na requisição', async () => {
  const { api, calls } = make()
  for (const mutation of [{ institutionId: 'outra' }, { degree: '2' }, { bindingId: 'outra' },
    { scope: 'personal' }, { subjectId: 'terceiro' }, { endpoint: 'https://invalid.example' }]) {
    await assert.rejects(api.listPending(session, { ...route, ...mutation }), { code: 'access-denied' })
  }
  await assert.rejects(api.listPending('other-session', route), { code: 'access-denied' })
  assert.deepEqual(calls, ['authorize'])
  const personal = make({ binding: { ...binding, scope: 'personal' }, authorize: async () => ({
    allowed: true, institutionId: 'p1', scope: 'personal', actorId: 'procurador-1', subjectId: 'procurador-2',
  }) })
  await assert.rejects(personal.api.listPending(session, route), { code: 'access-denied' })
  assert.deepEqual(personal.calls, [])
})
test('não devolve resultado de outro processo, sigilo não permitido ou XML não validado', async () => {
  for (const payload of [{ processNumber: 'other', secrecyLevel: 0 }, { processNumber, secrecyLevel: 5 },
    { processNumber }, { processNumber, secrecyLevel: '1' }]) {
    const { api } = make({ validateResponse: async () => payload })
    await assert.rejects(api.openProcess(session, { ...route, processNumber, intent: 'confirm-case' }), { code: 'response-restricted' })
  }
  const { api } = make({ validateResponse: async () => { throw new Error('PRIVATE-WIRE-DATA') } })
  await assert.rejects(api.listPending(session, route), { code: 'invalid-response', message: 'MNI: invalid-response' })
})
test('mesmo aviso não pode vir vinculado a processos diferentes', async () => {
  const alternateRaw = '0000002' + raw.slice(7)
  const alternateDv = String(98n - BigInt(alternateRaw + '00') % 97n).padStart(2, '0')
  const alternate = alternateRaw.slice(0, 7) + alternateDv + alternateRaw.slice(7)
  const { api } = make({ validateResponse: async () => ({
    notices: [
      { noticeId: 'ambiguous', visible: true, processNumber },
      { noticeId: 'ambiguous', visible: true, processNumber: alternate },
    ],
  }) })
  await assert.rejects(api.listPending(session, route), { code: 'invalid-response' })
})
