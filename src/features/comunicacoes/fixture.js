import { database, doc, collection, getDocs, setDoc } from '../../services/local/database.js'
import { createCommunicationQueue } from './queue.mjs'
const institute='instituicao-ficticia'
const accounts=[
 {session:'distribuidor',name:'Distribuidor de teste',role:'distributor',effectiveUid:'qa-distribuidor'},
 {session:'ana',name:'Dra. Ana de teste',role:'procurador',effectiveUid:'qa-ana',assignable:true,oab:'1001',uf:'ES'},
 {session:'bruno',name:'Dr. Bruno de teste',role:'procurador',effectiveUid:'qa-bruno',assignable:true,oab:'1002',uf:'ES'},
 {session:'pgm',name:'Dra. Ana de teste',role:'procurador',effectiveUid:'qa-ana'},
].map(a=>({...a,institution:institute,active:true}))
export const fixtureProfiles=accounts.map(a=>({id:a.session,label:a.session==='pgm'?'Consulta da PGM (Dra. Ana)':a.name}))
const tomorrow=()=>{const d=new Date();d.setDate(d.getDate()+3);return d.toLocaleDateString('pt-BR')}
const items=[
 {id:'intimacao-a',process:'0000001-00.2026.8.08.0001',type:'Intimação',subject:'Manifestação sobre documento novo',due:tomorrow()},
 {id:'intimacao-b',process:'0000002-00.2026.8.08.0001',type:'Comunicação',subject:'Ciência de decisão interlocutória',due:tomorrow(),existingDeadlineId:'qa-prazo-existente'},
 {id:'intimacao-c',process:'0000003-00.2026.8.08.0001',type:'Intimação',subject:'Manifestação em prazo informado',due:tomorrow(),status:'assigned',assignee:'qa-bruno'},
].map(a=>({...a,institution:institute,distributor:'qa-distribuidor'}))
const workspace='Gabinete fictício'
export function fixtureUser(session){
 const a=accounts.find(a=>a.session===session)
 return a?{uid:a.effectiveUid,displayName:a.name,workspace,role:a.role==='distributor'?'Distribuidor':'Procurador',sectorId:'qa-comunicacoes',sectorName:workspace,sectorSigla:'PGM',isAdmin:false,isDemo:true,communicationRole:a.role,communicationSession:a.session}:null
}
const deadlineBase=row=>({processo:row.process,item:row.subject,vencimento:row.due,status:'Planejado',parte:'Parte fictícia',communicationId:row.id})
export function fixtureSeed(){
 return {processos:{...Object.fromEntries(items.map(r=>[r.id,{numero:r.process,parte:'Parte fictícia',assunto:r.subject,workspaceCompartilhado:workspace}])), 'tribunal-ficticio-default':{numero:'0000000-00.2026.8.08.0000',parte:'Parte fictícia',assunto:'Processo de exemplo do Tribunal Simulado',workspaceCompartilhado:workspace}},
 prazos:{'qa-prazo-existente':{...deadlineBase(items[1]),ownerUid:'qa-bruno',ownerId:'qa-bruno',responsavel:'Dr. Bruno de teste'}}}
}
export const communicationsFixture=createCommunicationQueue({accounts,communications:items,async linkDeadline(row,actor){
 const processes=(await getDocs(collection(database,'processos'))).docs
 if(!processes.some(x=>x.data().numero===row.process))throw Error('Cadastre primeiro o processo fictício em Processos. Nenhum prazo foi criado.')
 const rows=(await getDocs(collection(database,'prazos'))).docs
 const prior=rows.find(s=>s.id===row.existingDeadlineId||s.data().communicationId===row.id)
 if(prior){const p=prior.data();if(p.processo!==row.process||p.ownerUid!==actor.uid)throw Error('O prazo existente pertence a outro responsável. Nenhum registro foi alterado.');return prior.id}
 if(!row.due)throw Error('A comunicação não contém vencimento informado. Nenhum prazo foi criado.')
 const id='qa-comunicacao-'+row.id
 await setDoc(doc(database,'prazos',id),{...deadlineBase(row),ownerUid:actor.uid,ownerId:actor.uid,responsavel:actor.name})
 return id
}})
