// Classificação local, sem alterar o responsável nem aceitar uma identidade vinda do PDF.
const estados=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '))
const nomeChave=v=>typeof v==='string'?v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/^\s*(?:dr|dra)\.?\s+/,'').replace(/[^\p{L} ]/gu,' ').trim().replace(/\s+/g,' '):''
const texto=(v,n=180)=>typeof v==='string'?v.trim().slice(0,n):''
const lista=x=>Array.isArray(x)?x:[]
function registro(oab,uf){
 let value=texto(oab,45).toUpperCase().replace(/^O\.?\s*A\.?\s*B\.?\s*/,'').trim().replace(/^[/-]\s*/,'')
 const fromPrefix=value.match(/^([A-Z]{2})\b\s*[/: -]?\s*/)?.[1]
 if(fromPrefix){value=value.replace(/^([A-Z]{2})\b\s*[/: -]?\s*/,'')}
 const fromSuffix=value.match(/\s*[/ -]\s*([A-Z]{2})$/)?.[1]
 if(fromSuffix)value=value.replace(/\s*[/ -]\s*([A-Z]{2})$/,'')
 value=value.replace(/^N(?:[.º°O]\s*){0,3}\s*[:#]?\s*/,'')
 const declared=[texto(uf,3).toUpperCase(),fromPrefix,fromSuffix].filter(Boolean)
 const estado=declared[0]
 if(!estados.has(estado)||declared.some(x=>x!==estado)||!/^\d(?:[ .]?\d){0,8}$/.test(value))return null
 const numero=value.replace(/\D/g,'').replace(/^0+(?=\d)/,'')
 if(!numero||numero==='0')return null
 return {key:estado+':'+numero,uf:estado,oab:numero}
}
export function rankProcuradores({institutionId,documents,procuradores}={}){
 const cad=new Map(),porOab=new Map(),porNome=new Map()
 const escopo=texto(institutionId)
 if(!escopo)return {sugestao:null,procuradores:[],pendencias:[],pecasAnalisadas:0}
 for(const p of lista(procuradores)){
  if(!p||p.institutionId!==escopo||p.ativo===false)continue
  const id=texto(p.id),nome=texto(p.nome),key=nomeChave(nome)
  if(!id||!key)continue
  const reg=registro(p.oab,p.uf)
  // Duplicatas de pessoa no cadastro não contam em dobro. Um cadastro conflitante falha fechado.
  if(cad.has(id)){
   const prev=cad.get(id)
   if(prev.key!==key||prev.reg?.key!==reg?.key)prev.invalid=true
   continue
  }
  cad.set(id,{id,nome,key,reg})
  if(!porNome.has(key))porNome.set(key,new Set())
  porNome.get(key).add(id)
  if(reg){if(!porOab.has(reg.key))porOab.set(reg.key,new Set());porOab.get(reg.key).add(id)}
 }
 const acc=new Map(),review=new Map(),pecas=new Set(),nomeEletronico=[]
 for(const d of lista(documents)){
  if(!d||d.atuacaoMunicipal===false)continue
  const docId=texto(d.id,120),pg=Number.isInteger(d.pagina)&&d.pagina>0?d.pagina:null
  if(docId)pecas.add(docId)
  for(const s of lista(d.assinaturas)){
   if(!s||s.atuacaoMunicipal===false)continue
   const orig=['texto','ocr','assinatura-eletronica'].includes(s.origem)?s.origem:'texto'
   const pagina=Number.isInteger(s.pagina)&&s.pagina>0?s.pagina:pg
   const evid={documentoId:docId||null,pagina,data:/^\d{4}-\d{2}-\d{2}$/.test(d.data||'')?d.data:null,origem:orig}
   const nk=nomeChave(s.nome),reg=registro(s.oab,s.uf), matches=reg?[...(porOab.get(reg.key)||[])]:[]
   const nomes=nk?[...(porNome.get(nk)||[])]:[]
   const p=matches.length===1?cad.get(matches[0]):null
   // Assinatura OCR sem nome coincidente pode ser um número mal lido.
   const nomeConflita=!!p&&!!nk&&nk!==p.key
   let motivo=''
   if(matches.length>1)motivo='oab_ambigua'
   else if(p?.invalid)motivo='cadastro_conflitante'
   else if(nomeConflita)motivo='nome_divergente'
   else if(p&&orig==='ocr'&&!nk)motivo='ocr_sem_nome'
   else if(p&&!docId)motivo='peca_sem_id'
   else if(!p&&nomes.length)motivo=reg?'oab_divergente':'nome_sem_oab_confirmada'
   else if(!p)continue // ignora pessoas de fora do cadastro autorizado
   if(motivo){
    const token=[motivo,p?.id||nomes.join(',')||reg?.key,evid.documentoId||'pagina:'+pagina].join('|')
    if(!review.has(token))review.set(token,{motivo,...evid,procuradorId:p?.id||(nomes.length===1?nomes[0]:null)})
    if(motivo==='nome_sem_oab_confirmada'&&!texto(s.oab)&&docId&&orig==='assinatura-eletronica'&&nomes.length===1)nomeEletronico.push({id:nomes[0],token,evid})
    continue
   }
   if(!acc.has(p.id))acc.set(p.id,{...p,ocorrencias:new Map()})
   const saved=acc.get(p.id).ocorrencias
   const quality={ocr:1,'assinatura-eletronica':2,texto:3}
   const prior=saved.get(docId)
   if(!prior||quality[orig]>quality[prior.origem])saved.set(docId,{...evid,vinculo:'oab'})
  }
 }
 // Vínculo por nome completo exato só em assinatura eletrônica e se o mesmo
 // procurador já teve OAB confirmada em outra ocorrência do PDF.
 for(const e of nomeEletronico){
  const p=acc.get(e.id)
  if(!p)continue
  if(!p.ocorrencias.has(e.evid.documentoId))p.ocorrencias.set(e.evid.documentoId,{...e.evid,vinculo:'nome-corroborado'})
  review.delete(e.token)
 }
 const pessoas=[...acc.values()].map(p=>({id:p.id,nome:p.nome,oab:p.reg.oab,uf:p.reg.uf,total:p.ocorrencias.size,ocorrencias:[...p.ocorrencias.values()].sort((a,b)=>(a.pagina||Infinity)-(b.pagina||Infinity)||a.documentoId.localeCompare(b.documentoId))}))
 pessoas.sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome,'pt-BR')||a.id.localeCompare(b.id))
 const top=pessoas[0], runner=pessoas[1]
 return {sugestao:top&&(!runner||top.total>runner.total)?top:null,procuradores:pessoas,pendencias:[...review.values()],pecasAnalisadas:pecas.size}
}
