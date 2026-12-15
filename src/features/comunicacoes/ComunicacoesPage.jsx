import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Inbox, Send, RotateCcw, Check } from 'lucide-react'
import { DjenSearch } from './DjenSearch'
import { useAuth } from '../../contexts/useAuth'
import { ManualCommunicationForm, communicationOriginLabel } from './ManualCommunicationForm'
import { ProcuradorTriagem } from './ProcuradorTriagem'
import {formatCase} from '../../utils/mniCaseView.mjs'
import './comunicacoes.css'

export function ComunicacoesPage(){
 const auth=useAuth(),u=auth.currentUser
 return <CommunicationWorkspace key={JSON.stringify([u.uid,u.profileMode,u.communicationSession])} {...auth}/>
}
function CommunicationWorkspace({currentUser,enter,communicationService,communicationProfiles}){
 const session=currentUser.communicationSession
 const [processClass,setProcessClass]=useState(''),[due,setDue]=useState(''),[mniInstitution,setMniInstitution]=useState(''),[syncError,setSyncError]=useState('')
 const [view,setView]=useState(null)
 const [manual,setManual]=useState(false),[registration,setRegistration]=useState('')
 const [queue,setQueue]=useState('triage'),[selection,setSelection]=useState(null),[value,setValue]=useState('')
 const [error,setError]=useState(''),[received,setReceived]=useState(null),[busy,setBusy]=useState(false)
 const call=(op,entry)=>Promise.resolve().then(()=>communicationService(op,entry,session))
 useEffect(()=>{
  let active=true
  Promise.resolve().then(()=>communicationService('list',{},session)).then(v=>{if(active)setView(v)}).catch(()=>{if(active)setError('Não foi possível carregar comunicações.')})
  return()=>{active=false}
 },[session,communicationService])
 const institutions=view?.manualInstitutions||[]
 const mniScope=institutions.length===1?institutions[0].id:mniInstitution
 const mniAvailable=import.meta.env.VITE_MNI_NOTICE_SYNC==='approved'&&view?.roles?.includes('distributor')&&institutions.length>0
 async function syncMni(){
  if(busy||!mniScope)return
  setBusy(true);setRegistration('');setSyncError('')
  try{
   const result=await call('sync-mni',{institution:mniScope})
   if(!['added','existing','skipped'].every(k=>Number.isInteger(result?.[k])&&result[k]>=0))throw Error('Não foi possível confirmar a sincronização.')
   const failed=Array.isArray(result.connections)?result.connections.filter(c=>c.status==='failed').map(c=>c.degree==='1'?'1º grau':'2º grau'):[]
   setView(await call('list',{}));openFolder('triage')
   setRegistration(result.added+' aviso(s) novo(s) · '+result.existing+' já cadastrado(s) · '+result.skipped+' não importado(s) por restrição de acesso. Nenhuma ciência solicitada.'+
    (failed.length?' Sem sincronização no '+failed.join(' e no ')+'. Os demais resultados foram preservados.':'')+
    (result.autos?(result.autos.partial?' Autos pendentes ou parcialmente atualizados.':(' '+result.autos.files+' peça(s) nova(s) no Drive.')):''))
  }catch(e){setSyncError(e.message)}
  finally{setBusy(false)}
 }
 async function register(entry){
  const result=await call('register',entry)
  if(!result?.id||typeof result.created!=='boolean')throw Error('Não foi possível confirmar o cadastro.')
  setView(await call('list',{}));openFolder('triage');setManual(false)
  setRegistration(result.created?'Comunicação incluída na fila de triagem.':'Esta comunicação já estava cadastrada.')
 }
 const distributor=view?.roles?.includes('distributor')
 const folder=distributor?queue:'assigned'
 const incoming=(view?.rows||[]).filter(r=>r.status==='new'||r.status==='returned')
 const folderRows=folder==='triage'?incoming:(view?.rows||[]).filter(r=>r.status===folder)
 const classes=distributor&&folder!=='assigned'?[...new Set(folderRows.map(r=>r.processClass).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')):[]
 const rows=classes.includes(processClass)?folderRows.filter(r=>r.processClass===processClass):folderRows
 const returnedCount=incoming.filter(r=>r.status==='returned').length
 const openFolder=(next)=>{setQueue(next);setProcessClass('');setSelection(null);setError('')}
 const edit=(row,action)=>{setManual(false);setRegistration('');setSelection({row,action});setValue('');setDue(row.due||'');setReceived(null);setError('')}
 async function submit(event){
  event.preventDefault();if(!selection||busy)return
  setBusy(true);setError('')
  const {row,action}=selection
  try{
   const payload={id:row.id,revision:row.revision}
   if(action==='assign')await (row.origin==='mni-aviso'?call('assign-mni',{...payload,assignee:value,due}):call('assign',{...payload,assignee:value}))
   else if(action==='return')await call('return',{...payload,reason:value})
   else setReceived(await (row.origin==='mni-aviso'&&import.meta.env.VITE_MNI_AUTOS_ENABLED==='approved'?call('receive-mni',{...payload,due}):call('receive',payload)))
   setView(await call('list',{}));setSelection(null)
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }
 return <div className="page-stack comm-page">
  <header className="minutas-title"><div><h1>Comunicações</h1><p>{distributor?'Triagem e encaminhamento':'Caixa pessoal de comunicações encaminhadas'}</p></div>
   {institutions.length>0&&<button type="button" className="primary-button" disabled={busy||manual} onClick={()=>{setSelection(null);setReceived(null);setRegistration('');setManual(true)}}>Cadastrar comunicação</button>}
   {communicationProfiles&&<label className="comm-profile">Perfil fictício<select aria-label="Perfil fictício" value={session} disabled={busy} onChange={e=>enter(e.target.value)}>{communicationProfiles.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}</header>
  {import.meta.env.VITE_DJEN_ENABLED==='approved'&&currentUser.isCloud&&!currentUser.isDemo&&['standard','pgm'].includes(currentUser.profileMode)&&<DjenSearch user={currentUser}/>}
  {mniAvailable&&<section className="panel-card comm-form" aria-label="Sincronização MNI">
   <h2>Avisos pendentes do MNI</h2>
   <p>Importa os avisos liberados. Quando a consulta de autos sem ciência estiver habilitada, atualiza também os processos e documentos.</p>
   {institutions.length>1&&<label>Procuradoria<select value={mniInstitution} onChange={e=>setMniInstitution(e.target.value)} disabled={busy}><option value="">Selecione</option>{institutions.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>}
   <button type="button" className="secondary-button" onClick={syncMni} disabled={busy||!mniScope}>Sincronizar avisos do MNI</button>
   {syncError&&<p role="alert">{syncError}</p>}
  </section>}
  {view&&<div className="comm-tabs" aria-label="Caixas de comunicações">
   {distributor&&<><button className={queue==='triage'?'primary-button':'secondary-button'} aria-pressed={queue==='triage'} onClick={()=>openFolder('triage')}>Fila de triagem ({incoming.length})</button>
    <button className={queue==='returned'?'primary-button':'secondary-button'} aria-pressed={queue==='returned'} onClick={()=>openFolder('returned')}>Devolvidas ({returnedCount})</button></>}
   <button className={folder==='assigned'?'primary-button':'secondary-button'} aria-pressed={folder==='assigned'} onClick={()=>openFolder('assigned')}>Minhas</button>
  </div>}
  {distributor&&view&&folder!=='assigned'&&classes.length>0&&<div className="panel-card comm-form">
   <label>Filtrar por classe processual<select aria-label="Filtrar por classe processual" value={classes.includes(processClass)?processClass:''} onChange={e=>{setProcessClass(e.target.value);setSelection(null)}}>
    <option value="">Todas as classes</option>{classes.map(c=><option key={c}>{c}</option>)}
   </select></label>
  </div>}
  {manual&&institutions.length>0&&<ManualCommunicationForm institutions={institutions} onCancel={()=>setManual(false)} onSubmit={register}/>}
  {registration&&<div className="panel-card" role="status">{registration}</div>}
  {received&&<div className="panel-card" role="status">Comunicação recebida. <Link to={'/minutas?prazo='+encodeURIComponent(received.deadlineId)}>Abrir em Minutas</Link></div>}
  {!view&&error&&<div className="panel-card" role="alert">{error}</div>}
  {!view&&!error?<section className="panel-card" role="status">Carregando comunicações…</section>:view&&rows.length===0?<section className="panel-card comm-empty"><Inbox size={22} aria-hidden="true"/>Nenhuma comunicação nesta caixa.</section>:view&&<section className="comm-grid" aria-label={folder==='assigned'?'Minhas comunicações':'Fila de triagem'}>{rows.map(row=><article className="panel-card comm-card" key={row.id}>
   <div><small>{row.type}{row.status==='returned'?' · Devolvida':''}</small><h2>{row.subject}</h2><p>{row.process}</p>{row.reference&&<small>{row.origin==='mni-aviso'?'Aviso MNI':communicationOriginLabel[row.origin]} · {row.reference}</small>}</div>{distributor&&row.status!=='assigned'&&<p>Classe processual: <strong>{row.processClass||'Não informada'}</strong></p>}<p>Vencimento: <strong>{row.due||(row.origin==='mni-aviso'?'Prazo a confirmar':'Não informado')}</strong></p>
   {row.history.length>0&&<details><summary>Histórico</summary><ol>{row.history.map((h,i)=><li key={i}><strong>{h.action}</strong> · {h.actor}{h.destination?' → '+h.destination:''}{h.note&&<p>{h.note}</p>}<small>{new Date(h.at).toLocaleString('pt-BR')}</small></li>)}</ol></details>}
   <div className="comm-actions">{import.meta.env.VITE_MNI_AUTOS_ENABLED==='approved'&&row.origin==='mni-aviso'&&formatCase(row.process)&&<Link className="secondary-button" to={'/processos/'+encodeURIComponent(formatCase(row.process))+'/autos'}>Ver autos</Link>}{row.status!=='assigned'?distributor&&<button className="primary-button" disabled={busy} onClick={()=>edit(row,'assign')}><Send size={16} aria-hidden="true"/> Triar e encaminhar</button>:<><button className="secondary-button" disabled={busy} onClick={()=>edit(row,'return')}><RotateCcw size={16} aria-hidden="true"/> Redistribuir</button><button className="primary-button" disabled={busy} onClick={()=>edit(row,'receive')}><Check size={16} aria-hidden="true"/> Receber</button></>}</div>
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
  {selection&&view&&(selection.action!=='assign'||distributor)&&<form className="panel-card comm-form" onSubmit={submit} aria-label="Confirmar ação">
   <h2>{selection.action==='assign'?'Triar e encaminhar comunicação':selection.action==='return'?'Devolver ao distribuidor':'Receber em Minutas'}</h2>
   <p>{selection.row.subject}</p>
   {selection.action==='assign'&&<p>Classe processual: <strong>{selection.row.processClass||'Não informada'}</strong></p>}
   {selection.action==='assign'&&distributor&&<ProcuradorTriagem key={selection.row.id+':'+selection.row.revision} row={selection.row} session={session} service={communicationService}/>}
   {selection.action==='assign'&&<label>Procurador<select aria-label="Procurador" autoFocus required value={value} onChange={e=>setValue(e.target.value)}><option value="">Selecione</option>{view.recipients.filter(p=>communicationProfiles||p.institution===selection.row.institution).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
   {selection.action==='assign'&&selection.row.origin==='mni-aviso'&&<label>Vencimento confirmado<input required={import.meta.env.VITE_MNI_AUTOS_ENABLED!=='approved'} type="date" value={due} onChange={e=>setDue(e.target.value)}/><small>Se não houver data confirmada, encaminhe como prazo a confirmar.</small></label>}
   {selection.action==='return'&&<label>Motivo ou sugestão<textarea autoFocus required rows={3} maxLength={500} value={value} onChange={e=>setValue(e.target.value)}/></label>}
   {selection.action==='receive'&&selection.row.origin==='mni-aviso'&&!selection.row.due&&import.meta.env.VITE_MNI_AUTOS_ENABLED==='approved'&&<label>Vencimento confirmado<input required type="date" value={due} onChange={e=>setDue(e.target.value)}/><small>Sem confirmação, deixe a comunicação na sua caixa.</small></label>}
   {selection.action==='receive'&&<p>O vencimento informado será preservado. Não será realizado nenhum ato judicial.</p>}
   {error&&<p role="alert">{error}</p>}
   <div className="comm-actions"><button type="button" disabled={busy} className="secondary-button" onClick={()=>{setSelection(null);setError('')}}>Cancelar</button><button type="submit" disabled={busy} className="primary-button">{selection.action==='assign'?'Confirmar encaminhamento':selection.action==='return'?'Confirmar devolução':'Confirmar recebimento'}</button></div>
  </form>}
 </div>
}
