import { createReadClient222 } from '../src/utils/mniReadClient222.mjs'

const LIST = 'listarAvisos'
const OPEN = 'consultarProcesso'
const KEYS = new Set(['bindingId', 'institutionId', 'court', 'degree'])
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/
const RAW_CNJ = /^\d{20}$/
const MASKED_CNJ = /^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/
const COURT = /^[A-Z0-9]{2,12}$/

function fail(code) {
  return Object.assign(new Error('MNI: ' + code), { code })
}

export function normalizeExistingCnj(value) {
  if (typeof value !== 'string' || !((value.length === 20 && RAW_CNJ.test(value)) ||
      (value.length === 25 && MASKED_CNJ.test(value)))) throw fail('invalid-process-number')
  const n = value.replace(/\D/g, '')
  const ordered = n.slice(0, 7) + n.slice(9) + n.slice(7, 9)
  if (/^0{20}$/.test(n) || BigInt(ordered) % 97n !== 1n) throw fail('invalid-process-number')
  return n
}

function normalizeBinding(binding) {
  if (!binding || !ID.test(binding.bindingId ?? '') || !ID.test(binding.institutionId ?? '') ||
      !COURT.test(binding.court ?? '') || !['1', '2'].includes(binding.degree) ||
      binding.version !== '2.2.2' || !['personal', 'institutional'].includes(binding.scope) ||
      !['separate', 'on-process-access', 'unknown'].includes(binding.science)) throw fail('invalid-config')
  const { bindingId, institutionId, court, degree, scope, science, version } = binding
  return Object.freeze({ bindingId, institutionId, court, degree, scope, science, version })
}

function project(response, action, processNumber, access) {
  if (action === OPEN) {
    if (!response || response.processNumber !== processNumber ||
        !Number.isInteger(response.secrecyLevel) || response.secrecyLevel < 0 ||
        response.secrecyLevel > 5 || !access.allowedSecrecyLevels?.includes(response.secrecyLevel)) {
      throw fail('response-restricted')
    }
    // This is metadata only. Nothing here grants access to an attachment, a URL or the file store.
    return Object.freeze({ processNumber, secrecyLevel: response.secrecyLevel })
  }

  if (!Array.isArray(response?.notices) || response.notices.length > 10000) throw fail('invalid-response')
  const seen = new Map()
  const out = []
  for (const row of response.notices) {
    // The adapter must decide publication/disclosure permissions explicitly. Fail closed if absent.
    if (row?.visible !== true) continue
    if (typeof row.noticeId !== 'string' || !ID.test(row.noticeId)) throw fail('invalid-response')
    let number
    try { number = normalizeExistingCnj(row.processNumber) } catch { throw fail('invalid-response') }
    const previous = seen.get(row.noticeId)
    if (previous && previous !== number) throw fail('invalid-response')
    if (previous) continue
    seen.set(row.noticeId, number)
    out.push(Object.freeze({ noticeId: row.noticeId, processNumber: number }))
  }
  return Object.freeze(out)
}

/**
 * Server-only entry point. Trusted adapters inject server-verified authorization,
 * credentials, the exchange and a schema-validation/projection adapter.
 * This module registers no endpoint and has no real-network implementation.
 *
 * authorize must check the current session/membership and the exact action, scope
 * and case, including sigilo. checkIntent must consume a fresh, one-use, case-bound
 * confirmation from an authenticated user action. Neither trusts browser roles.
 * validateResponse must validate XML against the pinned contract before mapping,
 * and scope notices and their visibility to the authenticated subject.
 */
export function createMniPolicy222({ binding, authorize, checkIntent, getCredentials, exchange, validateResponse, Parser } = {}) {
  const config = normalizeBinding(binding)
  if (![authorize, checkIntent, getCredentials, exchange, validateResponse, Parser].every(fn => typeof fn === 'function')) {
    throw fail('invalid-config')
  }

  async function run(action, session, input) {
    if (session == null || !input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => !KEYS.has(key) && !(action === OPEN && ['processNumber', 'intent'].includes(key))) ||
        [...KEYS].some(key => input[key] !== config[key])) throw fail('access-denied')
    // A "read" may perfect an outstanding notice. No exception for a manual click in this client.
    if (action === OPEN && config.science !== 'separate') throw fail('possible-science')
    const processNumber = action === OPEN ? normalizeExistingCnj(input.processNumber) : null
    const intent = action === OPEN ? input.intent : null
    const requestContext = Object.freeze({ ...config, action, processNumber })

    let access
    try { access = await authorize(session, requestContext) } catch { throw fail('access-denied') }
    if (access?.allowed !== true || typeof access.actorId !== 'string' || !ID.test(access.actorId) ||
        access.institutionId !== config.institutionId || access.scope !== config.scope ||
        typeof access.subjectId !== 'string' || !ID.test(access.subjectId) ||
        (config.scope === 'personal' && access.subjectId !== access.actorId) ||
        (action === OPEN && (access.processNumber !== processNumber ||
          !Array.isArray(access.allowedSecrecyLevels) || !access.allowedSecrecyLevels.length))) throw fail('access-denied')
    const allowedSecrecyLevels = action === OPEN ? Object.freeze([...access.allowedSecrecyLevels]) : null
    const actor = Object.freeze({ actorId: access.actorId, subjectId: access.subjectId })

    if (action === OPEN) {
      if (typeof intent !== 'string' || !ID.test(intent)) throw fail('explicit-intent-required')
      let confirmed
      try { confirmed = await checkIntent(session, intent, requestContext, actor) } catch { throw fail('explicit-intent-required') }
      if (confirmed !== true) throw fail('explicit-intent-required')
    }
    let credentials
    try { credentials = await getCredentials(requestContext, actor) } catch { throw fail('credential-unavailable') }
    if (!credentials) throw fail('credential-unavailable')

    const client = createReadClient222({ Parser, exchange: request => exchange(requestContext, request) })
    const xml = action === LIST ? await client.listarAvisos(credentials) :
      await client.consultarProcesso(credentials, { numeroProcesso: processNumber })
    let response
    try { response = await validateResponse(requestContext, xml, actor) } catch { throw fail('invalid-response') }
    return project(response, action, processNumber, { allowedSecrecyLevels })
  }

  return Object.freeze({
    listPending: (session, input) => run(LIST, session, input),
    openProcess: (session, input) => run(OPEN, session, input),
  })
}
