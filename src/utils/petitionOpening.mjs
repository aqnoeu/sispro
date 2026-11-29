
import {SCOPE_ORDER} from './petitionRules.mjs'
const clean=v=>typeof v==='string'?v.trim():''
export const normalizePiece=v=>clean(v).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ')
export const openingFields={ente_representado:'Ente representado',representacao:'Representação judicial',enderecamento:'Endereçamento formal',orgao:'Órgão judicial',processo:'Número do processo',parte:'Parte',peca:'Tipo da peça',fundamento:'Fundamento legal',id_decisao:'ID da decisão',id_documento:'ID do documento'}
export const DEFAULT_BEFORE='{{ente_representado}}, já qualificado nos autos, {{representacao}}, vem, respeitosamente{{fundamento}}, apresentar'
const suffix=', pelos fatos e fundamentos jurídicos a seguir expostos.'
const law=s=>s+' do Código de Processo Civil'
const template=(label,basis,after)=>({label,basis,after,before:DEFAULT_BEFORE})
// CPC (Lei 13.105/2015), arts. 335, 1009, 1010 §1, 1015, 1019 II, 1021 §2, 1022, 1023 §2.
// https://www2.camara.leg.br/legin/fed/lei/2015/lei-13105-16-marco-2015-780273-normaatualizada-pl.html
export const DEFAULT_OPENINGS=Object.fromEntries([
 template('Contestação',law('art. 335'),'à pretensão deduzida por {{parte}}'+suffix),
 template('Apelação',law('art. 1.009'),'em face da sentença impugnada, conforme as razões a seguir expostas.'),
 template('Contrarrazões à apelação',law('art. 1.010, § 1º'),'ao recurso interposto por {{parte}}'+suffix),
 template('Embargos de declaração',law('art. 1.022'),'em face da decisão de ID {{id_decisao}}'+suffix),
 template('Contrarrazões aos embargos de declaração',law('art. 1.023, § 2º'),'opostos por {{parte}}'+suffix),
 template('Agravo de instrumento',law('art. 1.015'),'em face da decisão de ID {{id_decisao}}'+suffix),
 template('Contrarrazões ao agravo de instrumento',law('art. 1.019, II'),'interposto por {{parte}}'+suffix),
 template('Agravo interno',law('art. 1.021'),'em face da decisão de ID {{id_decisao}}'+suffix),
 template('Contrarrazões ao agravo interno',law('art. 1.021, § 2º'),'interposto por {{parte}}'+suffix),
 template('Manifestação','','nos autos em referência, em atenção à comunicação de ID {{id_documento}}, pelas razões a seguir expostas.')
].map(t=>[normalizePiece(t.label),t]))
export const GENERIC_OPENING=template('Outras peças','','nos autos em referência, em relação a {{parte}}, pelas razões a seguir expostas.')
const token=/\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g
function validateText(v,max,allowEmpty=false){
 if(typeof v!=='string'||v.length>max||(!allowEmpty&&!v.trim())||/[\r\n\u0000-\u001f]/u.test(v))throw Error('Texto de abertura inválido.')
}
export function validateOpening(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Estrutura de abertura inválida.')
 for(const [k,v] of Object.entries(value)){
  if(['entity','representation','address'].includes(k)){validateText(v,500);if(k!=='address'&&/[{}]/.test(v))throw Error('Nome ou representação inválidos.')}
  else if(k==='pieces'){
   if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>60)throw Error('Tipos de peça inválidos.')
   for(const [key,t] of Object.entries(v)){
    if(!key||key.length>120||key!==normalizePiece(key)||['__proto__','constructor','prototype'].includes(key)||!t||typeof t!=='object'||Array.isArray(t))throw Error('Tipo de peça inválido.')
    if(Object.keys(t).some(k=>!['label','basis','before','after'].includes(k)))throw Error('Campo de peça inválido.')
    validateText(t.label,120);if(normalizePiece(t.label)!==key)throw Error('Nome da peça divergente.')
    validateText(t.basis,500,true);validateText(t.before,1800);validateText(t.after,1800)
    for(const x of [t.before,t.after])for(const m of x.matchAll(token))if(!Object.hasOwn(openingFields,m[1]))throw Error('Variável desconhecida: '+m[1])
    if(t.basis&&!t.before.includes('{{fundamento}}')&&!t.after.includes('{{fundamento}}'))throw Error('Inclua {{fundamento}} no texto para usar o fundamento cadastrado.')
   }
  }else throw Error('Campo de abertura inválido.')
 }
 if(value.address)for(const m of value.address.matchAll(token))if(!['orgao','enderecamento','processo'].includes(m[1]))throw Error('Variável de endereçamento inválida: '+m[1])
 return value
}
export function effectiveOpening(entries=[]){
 const out={pieces:{...DEFAULT_OPENINGS}}
 for(const scope of SCOPE_ORDER){
  const records=entries.filter(e=>e.kind==='model'&&e.scope===scope&&e.payload?.petition?.general===true)
  if(records.length>1)throw Error('Existe mais de um padrão geral neste escopo.')
  const raw=records[0]?.payload?.petition?.opening
  if(raw===undefined)continue
  const v=validateOpening(raw)
  for(const k of ['entity','representation','address'])if(Object.hasOwn(v,k))out[k]=v[k]
  Object.assign(out.pieces,v.pieces||{})
 }
 return out
}
export function substituteOpening(template,values){return String(template).replace(token,(all,k)=>Object.hasOwn(values,k)?values[k]:all)}
export function formalAddress(value,numero='',piece=''){
 const raw=clean(value)
 if(!raw)return '{{orgao}}'
 const upper=s=>s.toLocaleUpperCase('pt-BR')
 // Appeals requiring a different court cannot safely use a first-instance court.
 if(['agravo de instrumento','contrarrazoes ao agravo de instrumento','agravo interno','contrarrazoes ao agravo interno'].includes(normalizePiece(piece))&&!/tribunal|c[âa]mara|turma|relator/i.test(raw))return '{{enderecamento}}'
 if(/^(ao ju[ií]zo|ao tribunal|ao desembargador|ao relator|excelent[ií]ssim|merit[ií]ssim)/i.test(raw))return upper(raw)
 const m=raw.match(/^(?:ju[ií]zo de\s+)?(.+?)\s+[-–]\s+((?:\d+[ªº.]?\s*)?vara\b.+|juizado\b.+)$/i)
 if(m){const city=m[1].trim(),court=m[2].trim(),uf=/\/[A-Z]{2}$/i.test(city)?'':/\.8\.08\.\d{4}$/.test(numero)?'/ES':'';return upper('AO JUÍZO '+(/^juizado/i.test(court)?'DO ':'DA ')+court+' DA COMARCA DE '+city+uf)}
 if(/^(?:\d+[ªº.]?\s*)?vara\b/i.test(raw))return upper('AO JUÍZO DA '+raw)
 if(/^juizado\b/i.test(raw))return upper('AO JUÍZO DO '+raw)
 if(/^tribunal\b/i.test(raw))return upper('AO '+raw)
 // Do not guess gender, jurisdiction or add a first-instance form to an unknown court.
 return '{{enderecamento}}'
}
