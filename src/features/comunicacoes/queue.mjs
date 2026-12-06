const denied=()=>Object.assign(Error('Comunicação indisponível para este perfil.'),{status:403})
const conflict=()=>Object.assign(Error('A comunicação já foi modificada. Atualize a lista.'),{status:409})
const allowed = value => typeof value==='string' && value.length>0
export function createCommunicationQueue({accounts, communications, linkDeadline, now=()=>new Date().toISOString()}) {
 const people=new Map(accounts.map(a=>[a.session,structuredClone(a)]))
 const rows=new Map(communications.map(r=>[r.id,{...structuredClone(r),assignee:r.assignee??null,status:r.status??'new',revision:0,history:[]}]))
 let tail=Promise.resolve()
 const serialized=fn=>{const pending=tail.then(fn,fn);tail=pending.catch(()=>{});return pending}
 const identity=session=>{const actor=people.get(session);if(!actor?.active||!allowed(actor.institution)||!allowed(actor.effectiveUid)||!['distributor','procurador'].includes(actor.role))throw denied();return actor}
 const own=(actor,row)=>actor.role==='procurador'&&actor.effectiveUid===row.assignee
 const visible=(actor,row)=>actor.institution===row.institution&&(actor.role==='distributor'?actor.effectiveUid===row.distributor&&['new','returned'].includes(row.status):row.status==='assigned'&&own(actor,row))
 const recipients=actor=>[...people.values()].filter(p=>p.active&&p.assignable&&p.institution===actor.institution&&p.role==='procurador').map(p=>({id:p.effectiveUid,name:p.name}))
 function get(actor,id,revision) {const row=rows.get(id);if(!row||!visible(actor,row))throw denied();if(row.revision!==revision)throw conflict();return row}
 function append(row,actor,action,extra={}){row.history.push({action,actor:actor.name,at:now(),...extra});row.revision++}
 return Object.freeze({
  view(session){const a=identity(session);return structuredClone({role:a.role,rows:[...rows.values()].filter(r=>visible(a,r)),recipients:a.role==='distributor'?recipients(a):[]})},
  triage(session,{id,revision}){
   const a=identity(session);if(a.role!=='distributor')throw denied();get(a,id,revision)
   return {institutionId:a.institution,procuradores:[...people.values()].filter(p=>p.active&&p.assignable&&p.role==='procurador'&&p.institution===a.institution&&allowed(p.oab)&&allowed(p.uf)).map(p=>({id:p.effectiveUid,nome:p.name,oab:p.oab,uf:p.uf,institutionId:a.institution,ativo:true}))}
  },
  importSimulation(session,items){return serialized(()=>{
   const a=identity(session);if(a.role!=='distributor')throw denied()
   let added=0
   for(const entry of items){
    const id='simulacao-'+entry.reference;if(rows.has(id))continue
    rows.set(id,{id,institution:a.institution,distributor:a.effectiveUid,assignee:null,status:'new',revision:0,history:[],process:entry.process,type:entry.type,subject:entry.subject,due:entry.due});added++
   }
   return {added}
  })},
  assign(session,{id,revision,assignee}){return serialized(()=>{const a=identity(session);if(a.role!=='distributor')throw denied();const row=get(a,id,revision);const p=recipients(a).find(p=>p.id===assignee);if(!p)throw denied();row.status='assigned';row.assignee=p.id;append(row,a,'Encaminhada',{destination:p.name})})},
  receive(session,{id,revision}){return serialized(async()=>{const a=identity(session);if(a.role!=='procurador')throw denied();
   const prior=rows.get(id);if(prior?.status==='received'&&prior.institution===a.institution&&own(a,prior))return {deadlineId:prior.deadlineId};
   const row=get(a,id,revision);
   const deadlineId=await linkDeadline(structuredClone(row),{uid:a.effectiveUid,name:a.name,institution:a.institution});if(!allowed(deadlineId))throw Error('Não foi possível vincular o prazo. Tente novamente.');
   row.status='received';row.deadlineId=deadlineId;append(row,a,'Recebida',{destination:'Minutas'});return {deadlineId}
  })},
  returnToQueue(session,{id,revision,reason}){return serialized(()=>{const a=identity(session);if(a.role!=='procurador')throw denied();const row=get(a,id,revision);const note=typeof reason==='string'?reason.trim():'';if(!note||note.length>500)throw Error('Informe um motivo ou sugestão de até 500 caracteres.');row.status='returned';row.assignee=null;append(row,a,'Devolvida',{note})})},
 })
}
