export function normalizeProcessQuery(value) {
  const input = String(value ?? '').trim()
  if (!/^[0-9.\-\s]+$/.test(input)) return null
  const digits = input.replace(/[.\-\s]/g, '')
  return digits.length === 20 ? digits : null
}

// Takes only rows already visible in the active workspace. Never look in other
// workspaces or treat a shared CNJ as evidence that two records are the same.
export function findWorkspaceProcess(rows, digits) {
  if (!digits || !Array.isArray(rows)) return null
  const matches = rows.filter(row => normalizeProcessQuery(row?.numero) === digits)
  if (matches.length !== 1) return null
  const row = matches[0]
  const text = value => typeof value === 'string' ? value.trim() : ''
  return { number: text(row.numero), responsible: text(row.responsavel), cabinet: text(row.gabineteNome ?? row.cabinetName) }
}
