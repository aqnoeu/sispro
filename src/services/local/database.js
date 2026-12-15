import {mergeMniCatalog} from '../../utils/mniCaseView.mjs'
import {normalizeProfessional} from '../../utils/professionalProfile.mjs'
import {canOpenRoute} from '../../utils/mechanicAccess.js'
// Offline document store. Electron persists the data in its per-user directory.
const key = 'sipro-local-v1'
const bridge = () => globalThis.siproStorage
let cloud = null
export function configureCloud(adapter) { cloud = adapter }
let demoMode = false
let previewOnly = false
let demoData = {}
export function setDemoMode(enabled) { demoMode = previewOnly || enabled }
export function initializePreview(seed) { previewOnly = true; demoMode = true; demoData = clone(seed) }
const read = () => { if (cloud) throw new Error('Armazenamento local bloqueado na Web.'); return demoMode ? clone(demoData) : bridge() ? bridge().read() : JSON.parse(globalThis.localStorage.getItem(key) || '{}') }
const write = (data) => { if (cloud) throw new Error('Armazenamento local bloqueado na Web.'); if (demoMode) { demoData = clone(data); return } return bridge() ? bridge().write(data) : globalThis.localStorage.setItem(key, JSON.stringify(data)) }
const listeners = new Set()
const clone = (value) => JSON.parse(JSON.stringify(value))
const notify = () => { for (const listener of [...listeners]) queueMicrotask(listener) }
export const database = Object.freeze({ local: true })
export const collection = (_db, name) => ({ name })
export const doc = (dbOrCollection, name, id) => dbOrCollection.name ? { name: dbOrCollection.name, id: name || globalThis.crypto.randomUUID() } : { name, id: id || globalThis.crypto.randomUUID() }
export const where = (field, operator, value) => ({ type: 'where', field, operator, value })
export const or = (...constraints) => ({ type: 'or', constraints })
export const orderBy = (field, direction = 'asc') => ({ type: 'orderBy', field, direction })
export const limit = (count) => ({ type: 'limit', count })
export const query = (ref, ...constraints) => ({ ...ref, constraints })
export const arrayUnion = (...items) => ({ __siproArrayUnion: items })
const snapshot = (id, data) => ({ id, exists: () => data !== undefined, data: () => data === undefined ? undefined : clone(data) })
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function matches(row, rule) {
  if (rule.type === 'or') return rule.constraints.some(c => matches(row, c))
  const value = row[rule.field]
  switch (rule.operator) {
    case '==': return equal(value, rule.value)
    case '!=': return !equal(value, rule.value)
    case 'in': return rule.value.some(x => equal(value, x))
    case 'array-contains': return Array.isArray(value) && value.some(x => equal(x, rule.value))
    case '<': return value < rule.value
    case '<=': return value <= rule.value
    case '>': return value > rule.value
    case '>=': return value >= rule.value
    default: throw new Error('Filtro local não suportado: ' + rule.operator)
  }
}
function resolve(ref, data) {
  const rows = Object.hasOwn(data, ref.name) ? data[ref.name] : {}
  if (ref.id) return snapshot(ref.id, Object.hasOwn(rows, ref.id) ? rows[ref.id] : undefined)
  let entries = Object.entries(rows)
  const constraints = ref.constraints || []
  for (const rule of constraints.filter(c => c.type === 'where' || c.type === 'or')) entries = entries.filter(([, row]) => matches(row, rule))
  for (const rule of constraints.filter(c => c.type === 'orderBy').reverse()) entries.sort((a, b) => { const x = a[1][rule.field], y = b[1][rule.field]; const comparison = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'pt-BR'); return rule.direction === 'desc' ? -comparison : comparison })
  for (const rule of constraints.filter(c => c.type === 'limit')) entries = entries.slice(0, rule.count)
  const docs = entries.map(([id, data]) => snapshot(id, data))
  return { docs, empty: docs.length === 0, size: docs.length }
}
export async function getDocs(ref) {
 if(!cloud)return resolve(ref,read())
 const state=await cloud.read()
 let data=state.data
 // Virtual rows are added only to collection reads, never to the individual workspace or write payloads.
 if(ref.name==='processos'&&import.meta.env?.VITE_MNI_AUTOS_ENABLED==='approved'){
   try{const {rows,uid}=await cloud.mniCatalog();cloud.assertSession(state.session);data=mergeMniCatalog(data,rows,uid)}
   catch{cloud.assertSession(state.session)}
 }
 return resolve(ref,data)
}
export function onSnapshot(ref, callback, error) {
  let active = true
  let sequence = 0
  const listener = async () => { if (!active) return; const request=++sequence; try { const value=await getDocs(ref); if (active && request===sequence) callback(value) } catch (e) { if (active && request===sequence) { if (error) error(e); else console.error(e) } } }
  listeners.add(listener); queueMicrotask(listener)
  return () => { active = false; listeners.delete(listener) }
}
function safeKey(value) { if (typeof value !== 'string' || !value || ['__proto__','constructor','prototype'].includes(value)) throw new Error('Identificador inválido.'); return value }
function apply(data, ref, payload, merge, remove = false) {
  const name = safeKey(ref.name), id = safeKey(ref.id)
  if (!Object.hasOwn(data, name)) data[name] = {}
  const table = data[name]
  if (remove) { delete table[id]; return }
  const prior = Object.hasOwn(table, id) ? table[id] : {}
  const next = merge ? { ...prior } : {}
  for (const [k, v] of Object.entries(payload)) {
    safeKey(k)
    if (v && typeof v === 'object' && Array.isArray(v.__siproArrayUnion)) {
      const arr = Array.isArray(prior[k]) ? [...prior[k]] : []
      for (const item of v.__siproArrayUnion) if (!arr.some(x => equal(x, item))) arr.push(item)
      next[k] = arr
    } else if (v !== undefined) next[k] = v
  }
  table[id] = next
}
async function commit(operations) { if (!operations.length) return; const state=cloud?await cloud.read():null; const data=state?state.data:read(); for (const op of operations) apply(data, ...op); if (state) await cloud.write(state,data); else write(data); notify() }
export async function setDoc(ref, data, options = {}) { await commit([[ref, data, !!options.merge]]) }
export async function addDoc(ref, data) { const target = doc(ref); await setDoc(target, data); return target }
export async function deleteDoc(ref) { await commit([[ref, {}, false, true]]) }
export function writeBatch() { const ops = []; return { set(ref, data, options = {}) { ops.push([ref, data, !!options.merge]); return this }, delete(ref) { ops.push([ref, {}, false, true]); return this }, async commit() { await commit(ops) } } }

