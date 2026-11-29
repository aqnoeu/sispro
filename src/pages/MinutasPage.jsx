
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, LayoutGrid, List, ChevronLeft, ChevronRight, ExternalLink, FilePenLine, FolderOpen, MessageSquare, Search, UserRound, X } from 'lucide-react'
import { useAppearance } from '../components/layout/AppearanceContext'
import { useAuth } from '../contexts/useAuth'
import { useCollectionData } from '../services/local/useCollectionData'
import { updateCollectionDocument } from '../services/local/localCrud'
import { canAccess, canOpenRoute } from '../utils/mechanicAccess.js'
import { canAccessOwnedRow } from '../utils/accessScope'
import { Labels, useLabels } from '../components/ui/Labels'
import { CollectionStatus } from '../components/ui/CollectionStatus'
import { toDateKey } from '../utils/dates'
import { MINUTA_FILTERS, groupMinutas, dayInfo, prazoEncerrado } from '../utils/minutas.mjs'
import { MinutasDeadlineForm } from './MinutasDeadlineForm'
import '../styles/minutas.css'

export function MinutasPage(){
  const {currentUser}=useAuth()
  const allowed=canOpenRoute(currentUser,'/minutas')
  if(!allowed)return <Navigate to="/" replace/>
  return <MinutasWorkspace user={currentUser}/>
}

