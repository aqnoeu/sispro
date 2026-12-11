export function normalizeProcessQuery(value) {
  const input = String(value ?? '').trim()
  if (!/^[0-9.\-\s]+$/.test(input)) return null
  const digits = input.replace(/[.\-\s]/g, '')
  return digits.length === 20 ? digits : null
}

// Only these fields are rendered; never accept a URL from the server.
export function parseHeaderSearchResult(row, digits) {
  if (row === null) return null
  if (!row || !['full', 'restricted'].includes(row.kind) || normalizeProcessQuery(row.number) !== digits)
    throw Error('Resposta de busca inválida.')
  const read = (value, limit) => typeof value === 'string' ? value.slice(0, limit).trim() : ''
  const basic = { kind: row.kind, number: read(row.number, 40), responsible: read(row.responsible, 180) }
  if (row.kind === 'restricted') return basic
  if (normalizeProcessQuery(row.routeNumber) !== digits || row.routeNumber.length > 40)
    throw Error('Resultado sem rota válida.')
  return { ...basic, routeNumber: row.routeNumber, party: read(row.party, 240),
    caseClass: read(row.caseClass, 160), caseValue: read(row.caseValue, 48) }
}
