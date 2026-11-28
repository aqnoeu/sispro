
export const MINUTA_FILTERS=['Todas','A fazer','Fazendo','Feitas']
export function minutaStatus(prazo){
  return prazo.minuta?.status==='concluida'?'Feitas':prazo.minuta?.status==='rascunho'?'Fazendo':'A fazer'
}
export function prazoEncerrado(p){
  return ['protocolado','concluído','concluido','suspenso'].includes(String(p.status||'').toLowerCase())||p.andamentoIntimacao==='Protocolado'
}
export function dateKey(value){
  const raw=String(value??'').trim()
  const m=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)||raw.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s.*)?$/)
  if(!m)return ''
  const key=raw.includes('/')?[m[3],m[2],m[1]].join('-'):m[0]
  const date=new Date(key+'T00:00:00Z')
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===key?key:''
}
export function dayInfo(key, today){
  if(!key)return {date:'Sem vencimento',hint:'Data não informada',tone:'neutral'}
  const days=Math.round((Date.parse(key+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000)
  const date=key.split('-').reverse().join('/')
  const weekday=new Intl.DateTimeFormat('pt-BR',{weekday:'long',timeZone:'UTC'}).format(new Date(key+'T00:00:00Z'))
  return {date,weekday,days,hint:days<0?'Vencido há '+Math.abs(days)+(days===-1?' dia':' dias'):days===0?'Vence hoje':days===1?'Falta 1 dia':'Faltam '+days+' dias',tone:days<=2?'urgent':days<=5?'attention':'neutral'}
}
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export function groupMinutas(prazos,processos,filter='Todas',search=''){
  const groups=new Map()
  const byNumber=new Map(processos.map(p=>[p.numero,p]))
  for(const prazo of prazos){
    if(!prazo.documentId||prazoEncerrado(prazo)&&!prazo.minuta)continue
    const numero=prazo.processo??prazo.numeroProcesso
    const processo=byNumber.get(numero)
    if(!processo)continue
    const status=minutaStatus(prazo)
    if(filter!=='Todas'&&status!==filter)continue
    if(search&&!norm([numero,prazo.item,prazo.parte,processo.parte,prazo.minuta?.responsavel,prazo.responsavel].join(' ')).includes(norm(search)))continue
    const key=dateKey(prazo.vencimento)
    const items=groups.get(key)||[]
    items.push({prazo,processo,numero,status})
    groups.set(key,items)
  }
  return [...groups].sort(([a],[b])=>(a||'9999').localeCompare(b||'9999')).map(([key,items])=>({key,items}))
}
