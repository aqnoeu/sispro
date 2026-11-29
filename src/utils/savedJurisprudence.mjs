
import {stjParagraphs} from './stjHighlight.mjs'
const clean=v=>typeof v==='string'?v.trim():''
const fold=v=>clean(v).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/gu,' ')
export function savedParagraphs(row){
 const text=clean(row.ementa)
 // Imported STJ files contain fixed-width line breaks; manually written paragraphs remain as entered.
 return row.fonteExterna==='STJ'?stjParagraphs(text):text.split(/\r\n|\r|\n/).map(s=>s.trim()).filter(Boolean)
}
export function savedTitle(row){return clean(row.numeroProcesso)||clean(row.casoReferencia)||'Precedente cadastrado'}
export function savedSource(row){const link=clean(row.link);try{const url=new URL(link);return ['https:','http:'].includes(url.protocol)?link:''}catch{return ''}}
export function savedCitation(row){
 const paragraphs=savedParagraphs(row)
 if(!paragraphs.length)throw Error('Ementa não informada.')
 const fields=[clean(row.tribunal),clean(row.numeroProcesso)||clean(row.casoReferencia),clean(row.orgaoJulgador),clean(row.relator)&&'Rel. '+clean(row.relator),clean(row.data)&&'Julgamento: '+clean(row.data),savedSource(row)].filter(Boolean)
 // Do not assign an official source, a court, or a license to a manual record.
 return [...paragraphs,...(fields.length?['('+fields.join(', ')+')']:[])].join('\n')
}
export function searchSavedPrecedents(rows,query='',uid='',mine=false,page=1){
 const terms=[...fold(query).matchAll(/"([^"]+)"|([^\s"]+)/g)].map(m=>m[1]||m[2])
 const matches=rows.filter(r=>!mine||!!uid&&r.createdByUid===uid).filter(r=>{
  const hay=fold([r.ementa,r.tribunal,r.numeroProcesso,r.relator,r.casoReferencia,r.tese,r.data,r.ano,r.orgaoJulgador,r.createdBy].filter(Boolean).join(' '))
  return terms.every(term=>hay.includes(term))
 }).sort((a,b)=>(Number(b.createdAtTs)||0)-(Number(a.createdAtTs)||0)||String(a.documentId||a.id).localeCompare(String(b.documentId||b.id)))
 const total=matches.length,current=Math.max(1,Math.min(page,Math.ceil(total/10)||1))
 return {rows:matches.slice((current-1)*10,current*10),total,page:current}
}
