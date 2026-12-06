import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Inbox, Send, RotateCcw, Check } from 'lucide-react'
import { useAuth } from '../../contexts/useAuth'
import { ManualCommunicationForm, communicationOriginLabel } from './ManualCommunicationForm'
import { ProcuradorTriagem } from './ProcuradorTriagem'
import './comunicacoes.css'

export function ComunicacoesPage(){
 const {currentUser,enter,communicationService,communicationProfiles}=useAuth(),session=currentUser.communicationSession
 const triagePage=useLocation().pathname==='/triagem'
 const profileMode=currentUser.profileMode
 const [triageInstitution,setTriageInstitution]=useState('')
 const [loaded,setLoaded]=useState(null)
 const view=loaded?.session===session&&loaded?.uid===currentUser.uid&&loaded?.profileMode===profileMode?loaded.data:null
 const setView=data=>setLoaded({session,uid:currentUser.uid,profileMode,data})
 const call=(op,entry)=>Promise.resolve().then(()=>communicationService(op,entry,session))
 useEffect(()=>{
  let active=true
  setSelection(null);setValue('');setManual(false);setRegistration('');setReceived(null);setQueue('new');setError('');setTriageInstitution('')
  Promise.resolve().then(()=>communicationService('list',{},session)).then(v=>{if(active)setView(v)}).catch(()=>{if(active)setError('Não foi possível carregar comunicações.')})
  return()=>{active=false}
 },[session,currentUser.uid,profileMode,communicationService])
 const [manual,setManual]=useState(false),[registration,setRegistration]=useState('')
 const [queue,setQueue]=useState('new'),[selection,setSelection]=useState(null),[value,setValue]=useState('')
 const [error,setError]=useState(''),[received,setReceived]=useState(null),[busy,setBusy]=useState(false)
 const institutions=view?.manualInstitutions||[]
 async function register(entry){
  const result=await call('register',entry)
  if(!result?.id||typeof result.created!=='boolean')throw Error('Não foi possível confirmar o cadastro.')
  setView(await call('list',{}));setQueue('new');setManual(false)
  setRegistration(result.created?'Comunicação cadastrada em Novas.':'Esta comunicação já estava cadastrada.')
 }
 const distributor=view?.roles?.includes('distributor')
 const folder=distributor?queue:'assigned'
 const rows=(view?.rows||[]).filter(r=>r.status===folder)
 const allowedTriage=view?.triageInstitutions||[]
 const currentTriage=allowedTriage.length===1?allowedTriage[0].id:triageInstitution
 if(triagePage)return <div className="page-stack comm-page">
  <header className="minutas-title"><div><h1>Triagem</h1><p>Confira quem atuou em um processo pelos autos em PDF.</p></div></header>
  {!view&&<p role={error?'alert':'status'}>{error||'Carregando triagem…'}</p>}
  {view&&allowedTriage.length===0&&<section className="panel-card comm-empty">Nenhuma associação institucional ativa está disponível para análise.</section>}
  {allowedTriage.length>1&&<label>Instituição<select aria-label="Instituição" value={triageInstitution} onChange={e=>setTriageInstitution(e.target.value)}>
    <option value="">Selecione</option>{allowedTriage.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}
  {allowedTriage.some(i=>i.id===currentTriage)&&<ProcuradorTriagem key={currentTriage} institution={currentTriage} session={session} service={communicationService}/>}
 </div>
 const newCount=(view?.rows||[]).filter(r=>r.status==='new').length
 const returnedCount=(view?.rows||[]).filter(r=>r.status==='returned').length
 const edit=(row,action)=>{setManual(false);setRegistration('');setSelection({row,action});setValue('');setReceived(null);setError('')}
 async function submit(event){
  event.preventDefault();if(!selection||busy)return
  setBusy(true);setError('')
  const {row,action}=selection
  try{
   const payload={id:row.id,revision:row.revision}
   if(action==='assign')await call('assign',{...payload,assignee:value})
   else if(action==='return')await call('return',{...payload,reason:value})
   else setReceived(await call('receive',payload))
   setView(await call('list',{}));setSelection(null)
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }
 return <div className="page-stack comm-page">
  <header className="minutas-title"><div><h1>Comunicações</h1><p>{distributor?'Triagem e encaminhamento':'Caixa pessoal de comunicações encaminhadas'}</p></div>
   {institutions.length>0&&<button type="button" className="primary-button" disabled={busy||manual} onClick={()=>{setSelection(null);setReceived(null);setRegistration('');setManual(true)}}>Cadastrar comunicação</button>}
   {communicationProfiles&&<label className="comm-profile">Perfil fictício<select aria-label="Perfil fictício" value={session} disabled={busy} onChange={e=>enter(e.target.value)}>{communicationProfiles.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}</header>
  {view&&<div className="comm-tabs" aria-label="Caixas de comunicações">{distributor&&<><button className={queue==='new'?'primary-button':'secondary-button'} aria-pressed={queue==='new'} onClick={()=>{setQueue('new');setSelection(null);setError('')}}>Novas ({newCount})</button><button className={queue==='returned'?'primary-button':'secondary-button'} aria-pressed={queue==='returned'} onClick={()=>{setQueue('returned');setSelection(null);setError('')}}>Devolvidas ({returnedCount})</button></>}<button className={folder==='assigned'?'primary-button':'secondary-button'} aria-pressed={folder==='assigned'} onClick={()=>{setQueue('assigned');setSelection(null);setError('')}}>Minhas</button></div>}
  {manual&&institutions.length>0&&<ManualCommunicationForm institutions={institutions} onCancel={()=>setManual(false)} onSubmit={register}/>}
  {registration&&<div className="panel-card" role="status">{registration}</div>}
  {received&&<div className="panel-card" role="status">Comunicação recebida. <Link to={'/minutas?prazo='+encodeURIComponent(received.deadlineId)}>Abrir em Minutas</Link></div>}
  {!view&&error&&<div className="panel-card" role="alert">{error}</div>}
  {!view&&!error?<section className="panel-card" role="status">Carregando comunicações…</section>:view&&rows.length===0?<section className="panel-card comm-empty"><Inbox size={22} aria-hidden="true"/>Nenhuma comunicação nesta caixa.</section>:view&&<section className="comm-grid" aria-label={folder==='assigned'?'Minhas comunicações':'Fila de comunicações'}>{rows.map(row=><article className="panel-card comm-card" key={row.id}>
   <div><small>{row.type}</small><h2>{row.subject}</h2><p>{row.process}</p>{row.reference&&<small>{communicationOriginLabel[row.origin]} · {row.reference}</small>}</div><p>Vencimento: <strong>{row.due||'Não informado'}</strong></p>
   {row.history.length>0&&<details><summary>Histórico</summary><ol>{row.history.map((h,i)=><li key={i}><strong>{h.action}</strong> · {h.actor}{h.destination?' → '+h.destination:''}{h.note&&<p>{h.note}</p>}<small>{new Date(h.at).toLocaleString('pt-BR')}</small></li>)}</ol></details>}
   <div className="comm-actions">{row.status!=='assigned'?distributor&&<button className="primary-button" disabled={busy} onClick={()=>edit(row,'assign')}><Send size={16} aria-hidden="true"/> Encaminhar</button>:<><button className="secondary-button" disabled={busy} onClick={()=>edit(row,'return')}><RotateCcw size={16} aria-hidden="true"/> Redistribuir</button><button className="primary-button" disabled={busy} onClick={()=>edit(row,'receive')}><Check size={16} aria-hidden="true"/> Receber</button></>}</div>
  </article>)}</section>}
  {view?.archivedRows?.length>0&&<details className="panel-card comm-form">
   <summary>Comunicações arquivadas ({view.archivedRows.length})</summary>
   <p>Registros anteriores preservados para consulta.</p>
   <ul>{view.archivedRows.map(row=><li key={row.id}>
    <strong>{row.subject}</strong> · {row.process} · {row.due?.split('-').reverse().join('/')}
    {row.deadlineId&&<> · <Link to={'/minutas?prazo='+encodeURIComponent(row.deadlineId)}>Abrir em Minutas</Link></>}
    {row.history?.length>0&&<details><summary>Histórico</summary><ol>{row.history.map((h,i)=>
     <li key={i}>{h.action} · {h.actor}{h.note&&<p>{h.note}</p>}</li>)}</ol></details>}
   </li>)}</ul>
  </details>}
  {selection&&view&&<form className="panel-card comm-form" onSubmit={submit} aria-label="Confirmar ação">
   <h2>{selection.action==='assign'?'Encaminhar comunicação':selection.action==='return'?'Devolver ao distribuidor':'Receber em Minutas'}</h2>
   <p>{selection.row.subject}</p>
   {selection.action==='assign'&&distributor&&<ProcuradorTriagem key={selection.row.id+':'+selection.row.revision} row={selection.row} session={session} service={communicationService}/>}
   {selection.action==='assign'&&<label>Procurador<select aria-label="Procurador" autoFocus required value={value} onChange={e=>setValue(e.target.value)}><option value="">Selecione</option>{view.recipients.filter(p=>communicationProfiles||p.institution===selection.row.institution).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
   {selection.action==='return'&&<label>Motivo ou sugestão<textarea autoFocus required rows={3} maxLength={500} value={value} onChange={e=>setValue(e.target.value)}/></label>}
   {selection.action==='receive'&&<p>O vencimento informado será preservado. Não será realizado nenhum ato judicial.</p>}
   {error&&<p role="alert">{error}</p>}
   <div className="comm-actions"><button type="button" disabled={busy} className="secondary-button" onClick={()=>{setSelection(null);setError('')}}>Cancelar</button><button type="submit" disabled={busy} className="primary-button">{selection.action==='assign'?'Confirmar encaminhamento':selection.action==='return'?'Confirmar devolução':'Confirmar recebimento'}</button></div>
  </form>}
 </div>
}
