export const sandboxFormat='sispro-tribunal-simulado/v1'
const cnj=/^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const keys=(o,names)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===names.length&&names.every(k=>Object.hasOwn(o,k))
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
export function readSimulation(textJson){
 if(typeof textJson!=='string'||textJson.length>4*1024*1024)throw Error('O arquivo excede o limite de 4 MB do piloto.')
 let x
 try{x=JSON.parse(textJson)}catch{throw Error('Use o JSON exportado pelo Tribunal Simulado.')}
 if(!keys(x,['schema','sandbox','version','items'])||x.schema!==sandboxFormat||x.sandbox!==true||typeof x.version!=='string'||!/^[\d.]+(?:[-+][a-zA-Z0-9.]+)?$/.test(x.version)||!Array.isArray(x.items)||x.items.length>1000)throw Error('O arquivo não pertence ao Tribunal Simulado.')
 const seen=new Set()
 return x.items.map(v=>{
  if(!keys(v,['source','reference','process','type','subject','issuedAt','due'])||v.source!=='tribunal-simulado'||typeof v.reference!=='string'||!uuid.test(v.reference)||seen.has(v.reference)||typeof v.process!=='string'||!cnj.test(v.process)||!text(v.type,100)||!text(v.subject,300)||!text(v.issuedAt,40)||!Number.isFinite(Date.parse(v.issuedAt))||v.due!==null)throw Error('Há intimação com formato inválido ou ID repetido.')
  seen.add(v.reference)
  return {reference:v.reference,process:v.process,type:v.type,subject:v.subject}
 })
}
export function simulationDate(value){
 if(value==='')return null
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('Informe uma data válida ou deixe sem vencimento.')
 const iso=new Date(value+'T00:00:00Z')
 if(!Number.isFinite(iso.valueOf())||iso.toISOString().slice(0,10)!==value)throw Error('Informe uma data válida ou deixe sem vencimento.')
 return value.split('-').reverse().join('/')
}