// Conditional existing-row operation: a single workspace read and revision-checked write.
// Never recreates a deleted record. The callback checks ownership and document revision.
export async function inspectExistingDoc(ref, inspect) {
  const name=safeKey(ref.name),id=safeKey(ref.id)
  const state=cloud?await cloud.read():null, data=state?state.data:read()
  const row=Object.hasOwn(data[name]||{},id)?data[name][id]:null
  if(!row)throw new Error('Registro não localizado ou acesso revogado.')
  return inspect(clone(row),data,state?.levels)
}
export async function updateExistingDoc(ref, patchFor) {
  const name=safeKey(ref.name),id=safeKey(ref.id)
  const state=cloud?await cloud.read():null,data=state?state.data:read()
  const row=Object.hasOwn(data[name]||{},id)?data[name][id]:null
  if(!row)throw new Error('Registro não localizado ou acesso revogado.')
  const patch=patchFor(clone(row),data,state?.levels)
  apply(data,ref,patch,true)
  if(state)await cloud.write(state,data);else write(data)
  notify()
  return clone(data[name][id])
}

// Multiple existing rows, one revision-checked workspace write. All validation precedes mutation.
export async function updateExistingDocs(refs, patchesFor) {
  const state=cloud?await cloud.read():null,data=state?state.data:read()
  const rows=refs.map(ref=>{
    const name=safeKey(ref.name),id=safeKey(ref.id)
    if(!Object.hasOwn(data[name]||{},id))throw Error('Registro não localizado ou acesso revogado.')
    return clone(data[name][id])
  })
  const patches=patchesFor(rows,data,state?.levels)
  if(!Array.isArray(patches)||patches.length!==refs.length)throw Error('Operação inválida.')
  refs.forEach((ref,i)=>{if(patches[i])apply(data,ref,patches[i],true)})
  if(state)await cloud.write(state,data);else write(data)
  notify()
}

