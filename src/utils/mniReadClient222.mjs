import { OPS, SOAP, SERVICE, TYPES, soapAction } from './mniContract222.mjs'

const [AVISOS, , PROCESSO] = OPS
const CNJ_FORMATTED = /^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/
const CNJ_RAW = /^\d{20}$/
const BAD_XML_CHAR = /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u
const MAX_XML = 8 * 1024 * 1024

function fail(code) {
  const error = new Error('MNI: ' + code)
  error.code = code
  return error
}

function text(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || BAD_XML_CHAR.test(value)) {
    throw fail('invalid-input')
  }
  return value.replace(/[&<>"'\r]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '\r': '&#13;',
  })[char])
}

function number(value) {
  if (typeof value !== 'string' || !((value.length === 20 && CNJ_RAW.test(value)) || (value.length === 25 && CNJ_FORMATTED.test(value)))) {
    throw fail('invalid-process-number')
  }
  return value.replace(/\D/g, '')
}

export function prepareRead222(operation, credentials, query = {}) {
  if (operation !== AVISOS && operation !== PROCESSO) throw fail('operation-blocked')
  if (!query || typeof query !== 'object' || Array.isArray(query)) throw fail('invalid-input')
  const allowed = operation === PROCESSO ? ['numeroProcesso', 'movimentos', 'incluirCabecalho', 'incluirDocumentos', 'documentos', 'dataReferencia'] : []
  if (Object.keys(query).some(key => !allowed.includes(key))) throw fail('invalid-input')

  const field = (name, value) => `<t:${name}>${value}</t:${name}>`
  const id = text(credentials?.idConsultante, 256)
  const secret = text(credentials?.senhaConsultante, 4096)
  let fields = field('idConsultante', id) + field('senhaConsultante', secret)
  if (operation === PROCESSO) {
    const { numeroProcesso, movimentos = true, dataReferencia, incluirDocumentos, documentos } = query
    const incluirCabecalho = query.incluirCabecalho ?? (incluirDocumentos === undefined && documentos === undefined ? true : undefined)
    if (typeof movimentos !== 'boolean' ||
        [incluirCabecalho, incluirDocumentos].filter(v => v !== undefined).some(v => typeof v !== 'boolean') ||
        [incluirCabecalho, incluirDocumentos, documentos].filter(v => v !== undefined).length !== 1 ||
        (documentos !== undefined && (!Array.isArray(documentos) || documentos.length < 1 || documentos.length > 20 ||
          new Set(documentos).size !== documentos.length))) throw fail('invalid-input')
    if (dataReferencia !== undefined && (typeof dataReferencia !== 'string' || !/^\d{14}$/.test(dataReferencia))) throw fail('invalid-input')
    fields += field('numeroProcesso', number(numeroProcesso))
    if (dataReferencia !== undefined) fields += field('dataReferencia', dataReferencia)
    fields += field('movimentos', movimentos)
    if (incluirCabecalho !== undefined) fields += field('incluirCabecalho', incluirCabecalho)
    if (incluirDocumentos !== undefined) fields += field('incluirDocumentos', incluirDocumentos)
    if (documentos !== undefined) for (const id of documentos) fields += field('documento', text(id, 120))
  }
  return {
    headers: {
      'Content-Type': 'text/xml; charset=utf-8',
      SOAPAction: '"' + soapAction(operation) + '"',
    },
    body: `<s:Envelope xmlns:s="${SOAP}" xmlns:m="${SERVICE}" xmlns:t="${TYPES}"><s:Body><m:${operation}>${fields}</m:${operation}></s:Body></s:Envelope>`,
  }
}

function named(node, ns, name) {
  return node?.namespaceURI === ns && node.localName === name
}
function elements(node) {
  return Array.from(node.childNodes).filter(child => child.nodeType === 1)
}

export function parseRead222(operation, xml, Parser) {
  if (operation !== AVISOS && operation !== PROCESSO) throw fail('operation-blocked')
  if (typeof xml !== 'string' || xml.length > MAX_XML || /<!\s*(DOCTYPE|ENTITY)\b/i.test(xml) ||
      typeof Parser !== 'function') throw fail('invalid-response')
  let doc
  try {
    doc = new Parser().parseFromString(xml, 'application/xml')
  } catch {
    throw fail('invalid-response')
  }
  const root = doc?.documentElement
  if (doc?.doctype || !named(root, SOAP, 'Envelope') || doc.getElementsByTagName('parsererror').length) {
    throw fail('invalid-response')
  }
  const envelope = elements(root)
  const soapBody = envelope.at(-1)
  if (!named(soapBody, SOAP, 'Body') || envelope.length > 2 ||
      (envelope.length === 2 && !named(envelope[0], SOAP, 'Header'))) throw fail('invalid-response')
  const contents = elements(soapBody)
  if (contents.length !== 1) throw fail('invalid-response')
  const response = contents[0]
  if (named(response, SOAP, 'Fault')) throw fail('soap-fault')
  if (!named(response, SERVICE, operation + 'Resposta')) throw fail('invalid-response')
  const fields = elements(response)
  const flags = fields.filter(node => named(node, TYPES, 'sucesso'))
  if (flags.length !== 1 || fields[0] !== flags[0] || elements(flags[0]).length) {
    throw fail('invalid-response')
  }
  switch (flags[0].textContent.trim()) {
    case 'true':
    case '1':
      // Caller maps the authorized response separately; no attachment or message goes to logs.
      return response
    case 'false':
    case '0':
      throw fail('refused')
    default:
      throw fail('invalid-response')
  }
}

// No endpoint, default transport, persistence, or automatic retry. Keep outside the browser
// bundle when eventually wired to real credentials. Never point development tests at a court.
export function createReadClient222({ exchange, Parser } = {}) {
  if (typeof exchange !== 'function' || typeof Parser !== 'function') throw fail('invalid-config')
  async function execute(operation, credentials, query) {
    const request = prepareRead222(operation, credentials, query)
    let xml
    try {
      xml = await exchange(request)
    } catch {
      // Never surface network errors that may include URLs, credentials or judicial contents.
      throw fail('transport-error')
    }
    return parseRead222(operation, xml, Parser)
  }
  return Object.freeze({
    listarAvisos: credentials => execute(AVISOS, credentials),
    consultarProcesso: (credentials, query) => execute(PROCESSO, credentials, query),
  })
}
