
import {minutaSchema as s,readMinutaDocument,documentPayload} from './minutaDocument.mjs'
import {formatPetition,effectiveRules,presetRules} from './petitionRules.mjs'
const clean=v=>typeof v==='string'?v.trim():''
export function representedEntity(loaded,context){
 const explicit=clean(loaded.processo?.enteRepresentado)||clean(loaded.prazo?.enteRepresentado)
 if(explicit)return explicit
 const name=clean(context?.institution)
 if(/^(município|municipio|estado)\s+d[eo]\s+\S/i.test(name))return name
 const match=name.match(/^procuradoria(?:\s+geral)?\s+(d[eo]\s+(?:município|municipio|estado)\s+d[eo]\s+.+)$/i)
 return match?match[1].replace(/^d[eo]\s+/i,''):''
}
export function initialMinuta(loaded,catalog={entries:[],context:{}}){
 if(loaded.prazo.minuta!=null||!loaded.canWrite)return readMinutaDocument(loaded.prazo.minuta)
 const p=loaded.processo||{},r=loaded.prazo||{},context=catalog.context||{}
 const field=(v,key)=>clean(v)||'{{'+key+'}}'
 const org=field(p.orgao,'orgao'),number=field(p.numero||r.processo||r.numeroProcesso,'processo'),party=field(r.parte||p.parte,'parte'),entity=field(representedEntity(loaded,context),'ente_representado'),piece=field(r.item,'peca')
 const address=/^ao ju[ií]zo\b|^excelent[ií]ssim|^merit[ií]ssim/i.test(org)?org:'AO JUÍZO DE '+org
 const paragraph=(role,text,attrs={})=>s.nodes.paragraph.create({legalRole:role,...attrs},text?s.text(text):null)
 const doc=s.nodes.doc.create(null,[
  paragraph('address',address),
  paragraph('case','Processo n.º '+number),
  paragraph('body',entity+', por sua representação judicial, vem, respeitosamente, apresentar a presente peça:',{align:'justify'}),
  paragraph('title',piece),
  paragraph('body','Parte contrária/interessada: '+party,{align:'justify'}),
  paragraph('body','')
 ])
 // A default opening exists for every institution; configured rules override defaults, including disabled rules.
 const preset=presetRules(),defaults=Object.fromEntries(['addressBold','caseBold','caseGap','titleBox'].map(k=>[k,preset[k]]))
 const rules={...defaults,...effectiveRules(catalog.entries||[]).rules}
 const result=formatPetition(doc,rules);documentPayload(result);return result
}
