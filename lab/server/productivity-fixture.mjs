// Fixture de homologação local: não conecta Drive, Supabase ou serviços judiciais.
import {validateActivity, summarize, activityKey} from '../../src/utils/productivity.mjs'
import {accessLevel} from '../../src/utils/mechanicAccess.js'

const fail = (status) => Object.assign(new Error('Operação indisponível.'), {status})
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
const monthOf = row => row.data.slice(0, 7)
const validMonth = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))
const validRevision = revision => typeof revision === 'string' && revision.length <= 64
const idOk = id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)
const MAX_ENTRIES = 250
const MAX_IMPORT = 50
const MAX_CLOSED = 24
const activityFields = ['data', 'categoria', 'processo', 'parte', 'atividade']

export function productivityFixtureAllowed(env, user) {
  return env.LAB_PRODUCTIVITY_FIXTURE_ENABLED === 'approved' &&
    env.LAB_SUPABASE_URL === 'https://fixture.supabase.co' &&
    env.LAB_SUPABASE_KEY === 'sb_publishable_fixture' &&
    /^https:\/\/127\.0\.0\.1:\d+$/.test(env.LAB_ORIGIN ?? '') &&
    user?.profileMode === 'standard' && accessLevel(user, 'processos') >= 1 && accessLevel(user, 'prazos') >= 1
}
function activity(value) {
  if (!exact(value, activityFields) || activityFields.some(key=>typeof value[key] !== 'string')) throw fail(400)
  try { return validateActivity(value) } catch { throw fail(400) }
}
const commands = Object.freeze({
  list: ['action'],
  save: ['action', 'expected', 'id', 'row'],
  remove: ['action', 'expected', 'id'],
  import: ['action', 'expected', 'rows'],
  close: ['action', 'expected', 'month'],
  suggest: ['action'],
  capture: ['action', 'expected', 'sourceId'],
})
function suggestions(workspace) {
  return Object.entries(workspace?.prazos ?? {}).flatMap(([id, row]) => {
    if (row?.minuta?.status !== 'concluida' || !row.processo || !row.item) return []
    const date = String(row.minuta.atualizadoEm ?? row.minuta.updatedAt ?? '').slice(0, 10)
    try {
      return [{ sourceId: id, ...validateActivity({data: date, categoria: 'Judicial', processo: row.processo, parte: row.parte, atividade: row.item}) }]
    } catch { return [] }
  })
}
export function productivityFixture(state, command, workspace, level, makeId=()=>crypto.randomUUID()) {
  const input = state ?? {revision:'0', rows:[], closed:{}}
  if (typeof command?.action !== 'string' || !Object.hasOwn(commands, command.action) ||
      !exact(command, commands[command.action])) throw fail(400)
  if (level < 1) throw fail(403)
  const view = next => ({...next, canWrite:level>=2, canDelete:level>=3})
  if (command.action === 'list') return { view:view(input) }
  if (command.action === 'suggest') return { view:suggestions(workspace).filter(row=>!input.rows.some(item=>item.sourceId===row.sourceId)) }
  if (level < 2) throw fail(403)
  if (!validRevision(command.expected) || command.expected !== input.revision) throw fail(409)
  const next = { revision: makeId(), rows: [...input.rows], closed: {...input.closed} }
  const open = row => { if (Object.hasOwn(next.closed, monthOf(row))) throw fail(409) }
  function add(row, sourceId=null) {
    open(row)
    if (next.rows.length >= MAX_ENTRIES) throw fail(413)
    next.rows.push({...row, id:makeId(), sourceId})
  }
  switch (command.action) {
    case 'save': {
      const row = activity(command.row)
      open(row)
      if (command.id === null) { add(row); break }
      if (!idOk(command.id)) throw fail(400)
      const index = next.rows.findIndex(item=>item.id===command.id)
      if (index < 0) throw fail(409)
      open(next.rows[index])
      next.rows[index] = {...next.rows[index], ...row}
      break
    }
    case 'remove': {
      if (level < 3) throw fail(403)
      if (!idOk(command.id)) throw fail(400)
      const row = next.rows.find(item=>item.id===command.id)
      if (!row) throw fail(409)
      open(row)
      next.rows = next.rows.filter(item=>item.id!==command.id)
      break
    }
    case 'import': {
      if (!Array.isArray(command.rows) || !command.rows.length || command.rows.length>MAX_IMPORT) throw fail(400)
      const keys = new Set(next.rows.map(activityKey))
      for (const item of command.rows) {
        const row = activity(item), key = activityKey(row)
        if (keys.has(key)) continue
        add(row); keys.add(key)
      }
      break
    }
    case 'capture': {
      if (typeof command.sourceId!=='string' || command.sourceId.length>100) throw fail(400)
      const row = suggestions(workspace).find(item=>item.sourceId===command.sourceId)
      if (!row || next.rows.some(item=>item.sourceId===command.sourceId)) throw fail(409)
      const {sourceId,...fields}=row
      add(fields, sourceId)
      break
    }
    case 'close': {
      if (level < 3) throw fail(403)
      if (!validMonth(command.month) || Object.hasOwn(next.closed, command.month) || !next.rows.some(row=>monthOf(row)===command.month)) throw fail(409)
      if (Object.keys(next.closed).length>=MAX_CLOSED) throw fail(413)
      next.closed[command.month] = summarize(next.rows, command.month)
      break
    }
  }
  return {write:next, view:view(next)}
}
