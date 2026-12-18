import {createHash} from 'node:crypto'
import {DATA,TYPES} from '../../src/utils/mniContract222.mjs'
import {createReadClient222} from '../../src/utils/mniReadClient222.mjs'

const idOk=v=>typeof v==='string'&&/^[0-9A-Za-z_.:-]{1,120}$/.test(v)
const numberOk=v=>typeof v==='string'&&/^\d{20}$/.test(v)&&BigInt(v.slice(0,7)+v.slice(9)+v.slice(7,9))%97n===1n
const hash=v=>createHash('sha256').update(v).digest('hex')
const elements=n=>Array.from(n.childNodes).filter(x=>x.nodeType===1)
const all=(n,ns,name)=>elements(n).filter(x=>x.namespaceURI===ns&&x.localName===name)
const invalid=()=>Error('Resposta de autos MNI inválida ou não autorizada.')
function one(node,ns,name,required=true){
 const fields=all(node,ns,name)
 if(fields.length>1 || (required&&!fields.length))throw invalid()
 return fields[0]
}
function timestamp(value){
 if(!/^\d{14}$/.test(value))throw invalid()
 const iso=value.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/,'$1-$2-$3T$4:$5:$6')
 const d=new Date(iso+'Z')
 if(!Number.isFinite(+d)||d.toISOString().slice(0,19)!==iso)throw invalid()
 return value // no timezone is provided by MNI
}
function publicItem(node){
 const value=node.getAttribute('nivelSigilo')
 if(value&&!/^[0-5]$/.test(value))throw invalid()
 return value==='0'
}
function readPdf(content){
 if(elements(content).length)throw invalid() // MTOM and encrypted/opaque payloads are not supported here
 const base=content.textContent.replace(/[ \t\r\n]/g,'')
 if(!base||base.length>6_000_000||base.length%4!==0||!(/^[A-Za-z0-9+/]+={0,2}$/).test(base))throw invalid()
 const bytes=Buffer.from(base,'base64')
 if(bytes.toString('base64')!==base||bytes.subarray(0,5).toString()!=='%PDF-'||!/%%EOF\s*$/.test(bytes.subarray(-1024).toString('latin1')))throw invalid()
 return bytes
}

export function projectCase(response,number,{readDocuments=false,selectedIds}={}){
 if(!numberOk(number))throw invalid()
 const process=one(response,TYPES,'processo')
 const header=one(process,DATA,'dadosBasicos')
 if(header.getAttribute('numero')!==number)throw invalid()
 if(!publicItem(header))throw Object.assign(invalid(),{code:'case-restricted'})
 const classCode=header.getAttribute('classeProcessual')
 if(!/^\d{1,10}$/.test(classCode))throw invalid()
 const moves=all(process,DATA,'movimento'),parts=all(process,DATA,'documento')
 if(moves.length>5000||parts.length>500)throw invalid()
 const movements=new Map(),documents=new Map(),withdrawn={documents:new Set(),movements:new Set()}
 let restricted=0
 for(const row of moves){
  if(!publicItem(row)){const id=row.getAttribute('identificadorMovimento');if(idOk(id))withdrawn.movements.add(id);restricted++;continue}
  const at=timestamp(row.getAttribute('dataHora'))
  const national=one(row,DATA,'movimentoNacional',false),local=one(row,DATA,'movimentoLocal',false)
  if(Boolean(national)===Boolean(local))throw invalid()
  const code=national?.getAttribute('codigoNacional')||local?.getAttribute('codigoMovimento')
  if(!/^\d{1,10}$/.test(code))throw invalid()
  const uid=row.getAttribute('identificadorMovimento')
  // Without a stable external ID, don't collapse distinct same-second movements.
  if(!idOk(uid)){restricted++;continue}
  const move={id:uid,at,code,table:national?'CNJ':'local'}
  if(movements.has(uid))throw invalid()
  movements.set(uid,move)
 }
 // Never copy extensions, raw XML or names. Skip linked attachments of unknown access.
 const stack=parts.map(node=>({node,parent:null,depth:0}))
 for(let i=0;i<stack.length;i++){
  const {node,parent,depth}=stack[i]
  if(!publicItem(node)){const id=node.getAttribute('idDocumento');if(idOk(id))withdrawn.documents.add(id);restricted++;continue}
  if(depth>8||stack.length>500)throw invalid()
  const id=node.getAttribute('idDocumento')
  if(!idOk(id)||documents.has(id))throw invalid()
  if(selectedIds&&!selectedIds.has(id))continue
  const type=node.getAttribute('tipoDocumento')
  if(!idOk(type))throw invalid()
  let sha=node.getAttribute('hash')?.toLowerCase()||null
  if(sha&&!/^[0-9a-f]{64}$/.test(sha))throw invalid()
  const at=node.getAttribute('dataHora')
  const mime=node.getAttribute('mimetype')?.trim().toLowerCase()||null
  const content=one(node,DATA,'conteudo',false)
  let bytes
  if(readDocuments&&content&&(!mime||mime==='application/pdf')){
   bytes=readPdf(content)
   const actual=hash(bytes)
   if(sha&&sha!==actual)throw invalid()
   sha=actual
  }
  documents.set(id,{id,type,at:at?timestamp(at):null,parent,sha,mime,bytes})
  for(const child of all(node,DATA,'documentoVinculado'))stack.push({node:child,parent:id,depth:depth+1})
 }
 return {number,classCode,movements:[...movements.values()],documents:[...documents.values()],restricted,withdrawn}
}

