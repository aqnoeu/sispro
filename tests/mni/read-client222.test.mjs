import test from 'node:test'
import assert from 'node:assert/strict'
import { DOMParser } from '@xmldom/xmldom'
import { OPS, SOAP, SERVICE, TYPES, request222 } from '../../src/utils/mniContract222.mjs'
import { createReadClient222, prepareRead222, parseRead222 } from '../../src/utils/mniReadClient222.mjs'

const [avisos, teor, processo, entrega] = OPS
const credentials = { idConsultante: 'FIXTURE-ONLY', senhaConsultante: 'FIXTURE-NOT-A-CREDENTIAL' }
const fixture = '00000000000000000000'
const parse = xml => new DOMParser().parseFromString(xml, 'application/xml')
const body = xml => parse(xml).getElementsByTagNameNS(SOAP, 'Body')[0].firstChild
const fields = node => Array.from(node.childNodes).map(field => [field.namespaceURI, field.localName, field.textContent])
function response(op, payload) {
  return `<?xml version="1.0"?><soap:Envelope xmlns:soap="${SOAP}" xmlns:m="${SERVICE}" xmlns:t="${TYPES}"><soap:Header/><soap:Body><m:${op}Resposta>${payload}</m:${op}Resposta></soap:Body></soap:Envelope>`
}

test('avisos e processo: requisições correspondem aos exemplos 2.2.2 previamente validados', () => {
  for (const [op, query] of [[avisos, {}], [processo, { numeroProcesso: '0000000-00.0000.0.00.0000' }]]) {
    const request = prepareRead222(op, credentials, query)
    assert.equal(request.headers.SOAPAction, '"' + SERVICE + op + '"')
    assert.equal(body(request.body).namespaceURI, SERVICE)
    assert.equal(body(request.body).localName, op)
    assert.deepEqual(fields(body(request.body)), fields(body(request222(op))))
  }
})

test('escape preserva valores de credenciais e bloqueia parâmetros não previstos', () => {
  const stamp = 'fictício & < > " \' \r'
  const request = prepareRead222(avisos, { ...credentials, senhaConsultante: stamp })
  assert.equal(body(request.body).lastChild.textContent, stamp)
  assert.throws(() => prepareRead222(avisos, credentials, { idConsultante: 'outro' }), { code: 'invalid-input' })
  assert.throws(() => prepareRead222(processo, credentials, { numeroProcesso: fixture + '\n' }), { code: 'invalid-process-number' })
  assert.throws(() => prepareRead222(processo, credentials, { numeroProcesso: fixture, movimentos: 'true' }), { code: 'invalid-input' })
  assert.throws(() => prepareRead222(avisos, { ...credentials, senhaConsultante: '\x00' }), { code: 'invalid-input' })
  for (const op of [teor, entrega, 'confirmarRecebimento']) {
    assert.throws(() => prepareRead222(op, credentials), { code: 'operation-blocked' })
  }
})

test('cliente aceita respostas SOAP injetadas para as duas consultas', async () => {
  const calls = []
  const client = createReadClient222({ Parser: DOMParser, exchange: async ({ body: xml }) => {
    const operation = body(xml).localName
    calls.push(operation)
    return response(operation, '<t:sucesso>1</t:sucesso><t:mensagem>FIXTURE</t:mensagem>')
  } })
  assert.equal((await client.listarAvisos(credentials)).localName, avisos + 'Resposta')
  assert.equal((await client.consultarProcesso(credentials, { numeroProcesso: fixture })).localName, processo + 'Resposta')
  assert.deepEqual(calls, [avisos, processo])
  assert.deepEqual(Object.keys(client), ['listarAvisos', 'consultarProcesso'])
})

test('falhas não expõem conteúdo nem geram reenvio', async () => {
  let calls = 0
  const c = createReadClient222({ Parser: DOMParser, exchange: async () => {
    calls++
    throw new Error('detalhes privados fictícios')
  } })
  await assert.rejects(c.listarAvisos(credentials), { code: 'transport-error', message: 'MNI: transport-error' })
  assert.equal(calls, 1)
  const refused = response(avisos, '<t:sucesso>false</t:sucesso><t:mensagem>DETALHE PRIVADO</t:mensagem>')
  assert.throws(() => parseRead222(avisos, refused, DOMParser), { code: 'refused', message: 'MNI: refused' })
  const fault = `<s:Envelope xmlns:s="${SOAP}"><s:Body><s:Fault><faultstring>DETALHE PRIVADO</faultstring></s:Fault></s:Body></s:Envelope>`
  assert.throws(() => parseRead222(avisos, fault, DOMParser), { code: 'soap-fault', message: 'MNI: soap-fault' })
  for (const bad of [
    response(processo, '<t:sucesso>true</t:sucesso>'),
    response(avisos, '<t:sucesso>true</t:sucesso><t:sucesso>false</t:sucesso>'),
    response(avisos, '<sucesso>true</sucesso>'),
    response(avisos, '<t:sucesso><x/>true</t:sucesso>'),
    '<!DOCTYPE abc>' + refused,
    '<unclosed>',
  ]) assert.throws(() => parseRead222(avisos, bad, DOMParser), { code: 'invalid-response' })
})

test('interpreta os mesmos envelopes fictícios validados contra os esquemas originais', async () => {
  const { readSamples } = await import('./generate-read-222-samples.mjs')
  for (const fixture of readSamples.replies) {
    if (fixture.label.endsWith('recusa')) {
      assert.throws(() => parseRead222(fixture.op, fixture.body, DOMParser), { code: 'refused' })
      continue
    }
    const node = parseRead222(fixture.op, fixture.body, DOMParser)
    if (fixture.op === avisos) {
      assert.equal(node.getElementsByTagNameNS(TYPES, 'aviso').length, fixture.label.endsWith('dois avisos') ? 2 : 0)
    } else assert.equal(node.getElementsByTagNameNS(TYPES, 'processo').length, 1)
  }
})
