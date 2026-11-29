import {stjParagraphs} from './stjHighlight.mjs'
export const PORTAL='https://scon.stj.jus.br/SCON/'
export const DATA_PORTAL='https://dadosabertos.web.stj.jus.br/group/jurisprudencia'
const clean=v=>typeof v==='string'?v.trim():''
const fold=v=>clean(v).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
const date=v=>/^\d{8}$/.test(clean(v))?v.slice(6,8)+'/'+v.slice(4,6)+'/'+v.slice(0,4):''
export function normalizeSTJ(doc,source,extraction){
 if(!doc||typeof doc!=='object'||!clean(doc.id)||!clean(doc.ementa)||!clean(doc.numeroProcesso))throw Error('Espelho STJ inválido.')
 return {id:clean(doc.id),tribunal:'STJ',numeroProcesso:[clean(doc.siglaClasse),clean(doc.numeroProcesso)].filter(Boolean).join(' '),registro:clean(doc.numeroRegistro),orgao:clean(doc.nomeOrgaoJulgador),relator:clean(doc.ministroRelator),data:date(doc.dataDecisao),ordem:clean(doc.dataDecisao),publicacao:clean(doc.dataPublicacao),ementa:clean(doc.ementa),decisao:clean(doc.decisao),tese:clean(doc.teseJuridica),tema:clean(doc.tema),source,extraction}
}
export function searchSTJ(rows,query,page=1){
 const q=fold(query)
 if(q.length<3||q.length>240||!Number.isInteger(page)||page<1||!/[\p{L}\p{N}]/u.test(q))throw Error('Informe entre 3 e 240 caracteres.')
 const terms=[...q.matchAll(/"([^"]+)"|([^\s"]+)/g)].map(m=>m[1]||m[2])
 if((q.match(/"/g)||[]).length%2||!terms.length)throw Error('Revise as aspas.')
 const results=rows.filter(r=>{const hay=fold([r.numeroProcesso,r.registro,r.orgao,r.relator,r.ementa,r.decisao,r.tese,r.tema].filter(Boolean).join(' '));return terms.every(t=>hay.includes(t))}).sort((a,b)=>b.ordem.localeCompare(a.ordem)||a.id.localeCompare(b.id))
 return {rows:results.slice((page-1)*10,page*10),total:results.length,page}
}
export function citation(row){
 if(!row.ementa||!row.numeroProcesso)throw Error('Ementa ou processo não informado.')
 return row.ementa+'\n(STJ, '+row.numeroProcesso+[row.orgao,row.relator?'Rel. '+row.relator:'',row.data?'Julgamento: '+row.data:'',row.publicacao].filter(Boolean).map(v=>', '+v).join('')+'. Fonte: STJ — Dados Abertos, espelho '+row.id+', '+row.source+', licença CC BY.)'
}
// Keep the raw citation and indexed source intact; normalize only the copy/insertion representation.
export function formattedCitation(row){
 const raw=citation(row),reference=raw.slice(row.ementa.length+1).replace(/\s+/gu,' ').trim()
 return [...stjParagraphs(row.ementa),reference].join('\n')
}
export function draftRecord(row){
 return {ementa:row.ementa,tribunal:'STJ',relator:row.relator,data:row.data,ano:row.data.slice(-4),numeroProcesso:row.numeroProcesso,link:row.source,textoBruto:[row.ementa,row.decisao].filter(Boolean).join('\n\n'),fonteExterna:'STJ',baseExterna:'Espelhos de acórdãos · '+row.extraction,orgaoJulgador:row.orgao}
}
