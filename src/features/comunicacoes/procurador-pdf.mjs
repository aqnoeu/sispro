// Extração local. As sugestões não autorizam nem registram qualquer operação judicial.
import {parsePjeIndex} from '../../utils/pjeIndex.js'
import {identifyPjePage} from '../../utils/splitProcessPdf.js'
const limitBytes=100*1024*1024, defaultPages=400
const ufPattern='AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO'
const clean=x=>String(x??'').replace(/[ \t\u00a0]+/g,' ').trim()
const normalized=x=>clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const initial=/\b(?:peticao inicial|exordial|peca vestibular|emenda (?:a|da) inicial|aditamento (?:a|da) inicial)\b/
const skip=/\b(?:certidao|decisao|sentenca|acordao|mandado|ato ordinatorio|oficio|procuracao|substabelecimento|documento de (?:comprovacao|identificacao)|comprovante|guia|recibo|termo de audiencia|intimacao|citacao|anexos?)\b/
const preferred=/\b(?:contestacao|manifestacao|contrarrazoes|recurso|embargos|impugnacao|agravo|peticao intermediaria|peticao intercorrente|pedido de reconsideracao|resposta (?:a|ao)|peticao de ciencia)\b/
const municipal=/\bprocurador(?:a)?(?:-geral| geral)? (?:municipal|do municipio)\b/
const otherRole=/\b(?:procurador(?:a)? (?:do estado|federal|da fazenda nacional)|advogad[oa] da parte autora|defensor(?:a)? publico|promotor(?:a)? de justica)\b/
const roleRx=/(?:Procurador(?:a)?(?:-Geral| Geral)?\s+(?:Municipal|do Munic[ií]pio|do Estado|Federal|da Fazenda Nacional)|Advogad[oa](?: da parte autora)?|Defensor(?:a)? P[uú]blico|Promotor(?:a)? de Justi[cç]a)/iu
const electronic=/^(?:documento[ \t]+)?assinado[ \t]+(?:eletr[oô]nicamente|digitalmente)[ \t]+por\s*:?\s*/i
const footer=/^(?:https?:\/\/|n[uú]mero do (?:documento|processo)|documento gerado|este documento foi gerado|consulta de documento|p[aá]gina \d)/i
const noise=/\b(?:autor[a]?|requerente|requerido|executad[oa]|parte|advogad[oa]s?|documento|oab|ministerio|municipio|prefeitura|tribunal|justica|codigo|processo|procuradoria|procurador(?:a)?|assuntos?|dados|julgador|promotor|defensor|apresenta|declara|representa|vem|conforme|nome|assinatura|assinado|eletronicamente|data|referencia|sistema)\b/
const ids=x=>typeof x==='string'&&/^\d{4,16}$/.test(x)
const dateText=/\b(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})[ T]\d{2}:\d{2}/
const sigBoundary=/\bOAB\b|O\s*\.\s*A\s*\.\s*B/i
const marker=text=>identifyPjePage(String(text??'').split(/\r?\n/).filter(x=>x.trim()).slice(-14).join('\n'))
const entry=(index,id)=>id?(index instanceof Map?index.get(id):Object.hasOwn(index??{},id)?index[id]:null):null
const lines=text=>String(text??'').split(/\r?\n/).map(clean).filter(Boolean)
function classify(meta,opening){
 const type=normalized(meta?.documentType??meta?.pjeType), title=normalized(meta?.title??meta?.pjeTitle)
 if(initial.test(type)||initial.test(title)||type==='inicial'||title==='inicial'||lines(opening).slice(0,22).some(s=>/^(?:peticao inicial(?: com pedido [\p{L} ]{1,70})?|peca vestibular|exordial)[:.]?$/u.test(normalized(s))))return 'skip'
 if(/^(?:anexos?|comprovante|guia|recibo|procuracao|substabelecimento)\b/.test(title))return 'skip'
 if(preferred.test(type))return 'candidate'
 if(skip.test(type))return 'skip'
 if(preferred.test(title))return 'candidate'
 if(skip.test(title))return 'skip'
 for(const raw of lines(opening).slice(0,22)){
  const s=normalized(raw).replace(/[:.;-]+$/,'').trim()
  if(s.length>92)continue
  if(/^(?:peticao inicial|peca vestibular|exordial|emenda (?:a|da) inicial|sentenca|certidao|decisao|intimacao|ato ordinatorio|procuracao|substabelecimento)\b/.test(s))return 'skip'
  if(/^(?:contestacao|manifestacao(?: sobre .{1,40})?|contrarrazoes(?: ao .{1,38})?|recurso(?: inominado| de apelacao| especial| extraordinario)?|embargos (?:de declaracao|a execucao)|impugnacao|agravo(?: interno| de instrumento)?|peticao intermediaria|peticao intercorrente|pedido de reconsideracao|resposta a intimacao)$/.test(s))return 'candidate'
 }
 return 'unknown'
}
function toISO(value){
 const m=String(value??'').match(/^(?:(\d{4})-(\d{2})-(\d{2})|(\d{2})\/(\d{2})\/(\d{4}))$/)
 if(!m)return null
 const y=Number(m[1]??m[6]),mo=Number(m[2]??m[5]),d=Number(m[3]??m[4])
 if(y<1900||d<1||d>31||mo<1||mo>12)return null
 const dt=new Date(Date.UTC(y,mo-1,d))
 return dt.getUTCMonth()+1===mo&&dt.getUTCDate()===d?dt.toISOString().slice(0,10):null
}
function name(value){
 const v=clean(value).replace(/^(?:Dr[.ªº]?|Dra[.ªº]?|Sr[a]?[.ªº]?)\s+/i,'')
 const parts=v.split(' ')
 return v.length>=7&&v.length<=105&&!noise.test(normalized(v))&&parts.length>=2&&parts.length<=9&&
  parts.every(p=>/^(?:da|das|de|do|dos|e|d['’][\p{L}]+|[\p{Lu}][\p{L}'’.-]+)$/u.test(p))?v:''
}
function credentials(raw){
 const text=String(raw??'').replace(/\bO\s*\.\s*A\s*\.\s*B\.?/gi,'OAB'), number='(?:\\d{1,3}(?:[.]\\d{3}){1,2}|\\d{1,10})(?:[-/]?[A-Z])?'
 const tail='(?:n\\s*[.º°o]*\\s*)?\\s*'
 const vari=[new RegExp('\\bOAB\\s*[/–—-]?\\s*('+ufPattern+')\\b\\s*[:\\-–—/]?\\s*'+tail+'('+number+')(?![\\d\\w./-])','gi'),
  new RegExp('\\bOAB\\s*[:\\-–—]?\\s*'+tail+'('+number+')\\s*[/–—-]?\\s*('+ufPattern+')\\b','gi')]
 const matches=new Map()
 for(const [i,re] of vari.entries())for(const m of text.matchAll(re)){
  const uf=m[i?2:1].toUpperCase(),oab=m[i?1:2].toUpperCase().replace(/[./-]/g,'')
  if(/^[0-9]{1,10}[A-Z]?$/.test(oab)&&!/^0+[A-Z]?$/.test(oab))matches.set(uf+':'+oab,{uf,oab})
 }
 return [...matches.values()]
}
function municipalOpening(text){
 const s=lines(String(text??'').slice(0,2800)).map(normalized).join('\n')
 return /^municipio de [\p{L} ]{2,65},\s*(?:ja qualificado[^,]{0,70},\s*)?(?:por (?:seu|sua) procurador|por intermedio d[eo] (?:seu|sua) procurador|representado por (?:seu|sua) procurador)/mu.test(s)
}
function municipalFlag(cargo,opening){
 const n=normalized(cargo)
 return municipal.test(n)?true:otherRole.test(n)?false:opening?true:null
}
function signatureRecords(page,opening){
 const rs=lines(page.texto),out=[]
 function emit({nome,registration,cargo,origin,date}){
  if(!nome)return
  const valid=credentials(registration)
  if(valid.length>1)return // Do not attribute other registrations in a common footer.
  if(!valid.length&&origin!=='assinatura-eletronica')return
  out.push({nome,oab:valid[0]?.oab??null,uf:valid[0]?.uf??null,cargo,timestamp:date,origem:origin,
   atuacaoMunicipal:municipalFlag(cargo,opening&&valid.length===1),page:page.pagina})
 }
 for(let i=Math.max(0,rs.length-22);i<rs.length;i++){
  const r=rs[i]
  if(!electronic.test(r))continue
  const remainder=r.replace(electronic,'')||rs[i+1]||''
  const nome=name(remainder.split(/\s+[-–—]\s+(?:\d|\bOAB\b)|\s+\bOAB\b|\s+\d{2}\/\d{2}\/\d{4}/i)[0])
  const adjacent=rs[i+1]&&!footer.test(rs[i+1])&&!electronic.test(rs[i+1])&&!marker(rs[i+1])?rs[i+1]:''
  const timestamp=(remainder+' '+adjacent).match(dateText)
  const eligibleAdjacent=adjacent.length<=110&&(!name(adjacent)||adjacent===remainder)?adjacent:''
  emit({nome,registration:remainder+' '+eligibleAdjacent,cargo:(remainder+' '+eligibleAdjacent).match(roleRx)?.[0]??null,
   origin:'assinatura-eletronica',date:timestamp?toISO(timestamp[1]):null})
 }
 const body=rs.filter(s=>!footer.test(s)&&!electronic.test(s)&&!marker(s))
 for(let i=Math.max(0,body.length-20);i<body.length;i++){
  const row=body[i], current=credentials(row)
  if(current.length!==1)continue
  const pre=row.split(sigBoundary)[0].replace(/\s*[-–—|,]\s*$/,'')
  // Inline name+OAB or standalone name, optionally followed by a standalone role first.
  const prev=body[i-1]??'', prevRole=prev.length<=100&&roleRx.test(prev)
  const nominee=name(pre)||name(prevRole?body[i-2]:prev)
  const next=body[i+1]??'', nextRole=next.length<=100?next.match(roleRx)?.[0]:null
  emit({nome:nominee,registration:row,cargo:prevRole?prev.match(roleRx)[0]:nextRole??null,origin:'texto',date:null})
 }
 return out
}
function toDocument(group,index){
 const meta=entry(index,group.id)
 if(classify(meta,group.pages[0]?.texto)!=='candidate')return null
 const opening=municipalOpening(group.pages[0]?.texto)
 const signatures=group.pages.flatMap(p=>signatureRecords(p,opening))
 if(!signatures.length)return null
 const merged=new Map()
 for(const sig of signatures){
  const same=signatures.filter(v=>normalized(v.nome)===normalized(sig.nome)&&v.oab&&v.uf)
  const identities=new Set(same.map(v=>v.uf+':'+v.oab))
  if(!sig.oab&&identities.size===1){sig.oab=same[0].oab;sig.uf=same[0].uf}
  else if(!sig.oab&&identities.size>1)continue
  const k=normalized(sig.nome)+':'+(sig.uf??'')+':'+(sig.oab??'')
  const old=merged.get(k)
  const win=!old||old.origem==='texto'&&sig.origem==='assinatura-eletronica'?sig:old
  const alternate=win===sig?old:sig
  merged.set(k,{...win,cargo:win.cargo??alternate?.cargo??null,atuacaoMunicipal:win.atuacaoMunicipal??alternate?.atuacaoMunicipal??null})
 }
 const values=[...merged.values()]
 const timestamp=new Set(signatures.map(s=>s.timestamp).filter(Boolean))
 const indexDate=/^(?:assinatura|juntada|protocolo)$/.test(normalized(meta?.indexDateKind))?toISO(meta?.indexDate):null
 return {id:group.id,pagina:values[0].page,data:indexDate??(timestamp.size===1?[...timestamp][0]:null),
  assinaturas:values.map(({timestamp:stamp,page,...rest})=>rest)}
}
/** Aceita páginas de texto já extraídas pelo chamador, sem acessar rede. */
export function extrairAtuacaoPaginas(pages,{index}={}){
 if(!Array.isArray(pages))throw Error('Páginas inválidas.')
 const marks=pages.map(p=>marker(p?.texto))
 if(!index){
  const first=marks.findIndex(Boolean)
  index=parsePjeIndex(pages.slice(0,first<0?0:first).map(p=>p.texto).join('\n'),marks.filter(Boolean).map(m=>m.id))
 }
 const groups=[]
 for(const [i,page] of pages.entries()){
  if(!Number.isSafeInteger(page?.pagina)||page.pagina<1||typeof page.texto!=='string'||!page.texto.trim())continue
  const tag=marks[i], last=groups.at(-1), id=ids(tag?.id)?tag.id:null
  if(id&&last?.id===id&&last.lastPage===page.pagina-1&&last.lastMarker===tag.page-1){
   last.pages.push(page);last.lastPage=page.pagina;last.lastMarker=tag.page
  }else groups.push({id,pages:[page],lastPage:page.pagina,lastMarker:tag?.page})
 }
 return groups.map(g=>toDocument(g,index)).filter(Boolean)
}