function MinutasWorkspace({user}){
  const navigate=useNavigate()
  const {appearance,update}=useAppearance()
  const view=appearance.minutasView
  const [params,setParams]=useSearchParams()
  const focusId=params.get('prazo')||''
  const canWrite=canAccess(user,'prazos',2)
  const canCreate=canWrite&&canAccess(user,'processos',2)
  const showCreate=canCreate&&params.get('cadastro')==='1'
  function toggleCreate(){const next=new URLSearchParams(params);if(showCreate){next.delete('cadastro');next.delete('vencimento')}else next.set('cadastro','1');setParams(next,{replace:true})}
  const scope=row=>canAccessOwnedRow(row,user)
  const prazos=useCollectionData({collectionName:'prazos',clientFilter:scope})
  const processos=useCollectionData({collectionName:'processos',clientFilter:scope})
  const assignments=useLabels()
  const [filter,setFilter]=useState('Todas')
  const [search,setSearch]=useState('')
  const [dialog,setDialog]=useState(null)
  const today=toDateKey(new Date().toLocaleDateString('pt-BR'))
  const groups=groupMinutas(prazos.rows,processos.rows,filter,search)
  const counts=Object.fromEntries(MINUTA_FILTERS.map(f=>[f,groupMinutas(prazos.rows,processos.rows,f).reduce((n,g)=>n+g.items.length,0)]))
  const current=dialog&&prazos.rows.find(p=>p.documentId===dialog.id)
  const ready=!prazos.loading&&!processos.loading&&!prazos.error&&!processos.error
  async function save(values){
    if(!canWrite||!current||!ready||!processos.rows.some(p=>p.numero===(current.processo??current.numeroProcesso)))throw Error('Prazo indisponível ou acesso revogado.')
    await updateCollectionDocument({collectionName:'prazos',documentId:current.documentId,values})
  }
  return <div className="page-stack minutas-page">
    <header className="minutas-title"><div><h1>Minutas</h1><p>Elaboração de peças por vencimento</p></div><span><CalendarDays size={17}/> Por vencimento</span></header>
    {canCreate&&<div className="page-header__actions"><Link className="secondary-button" to="/minutas/lote">Cadastro em Lote</Link><button type="button" className="primary-button" onClick={toggleCreate}>{showCreate?'Fechar cadastro':'Cadastrar prazo'}</button></div>}
    {showCreate&&<MinutasDeadlineForm key={params.get('vencimento')||''} vencimento={params.get('vencimento')||''}/>}
    <div className="minutas-controls">
      <nav aria-label="Estado da minuta" className="minutas-tabs">{MINUTA_FILTERS.map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f} <small>{counts[f]}</small></button>)}</nav>
      <div className="minutas-view-controls"><div className="process-view-switch" role="group" aria-label="Modo de visualização">
        <button type="button" aria-label="Exibir em lista" title="Lista" aria-pressed={view==='list'} onClick={()=>update({minutasView:'list'})}><List size={19}/></button>
        <button type="button" aria-label="Exibir em grade" title="Grade" aria-pressed={view==='grid'} onClick={()=>update({minutasView:'grid'})}><LayoutGrid size={19}/></button>
      </div><label className="minutas-search"><Search size={18}/><input aria-label="Pesquisar minutas" placeholder="Pesquisar minutas…" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
    </div>
    {!ready?<CollectionStatus loading={prazos.loading||processos.loading} error={prazos.error||processos.error} source={prazos.source} empty={false} label="minutas"/>:groups.length===0?<div className="panel-card">Nenhuma minuta para os filtros selecionados.</div>:groups.map(group=><DayShelf key={group.key||'undated'} group={group} view={view} focusId={focusId} today={today} assignments={assignments} user={user} canWrite={canWrite} open={(item,mode)=>mode==='Comentar'?setDialog({id:item.prazo.documentId,mode}):navigate('/minutas/'+encodeURIComponent(item.prazo.documentId)+'/editor')}/>)}
    {dialog&&<MinutaComments key={dialog.id} prazo={current} user={user} canWrite={canWrite&&ready} onClose={()=>setDialog(null)} onSave={save}/>}
  </div>
}
function DayShelf({group,view,focusId,today,assignments,user,canWrite,open}){
  const shelf=useRef(null),focusedCard=useRef(null)
  useEffect(()=>{focusedCard.current?.scrollIntoView({block:'center',inline:'center',behavior:'auto'})},[focusId,view])
  const info=dayInfo(group.key,today)
  const pending=group.items.some(x=>!prazoEncerrado(x.prazo))
  const finished=group.items.filter(x=>x.status==='Feitas').length
  function scroll(direction){shelf.current?.scrollBy({left:direction*350,behavior:'auto'})}
  return <section className="minutas-section" aria-label={info.date}>
    <header className={'minutas-day minutas-day--'+(pending?info.tone:'neutral')}>
      <CalendarDays size={23} strokeWidth={1.7}/>
      <div><h2>{info.date}</h2><small>{info.weekday?info.weekday+' · ':''}{pending?info.hint:'Prazos encerrados'}</small></div>
      <div className="minutas-day-count"><strong>{group.items.length} {group.items.length===1?'prazo':'prazos'}</strong><small>{finished} de {group.items.length} minutas concluídas</small></div>
      {view==='grid'&&<div className="minutas-arrows"><button type="button" aria-label={'Voltar cartões '+info.date} onClick={()=>scroll(-1)}><ChevronLeft size={20}/></button><button type="button" aria-label={'Avançar cartões '+info.date} onClick={()=>scroll(1)}><ChevronRight size={20}/></button></div>}
    </header>
    <div className={'minutas-shelf minutas-shelf--'+view} ref={shelf} tabIndex={view==='grid'?0:undefined} aria-label={(view==='grid'?'Cartões de ':'Lista de ')+info.date}>
      {group.items.map(item=>{
        const {prazo,processo,numero,status}=item
        const editable=canWrite&&!prazoEncerrado(prazo)
        const action=status==='A fazer'?'Fazer':status==='Fazendo'?'Continuar':'Visualizar'
        return <article className={'process-card minutas-card'+(focusId===prazo.documentId?' minutas-card--focused':'')} ref={focusId===prazo.documentId?focusedCard:null} key={prazo.documentId}>
          <div className="minutas-card-top"><FolderOpen size={19}/>{canOpenRoute(user,'/processos/'+encodeURIComponent(numero)+'/autos')&&<Link to={'/processos/'+encodeURIComponent(numero)+'/autos'}>Autos <ExternalLink size={14}/></Link>}</div>
          <div className="process-card__identity"><strong className="minutas-number">{numero}</strong><h3>{prazo.item||'Minuta'}</h3><p>{prazo.parte||processo.parte||'Parte não informada'}</p><Labels row={processo} assignments={assignments}/></div>
          <div className="minutas-meta"><span><CalendarDays size={15}/>{info.date}{prazoEncerrado(prazo)?' · Prazo encerrado':''}</span><span><UserRound size={16}/><span><small>Responsável pela minuta</small><strong>{prazo.minuta?.responsavel||prazo.responsavel||'Não atribuído'}</strong></span></span></div>
          <div className="minutas-card-bottom"><span className={'minutas-status minutas-status--'+status.replace(' ','-')}>{status==='Feitas'?'Minuta concluída':status}</span><div className="minutas-actions"><button type="button" className="secondary-button" onClick={()=>open(item,'Comentar')}><MessageSquare size={15}/> Comentar</button><button type="button" className="primary-button" disabled={!editable&&!prazo.minuta} onClick={()=>open(item,editable?action:'Visualizar')}><FilePenLine size={15}/> {editable?action:'Visualizar'}</button></div></div>
        </article>
      })}
    </div>
  </section>
}
function MinutaComments({prazo,user,canWrite,onClose,onSave}){
  const [comment,setComment]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const readOnly=!canWrite||!prazo||prazoEncerrado(prazo)
  async function submit(){
    if(readOnly||busy||!comment.trim())return
    setBusy(true);setError('')
    try{
      await onSave({minutaComentarios:[...(Array.isArray(prazo.minutaComentarios)?prazo.minutaComentarios:[]),{id:crypto.randomUUID(),texto:comment.trim(),autor:user.displayName||'Usuário',data:new Date().toISOString()}]})
      onClose()
    }catch(e){setError(e.message||'Não foi possível salvar.')}finally{setBusy(false)}
  }
  return <div className="minutas-overlay"><section role="dialog" aria-modal="true" aria-labelledby="minutas-dialog-title" className="minutas-dialog">
    <header><div><h2 id="minutas-dialog-title">Comentários</h2><small>{prazo?.processo||prazo?.numeroProcesso||'Prazo indisponível'} · {prazo?.item||''}</small></div><button type="button" className="secondary-button" aria-label="Fechar" disabled={busy} onClick={onClose}><X size={19}/></button></header>
    <div className="minutas-dialog-body"><div className="minutas-comments">{(Array.isArray(prazo?.minutaComentarios)?prazo.minutaComentarios:[]).map(c=><article key={c.id}><strong>{c.autor}</strong><small>{new Date(c.data).toLocaleString('pt-BR')}</small><p>{c.texto}</p></article>)}</div>{!readOnly&&<textarea autoFocus aria-label="Novo comentário" value={comment} onChange={e=>setComment(e.target.value)} placeholder="Orientações para a minuta…" rows={4}/>}
      {error&&<p role="alert">{error}</p>}
    </div><footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Fechar</button>{!readOnly&&<button type="button" className="primary-button" disabled={busy||!comment.trim()} onClick={submit}>Salvar comentário</button>}</footer>
  </section></div>
}
