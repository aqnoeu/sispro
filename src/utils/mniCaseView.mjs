export const digitsOf=v=>{
 const s=String(v??'')
 return /^[0-9.\-\s]{20,36}$/.test(s)?s.replace(/\D/g,''):''
}
export const formatCase=v=>/^\d{20}$/.test(v)?v.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6'):''
export function mergeMniCatalog(data,catalog,uid){
 const rows={...data?.processos}
 const known=new Set(Object.values(rows).map(r=>digitsOf(r.numero)))
 for(const c of catalog){
  const number=formatCase(c?.number)
  if(!number||known.has(c.number)||!/^[a-f0-9-]{36}$/i.test(c.id)||!/^\d{1,10}$/.test(c.classCode))continue
  const id='mni-case-'+c.id
  rows[id]={numero:number,classeProcessual:'Código CNJ '+c.classCode,ownerUid:uid,mniCase:true}
  known.add(c.number)
 }
 return {...data,processos:rows}
}
const timestamp=s=>typeof s==='string'&&/^\d{14}$/.test(s)?s.replace(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/,'$1-$2-$3T$4:$5:$6'):''
export function mniTimeline(c){
 const PDFs=[],moves=[],seen=new Set()
 for(const s of c?.sources??[]){
  for(const [id,d] of Object.entries(s.documents??{})){
   if(seen.has(d.sha))continue
   seen.add(d.sha)
   PDFs.push({id:'mni:'+d.id,name:d.name,source:'drive',mniFileId:d.id,hash:d.sha,size:d.size,date:timestamp(d.at),reference:id})
  }
  for(const m of Object.values(s.movements??{})){
   const at=timestamp(m.at)
   if(at)moves.push({id:'mni-move:'+s.degree+':'+m.id,name:'Movimento '+m.table+' '+m.code,sortDate:at.slice(0,10),sortTime:at.slice(11),rawDate:at,kind:'movement'})
  }
 }
 return {PDFs,moves,partial:c?.sources?.some(s=>s.state!=='ready')??false}
}
