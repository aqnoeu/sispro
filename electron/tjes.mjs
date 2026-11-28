// Public TJES portal adapter. No credentials, no HTML rendering or TLS overrides.
export const PORTAL = 'https://sistemas.tjes.jus.br/consulta-jurisprudencia/'
export const CORES = Object.freeze({pje2g:'Acórdãos (PJe)',pje2g_mono:'Decisões monocráticas',pje1g:'Primeiro grau',legado:'Jurisprudência legada',turma_recursal_legado:'Turmas Recursais (legado)'})
const str = value => typeof value==='string' ? value.trim() : Array.isArray(value) ? value.filter(x=>typeof x==='string').join('\n').trim() : ''
const field=(doc,...names)=>names.map(n=>str(doc[n])).find(Boolean)||''
export function buildSearchURL({core,query,page=1}={}){
  if(!Object.hasOwn(CORES,core)||!Number.isInteger(page)||page<1||page>100)throw Error('Parâmetros de pesquisa inválidos.')
  const q=str(query)
  if(q.length<3||q.length>240||!/[\p{L}\p{N}]/u.test(q))throw Error('Informe entre 3 e 240 caracteres de pesquisa.')
  const digits=q.replace(/\D/g,'')
  const cnj=/^[\d.-]+$/.test(q)&&digits.length===20
  const n=cnj?digits.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6'):null
  const plain=q.replace(/[+!(){}\[\]^~*?:\\/|&-]/g,' ').replace(/\s+/g,' ').trim()
  if(!cnj&&((plain.match(/"/g)||[]).length%2||!plain))throw Error('Revise os termos e as aspas da pesquisa.')
  return PORTAL+'api/search?'+new URLSearchParams({core,q:n?'nr_processo:"'+n+'"':plain,page:String(page),per_page:'10'})
}
export function normalizeResults(data,core){
  if(!Object.hasOwn(CORES,core)||!Array.isArray(data?.docs)||data.docs.length>10)throw Error('Formato de resposta do TJES não reconhecido.')
  const rows=data.docs.map((doc,i)=>{
    if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('Documento do TJES inválido.')
    return {id:String(i),core,tribunal:'TJES',numeroProcesso:field(doc,'nr_processo'),ementa:field(doc,'ementa'),inteiroTeor:field(doc,'inteiro_teor','acordao','decisao'),relator:field(doc,'relator','nome_relator','magistrado','nome_magistrado'),orgao:field(doc,'orgao_julgador','ds_orgao_julgador'),data:field(doc,'data_julgamento','dt_julgamento'),link:PORTAL}
  })
  if(rows.some(r=>!r.ementa&&!r.inteiroTeor))throw Error('O TJES retornou documentos sem texto reconhecido; consulte o portal.')
  const total=[data.total,data.numFound,data.total_results].find(v=>Number.isSafeInteger(v)&&v>=0)
  return {rows,total:total??null}
}
export async function searchTJES(params,fetcher=globalThis.fetch){
  const url=buildSearchURL(params)
  const response=await fetcher(url,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(!response.ok)throw Error('Consulta TJES indisponível (HTTP '+response.status+').')
  if(!response.headers.get('content-type')?.toLowerCase().includes('json'))throw Error('O TJES não retornou JSON.')
  const reader=response.body?.getReader()
  if(!reader)throw Error('Resposta vazia do TJES.')
  const decoder=new TextDecoder();let size=0,raw=''
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8*1024*1024){await reader.cancel();throw Error('Resposta do TJES excedeu o limite permitido.')}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
  return normalizeResults(JSON.parse(raw),params.core)
}
export function citation(row){
  if(!row.ementa||!row.numeroProcesso)throw Error('Ementa ou número não disponibilizado pela fonte.')
  return row.ementa+'\n(TJES, processo nº '+row.numeroProcesso+[row.orgao,row.relator?'Rel. '+row.relator:'',row.data?'Julgamento: '+row.data:''].filter(Boolean).map(x=>', '+x).join('')+'. Fonte: '+PORTAL+')'
}
export function draftRecord(row){
  if(!row.ementa||!row.numeroProcesso)throw Error('Ementa ou número não disponibilizado pela fonte.')
  return {ementa:row.ementa,tribunal:'TJES',relator:row.relator,data:row.data,ano:(row.data.match(/\b\d{4}\b/)||[])[0]||'',numeroProcesso:row.numeroProcesso,link:PORTAL,textoBruto:row.inteiroTeor||row.ementa,fonteExterna:'TJES',baseExterna:row.core,orgaoJulgador:row.orgao}
}