function coverDetails(pages){
 const found=new Set(),classes=new Set()
 for(const p of pages.slice(0,4)){
  if(marker(p.texto))break
  const text=lines(p.texto).slice(0,60).join('\n')
  if(!/\b(?:poder judiciario|processo judicial eletronico|pje|tribunal de justica)\b/.test(normalized(text.replace(/\n/g,' '))))continue
  const numbers=[...text.matchAll(/^(?:N[uú]mero(?:\s+do\s+processo)?|Processo(?:\s+Judicial)?(?:\s+n[º°.o])?)\s*:\s*(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})\s*$/gim)].map(m=>m[1])
  for(const number of numbers)found.add(number)
  if(numbers.length===1)for(const m of text.matchAll(/^Classe(?:[ \t]+processual)?[ \t]*:[ \t]*([^\n]+)$/gim)){
   const value=m[1].trim().replace(/[ \t]+/g,' ')
   if(value.length>0&&value.length<=160&&!/[\u0000-\u001f]/.test(value))classes.add(value)
  }
 }
 const processNumber=found.size===1?[...found][0]:null
 return {processNumber,...(processNumber&&classes.size===1?{processClass:[...classes][0]}:{})}
}
function textFromItems(items){
 const rows=new Map()
 for(const [i,item] of items.entries()){
  if(typeof item?.str!=='string'||!item.str.trim())continue
  const x=item.transform?.[4],y=item.transform?.[5]
  const k=Number.isFinite(y)?Math.round(y/2):-(100000+i)
  const line=rows.get(k)??[]
  line.push({x:Number.isFinite(x)?x:i,width:Number(item.width)||0,text:item.str})
  rows.set(k,line)
 }
 let result=''
 for(const [,row] of [...rows].sort(([a],[b])=>b-a)){
  row.sort((a,b)=>a.x-b.x)
  let right=null,line=''
  for(const item of row){line+=(right!==null&&item.x-right>13?'\t':' ')+item.text;right=item.x+item.width}
  result+=line.trim()+'\n'
  if(result.length>80000)throw Error('Página PDF excede o limite seguro de texto.')
 }
 return result
}
async function dataOf(file){
 if(file instanceof Uint8Array){
  if(!file.length||file.length>limitBytes)throw Error('Selecione um PDF de até 100 MB.')
  return file.slice()
 }
 if(!file||typeof file.arrayBuffer!=='function'||!Number.isFinite(file.size)||file.size<=0||file.size>limitBytes)throw Error('Selecione um PDF de até 100 MB.')
 const data=new Uint8Array(await file.arrayBuffer())
 if(!data.length||data.length>limitBytes)throw Error('Selecione um PDF de até 100 MB.')
 return data
}
async function openLocal(data){
 let mod
 if(typeof window==='undefined')mod=await import('pdfjs-dist/legacy/build/pdf.mjs')
 else{
  const [pkg,{default:workerUrl}]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  mod=pkg
  mod.GlobalWorkerOptions.workerSrc=workerUrl
 }
 return {task:mod.getDocument({data,isEvalSupported:false,useWorkerFetch:false,disableFontFace:true,enableXfa:false,
  stopAtErrors:true,disableAutoFetch:true,disableStream:true})}
}
const abort=signal=>{if(signal?.aborted)throw new DOMException('Leitura cancelada.','AbortError')}
function skipSet(index,grupos,total){
 const pages=new Set()
 if(!index||!Array.isArray(grupos))return pages
 for(const g of grupos){
  if(!ids(g?.id)||!Number.isSafeInteger(g.start)||!Number.isSafeInteger(g.end)||g.start<1||g.end>total||g.end<g.start)continue
  if(classify(entry(index,g.id))==='skip')for(let i=g.start;i<=g.end;i++)pages.add(i)
 }
 return pages
}
/**
 * Seleciona e extrai em memória; não divide, grava, transmite nem rasteriza os autos.
 * onProgress recebe páginas visitadas (incluindo puladas) e total.
 */
