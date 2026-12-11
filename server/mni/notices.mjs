import { DATA, TYPES } from '../../src/utils/mniContract222.mjs'
import { createReadClient222 } from '../../src/utils/mniReadClient222.mjs'

const idShape = /^[0-9]{15}$/
const cnjShape = /^[0-9]{20}$/
const types = Object.freeze({ CIT:'Citação', INT:'Intimação', NOT:'Notificação', VIS:'Vista', URG:'Urgente', PTA:'Pauta' })
const elements = node => Array.from(node.childNodes).filter(el=>el.nodeType===1)
function exact(parent, namespace, name) {
 const found=elements(parent).filter(n=>n.namespaceURI===namespace&&n.localName===name)
 if(found.length!==1)throw Error('Aviso MNI inválido.')
 return found[0]
}
function dateOk(s) {
 if(!/^\d{14}$/.test(s))return false
 const iso=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+'T'+s.slice(8,10)+':'+s.slice(10,12)+':'+s.slice(12)+'Z'
 const t=Date.parse(iso)
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,19)===iso.slice(0,19)
}
function cnjOk(n) {
 return cnjShape.test(n)&&n!=='0'.repeat(20)&&BigInt(n.slice(0,7)+n.slice(9)+n.slice(7,9))%97n===1n
}
const idDoc=s=>String(s??'').replace(/[.\/-]/g,'')
// Minimal positive allowlist. Do not copy names, documents, message, or hidden cases.
export function projectPendingNotices(response, recipient) {
 if(!/^[0-9A-Z]{14}$/.test(recipient))throw Error('Destinatário MNI indisponível.')
 const [status,message,...notices]=elements(response)
 if(status?.namespaceURI!==TYPES||status?.localName!=='sucesso'||message?.namespaceURI!==TYPES||
    message?.localName!=='mensagem'||elements(message).length||notices.length>1000)
  throw Error('Resposta MNI inválida.')
 const rows=new Map(), observed=new Set()
 let skipped=0
 for(const notice of notices){
  if(notice.namespaceURI!==TYPES||notice.localName!=='aviso'||elements(notice).length!==3)throw Error('Aviso MNI inválido.')
  const target=exact(exact(notice,DATA,'destinatario'),DATA,'pessoa')
  const header=exact(notice,DATA,'processo')
  const at=exact(notice,DATA,'dataDisponibilizacao').textContent.trim()
  const id=notice.getAttribute('idAviso'), process=header.getAttribute('numero')
  const secrecy=header.getAttribute('nivelSigilo'), cls=header.getAttribute('classeProcessual')
  const type=notice.getAttribute('tipoComunicacao')||''
  if(!idShape.test(id)||!cnjOk(process)||!dateOk(at)||!/^[0-5]$/.test(secrecy)||
    !/^[0-9]{1,10}$/.test(cls)||type&&!Object.hasOwn(types,type))throw Error('Aviso MNI inválido.')
  if(observed.has(id))throw Error('Identificador MNI repetido no lote.')
  observed.add(id)
  if(secrecy!=='0'||idDoc(target.getAttribute('numeroDocumentoPrincipal'))!==recipient){skipped++;continue}
  rows.set(id,{id,process,classCode:cls,type,availableAt:at})
 }
 return {rows:[...rows.values()],skipped}
}
export async function syncPendingNotices({ credentials, recipient, Parser, exchange, persist }) {
 // No dispatch by arbitrary operation name. Only the list operation can reach transport.
 const response=await createReadClient222({Parser,exchange}).listarAvisos(credentials)
 const {rows,skipped}=projectPendingNotices(response,recipient)
 const result=await persist(rows)
 if(!Number.isInteger(result?.added)||result.added<0||result.added>rows.length)throw Error('Importação não confirmada.')
 return {added:result.added,existing:rows.length-result.added,skipped}
}
