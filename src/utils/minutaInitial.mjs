
import {minutaSchema as s,readMinutaDocument,documentPayload} from './minutaDocument.mjs'
import {effectiveIdentity} from './documentIdentity.mjs'
import {signatureLines} from './professionalProfile.mjs'
import {formatPetition,effectiveRules,presetRules} from './petitionRules.mjs'
import {effectiveOpening,formalAddress,normalizePiece,GENERIC_OPENING,substituteOpening} from './petitionOpening.mjs'
const clean=v=>typeof v==='string'?v.trim():''
export function representedEntity(loaded,context,opening={}){
 const explicit=clean(loaded.processo?.enteRepresentado)||clean(loaded.prazo?.enteRepresentado)||clean(opening.entity)
 if(explicit)return explicit
 const name=clean(context?.institution)
 if(/^(município|municipio|estado)\s+d[eo]\s+\S/i.test(name))return name
 const match=name.match(/^procuradoria(?:\s+geral)?\s+(d[eo]\s+(?:município|municipio|estado)\s+d[eo]\s+.+)$/i)
 return match?match[1].replace(/^d[eo]\s+/i,''):''
}
function entityText(name){if(!name)return '{{ente_representado}}';return (/^(município|municipio|estado)\b/i.test(name)?'O ':'')+name.toLocaleUpperCase('pt-BR')}
function representation(name){return /^(o\s+)?munic[ií]pio\b/i.test(name)?'por seu Procurador Municipal':/^(o\s+)?estado\b/i.test(name)?'por seu Procurador do Estado':'por sua representação judicial'}
export function initialMinuta(loaded,catalog={entries:[],context:{}}){
 if(loaded.prazo.minuta!=null||!loaded.canWrite)return readMinutaDocument(loaded.prazo.minuta)
 const p=loaded.processo||{},r=loaded.prazo||{},context=catalog.context||{},opening=effectiveOpening(catalog.entries||[])
 const field=(v,key)=>clean(v)||'{{'+key+'}}'
 const org=clean(p.orgao)||clean(r.orgao),number=field(clean(p.numero)||clean(r.processo)||clean(r.numeroProcesso),'processo'),party=field(clean(r.parte)||clean(p.parte),'parte'),name=representedEntity(loaded,context,opening),piece=field(r.item,'peca')
 const selected=Object.hasOwn(opening.pieces,normalizePiece(piece))?opening.pieces[normalizePiece(piece)]:GENERIC_OPENING
 const address=formalAddress(org,number,piece)
 const values={orgao:field(org,'orgao'),enderecamento:address,processo:number,parte:party,peca:piece,ente_representado:entityText(name),representacao:opening.representation||representation(name),fundamento:selected.basis?', com fundamento no '+selected.basis:'',id_decisao:'{{id_decisao}}',id_documento:'{{id_documento}}'}
 const text=t=>substituteOpening(t,values)
 const paragraph=(role,content,attrs={})=>s.nodes.paragraph.create({legalRole:role,...attrs},content?s.text(content):null)
 function body(template){
  const content=[]
  for(const part of template.split(/(\{\{ente_representado\}\}|\{\{parte\}\})/g)){
   if(!part)continue
   const v=text(part);if(v)content.push(s.text(v,/^\{\{(?:ente_representado|parte)\}\}$/.test(part)?[s.marks.strong.create()]:[]))
  }
  return s.nodes.paragraph.create({legalRole:'body',align:'justify'},content)
 }
 const doc=s.nodes.doc.create(null,[
  paragraph('address',opening.address?text(opening.address):address),
  paragraph('case','Processo n.º '+number),
  body(selected.before),paragraph('body',''),
  paragraph('title',piece),paragraph('body',''),
  body(selected.after),paragraph('body',''),
  ...signatureLines(catalog.professional).map(line=>paragraph('signature',line,{align:'center',firstMm:0}))
 ])
 const preset=presetRules(),defaults=Object.fromEntries(['addressBold','caseBold','caseGap','titleBox','align','first','line','before','after'].map(k=>[k,preset[k]]))
 const rules={...defaults,...effectiveRules(catalog.entries||[]).rules}
 let result=formatPetition(doc,rules)
 const identity=effectiveIdentity(catalog.entries||[])
 if(Object.keys(identity).length){const page={...result.attrs.page,identity};if(typeof identity.numbering==='boolean'&&!rules.numbering?.locked)page.numbering=identity.numbering;result=s.nodes.doc.create({...result.attrs,page},result.content)}
 documentPayload(result);return result
}
