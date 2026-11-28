import {communicationPending} from './communications.mjs'
import {dateKey} from './minutas.mjs'
import {toDateKey,formatDayMonth} from './dates.js'
import {workflow} from './labels.js'
import {canOpenRoute} from './mechanicAccess.js'

export function dashboardItems(prazos,agenda,processos,user,today){
 const byNumber=new Map(processos.map(p=>[p.numero,p]))
 const deadlines=prazos.filter(communicationPending).map(p=>{
   const id=p.documentId??p.id,numero=p.processo??p.numeroProcesso??'',process=byNumber.get(numero)
   const date=dateKey(p.vencimento)
   const done=p.minuta?.status==='concluida'||['Feito','Corrigido'].includes(workflow(p))
   const minutas=id&&process?'/minutas?prazo='+encodeURIComponent(id):''
   const autos=process?'/processos/'+encodeURIComponent(numero)+'/autos':''
   const href=done&&autos&&canOpenRoute(user,autos)?autos+'?prazo='+encodeURIComponent(id||''):!done&&minutas&&canOpenRoute(user,'/minutas')?minutas:canOpenRoute(user,'/minutas')?'/minutas':''
   return {id:'prazo:'+id,type:'Prazo',title:p.parte||process?.parte||p.item||'Prazo processual',subtitle:[numero,p.item||'Prazo processual'].filter(Boolean).join(' • '),dateKey:date,timeLabel:formatDayMonth(p.vencimento),status:done?'Pendente de protocolo':date&&date<today?'Vencido sem protocolo':p.minuta?.status==='rascunho'?'Minuta em elaboração':'A fazer',href,overdue:date&&date<today,done}
 })
 const events=agenda.map(a=>({id:'agenda:'+(a.documentId??a.id),type:a.tipo||'Agenda',title:a.titulo||'Evento sem título',subtitle:a.local||'Local não informado',dateKey:toDateKey(a.horario),timeLabel:formatDayMonth(a.horario),status:a.tipo||'Agenda',href:canOpenRoute(user,'/agenda')?'/agenda':'',overdue:false}))
 return [...deadlines,...events].filter(x=>x.dateKey)
}