// Intentionally takes a transport, not a public URL or browser-supplied SOAP.
// The integration must establish that consulting cases does not register science
// for this binding, before invoking either metadata or binary consultation.
export async function synchronizeCase({ Parser, exchange, credentials, caseRef, store, allowsSeparatedScience=false }){
 if(allowsSeparatedScience!==true||caseRef?.court!=='TJES'||!['1','2'].includes(caseRef.degree)||
    typeof caseRef.institution!=='string'||!numberOk(caseRef.number))throw Error('Consulta de autos não liberada.')
 const client=createReadClient222({Parser,exchange})
 const {number}=caseRef
 const partial=projectCase(await client.consultarProcesso(credentials,{numeroProcesso:number}),number)
 const keys=await store.lookup(caseRef)
 const known=keys?.documents||new Map()
 const docs=new Map()
 // Explicit selection avoids asking again for binaries already saved in the institutional Drive.
 // Metadata may not list any documents with incluirCabecalho. Only then use bounded date-based delta.
 if(partial.documents.length){
  const needed=partial.documents.filter(d=>!d.sha||known.get(d.id)!==d.sha).map(d=>d.id)
  for(let at=0;at<needed.length;at+=20){
   const ids=new Set(needed.slice(at,at+20))
   const res=projectCase(await client.consultarProcesso(credentials,{numeroProcesso:number,movimentos:false,documentos:[...ids]}),number,{readDocuments:true,selectedIds:ids})
   partial.restricted+=res.restricted
   for(const id of res.withdrawn.documents)partial.withdrawn.documents.add(id)
   for(const doc of res.documents){
    const expected=partial.documents.find(x=>x.id===doc.id)
    if(expected.sha&&doc.sha&&expected.sha!==doc.sha)throw invalid()
    docs.set(doc.id,doc)
   }
  }
 }else{
  const options={numeroProcesso:number,movimentos:false,incluirDocumentos:true}
  if(keys?.through)options.dataReferencia=timestamp(keys.through)
  const res=projectCase(await client.consultarProcesso(credentials,options),number,{readDocuments:true})
  for(const doc of res.documents)docs.set(doc.id,doc)
  partial.restricted+=res.restricted
  for(const id of res.withdrawn.documents)partial.withdrawn.documents.add(id)
 }
 const changed=[...docs.values()].filter(x=>x.bytes&&known.get(x.id)!==x.sha)
 const missing=[...new Set([...partial.documents.filter(x=>!x.sha||known.get(x.id)!==x.sha).map(x=>x.id),...docs.keys()])]
   .filter(id=>{const d=docs.get(id);return !d?.bytes&&!(d?.sha&&known.get(id)===d.sha)})
 // One scoped storage commit must preserve prior movements/files and make retries idempotent.
 // A missing or restricted piece is never marked received by this function.
 return store.commit(caseRef,{number,classCode:partial.classCode,movements:partial.movements,documents:changed,missing,restricted:partial.restricted,withdrawnDocuments:[...partial.withdrawn.documents],withdrawnMovements:[...partial.withdrawn.movements]})
}