export async function libraryOperation(user,action,entry={}){
 if(cloud)return cloud.minutaLibrary(action,entry)
 // Offline/demo is a single-device personal library; never simulate institutional sharing.
 const data=read(),rows=data.minutaLibrary||{},uid=String(user.uid||'')
 if(!uid)throw Error('Usuário inválido.')
 const context={key:'offline:'+uid,name:user.displayName,role:user.role,institution:user.workspace,uid,canWrite:true,canShare:false,canCabinet:false}
 if(action==='list')return {context,entries:Object.values(rows).filter(x=>x.owner_uid===uid)}
 if(entry.contextKey!==context.key)throw Error('Contexto alterado. Atualize a biblioteca.')
 if(action==='save'){
  if(entry.scope!=='personal')throw Error('Compartilhamento exige uma conta institucional.')
  const prior=entry.id?rows[entry.id]:null
  if(entry.id&&(!prior||prior.owner_uid!==uid||prior.revision!==entry.revision||prior.kind!==entry.kind))throw Error('Acesso revogado ou conflito.')
  if(!prior&&Object.values(rows).filter(x=>x.owner_uid===uid).length>=100)throw Error('Limite de 100 itens.')
  if(JSON.stringify(entry.payload).length>800000)throw Error('Modelo acima do limite.')
  const id=prior?.id||crypto.randomUUID(),result={id,owner_uid:uid,scope:'personal',kind:entry.kind,title:entry.title,payload:entry.payload,revision:crypto.randomUUID(),updated_at:new Date().toISOString()}
  apply(data,{name:'minutaLibrary',id},result,false);write(data);notify();return result
 }
 if(action==='delete'){const prior=rows[entry.id];if(!prior||prior.owner_uid!==uid||prior.revision!==entry.revision)throw Error('Acesso revogado ou conflito.');apply(data,{name:'minutaLibrary',id:entry.id},{},false,true);write(data);notify();return {deleted:true}}
 throw Error('Operação inválida.')
}

export async function searchDjen(user,query){
 if(!cloud||!user?.isCloud||user.isDemo||!['standard','pgm'].includes(user.profileMode)||!canOpenRoute(user,'/minutas'))
  throw Error('Consulta ao DJEN não autorizada.')
 return cloud.searchDjen(query)
}

export async function mniConnectionOperation(user,action,entry={}){
 if(!cloud||!user?.isCloud||user.isDemo||user.profileMode!=='standard'||!canOpenRoute(user,'/minutas'))
  throw Error('Conexão MNI não autorizada.')
 return cloud.mniConnection(action,entry)
}

export async function mniPollGrantOperation(user,action,entry={}){
 if(!cloud||!user?.isCloud||user.isDemo||user.profileMode!=='standard'||!canOpenRoute(user,'/minutas'))
  throw Error('Autorização de avisos indisponível.')
 return cloud.mniPollGrant(action,entry)
}

const professionalDemo=new Map()
export async function professionalOperation(user,action,entry={}){
 if(!user||!canOpenRoute(user,'/minutas')||!['read','save'].includes(action))throw Error('Perfil profissional não autorizado.')
 if(cloud)return cloud.professionalProfile(action,entry)
 const contextKey=['local',user.uid,user.profileMode||'',user.sectorId||''].join(':')
 const key='sispro-professional-v1:'+contextKey
 const ephemeral=previewOnly||demoMode||user.isDemo
 let current=ephemeral?professionalDemo.get(key):JSON.parse(globalThis.localStorage.getItem(key)||'null')
 if(!current)current={profile:{},revision:null}
 if(action==='save'){
  if(entry.contextKey!==contextKey||entry.revision!==current.revision)throw Error('Perfil alterado. Reabra a página.')
  current={profile:normalizeProfessional(entry.profile),revision:crypto.randomUUID()}
  if(ephemeral)professionalDemo.set(key,current);else globalThis.localStorage.setItem(key,JSON.stringify(current))
 }
 return {...current,contextKey,canSign:false,canProtocol:false,operationsEnabled:false}
}