export async function extrairAtuacaoProcuradorPdf(file,{index,grupos,signal,onProgress=()=>{},maxPages=defaultPages}={}){
 abort(signal)
 if(!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>2000)throw Error('Limite de páginas inválido.')
 const data=await dataOf(file)
 if(new TextDecoder().decode(data.subarray(0,5))!=='%PDF-')throw Error('Arquivo PDF inválido.')
 abort(signal)
 const {task}=await openLocal(data)
 const destroyed=()=>{void task.destroy().catch(()=>{})}
 signal?.addEventListener('abort',destroyed,{once:true})
 try{
  abort(signal)
  const pdf=await task.promise
  const skipPages=skipSet(index,grupos,pdf.numPages),pages=[]
  let paginasLidas=0,paginasPuladas=0,paginasSemTexto=0,visited=0
  onProgress(0,pdf.numPages)
  for(let pagina=1;pagina<=pdf.numPages;pagina++){
   abort(signal)
   if(skipPages.has(pagina)){paginasPuladas++;visited=pagina;if(pagina%10===0||pagina===pdf.numPages)onProgress(pagina,pdf.numPages);continue}
   if(paginasLidas>=maxPages)break
   const page=await pdf.getPage(pagina)
   try{
    const content=await page.getTextContent()
    abort(signal)
    const texto=textFromItems(content.items)
    if(!texto.trim())paginasSemTexto++
    pages.push({pagina,texto})
   }finally{page.cleanup()}
   paginasLidas++;visited=pagina
   if(pagina===1||pagina%10===0||pagina===pdf.numPages)onProgress(pagina,pdf.numPages)
  }
  abort(signal)
  if(visited&&visited<pdf.numPages&&visited%10!==0)onProgress(visited,pdf.numPages)
  return {documents:extrairAtuacaoPaginas(pages,{index}),diagnostics:{paginasLidas,paginasPuladas,paginasSemTexto,
   totalPaginas:pdf.numPages,limiteAtingido:visited<pdf.numPages,ocrDisponivel:false,...coverDetails(pages)}}
 }catch(e){abort(signal);throw e}
 finally{signal?.removeEventListener('abort',destroyed);try{await task.destroy()}catch{abort(signal)}}
}
