import {useEffect,useMemo,useRef,useState} from 'react'
import {Mail,FileText,FileCheck,Link2,X,Check,ChevronDown} from 'lucide-react'
import {dateKey} from '../../utils/minutas.mjs'
import {communicationStatus,communicationPending,localToday,resolveDocument} from '../../utils/communications.mjs'
import {saveCommunication} from '../../services/local/communications.js'
import '../../styles/communications.css'

const dateLabel=value=>dateKey(value)?dateKey(value).split('-').reverse().join('/'):'Não informada'
const docTitle=d=>[d.reference||d.pjeReference,d.name].filter(Boolean).join(' · ')
export function CaseCommunications({process,rows,docs,user,canWrite,onClose,onDocument,initialDeadline}){
  const ref=useRef(null),savingRef=useRef(false)
  const [tab,setTab]=useState('all'),[expanded,setExpanded]=useState(initialDeadline?'stored:'+initialDeadline:null)
  const [operation,setOperation]=useState(null),[selected,setSelected]=useState([]),[date,setDate]=useState(''),[docId,setDocId]=useState(''),[reference,setReference]=useState('')
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState('')
  const today=localToday()
  const documents=useMemo(()=>docs.filter(d=>!d.cover),[docs])
  const ordered=[...rows].sort((a,b)=>(dateKey(a.vencimento)||'9999').localeCompare(dateKey(b.vencimento)||'9999'))
  const open=ordered.filter(communicationPending),closed=ordered.filter(r=>!communicationPending(r))
  const visible=tab==='open'?open:tab==='closed'?closed:ordered
  const available=open.filter(r=>r.documentId)
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return()=>{if(dialog?.open)dialog.close()}},[])
  function begin(kind,row){
    setFeedback('');setOperation({kind,key:row?.deadlineKey||null});setSelected(row?.documentId?[row.documentId]:[]);setDate('');setReference('');setDocId('')
  }
  function cancel(){setOperation(null);setSelected([]);setFeedback('')}
  async function submit(e){
    e.preventDefault()
    if(!canWrite||savingRef.current||!operation||!selected.length)return
    const document=documents.find(d=>d.id===docId)||null
    if(docId&&!document){setFeedback('O documento selecionado não está mais disponível.');return}
    if(operation.kind!=='protocol'&&!document){setFeedback('Selecione um documento.');return}
    savingRef.current=true;setBusy(true);setFeedback('')
    try{
      await saveCommunication({process,ids:selected,user,kind:operation.kind,date,document,reference})
      setOperation(null);setSelected([]);setFeedback('Registro salvo.')
    }catch(err){setFeedback(err.message||'Não foi possível salvar.')}
    finally{savingRef.current=false;setBusy(false)}
  }
  function openDoc(document){if(!document||savingRef.current)return;onClose();onDocument(document.id)}
  return <dialog ref={ref} className="case-communications" aria-labelledby="case-communications-title" onCancel={e=>{e.preventDefault();if(!savingRef.current)onClose()}}>
    <header className="comm-header"><Mail size={20} aria-hidden="true"/><div><h2 id="case-communications-title">Comunicações processuais</h2><small>{process.numero}</small></div><button type="button" className="comm-icon" aria-label="Fechar comunicações" disabled={busy} onClick={onClose}><X size={20}/></button></header>
    <nav className="comm-tabs" aria-label="Filtrar comunicações">{[['all','Todas',ordered.length],['open','Em aberto',open.length],['closed','Encerradas',closed.length]].map(([key,label,n])=><button type="button" key={key} aria-pressed={tab===key} disabled={busy} onClick={()=>setTab(key)}>{label} <small>{n}</small></button>)}</nav>
    <div className="comm-body">
      {canWrite&&available.length>0&&!operation&&<button type="button" className="secondary-button comm-register" onClick={()=>begin('protocol')}><FileCheck size={16}/> Registrar protocolo</button>}
      {feedback&&<p role={feedback==='Registro salvo.'?'status':'alert'} className="comm-feedback">{feedback}</p>}
      {operation&&<form className="comm-form" onSubmit={submit}>
        <strong>{operation.kind==='protocol'?'Registrar protocolo manual':operation.kind==='communication'?'Vincular comunicação recebida':'Vincular peça de resposta'}</strong>
        {operation.kind==='protocol'&&<>
          <label>Data efetiva do protocolo *<input type="date" required max={today} value={date} onChange={e=>setDate(e.target.value)} disabled={busy}/></label>
          <label>ID do protocolo (opcional)<input type="text" value={reference} maxLength={120} onChange={e=>setReference(e.target.value)} disabled={busy}/></label>
          <fieldset><legend>Quais prazos foram atendidos?</legend>{available.map(r=><label className="comm-check" key={r.deadlineKey}><input type="checkbox" checked={selected.includes(r.documentId)} disabled={busy} onChange={e=>setSelected(old=>e.target.checked?[...old,r.documentId]:old.filter(id=>id!==r.documentId))}/><span>{r.item||'Prazo processual'} <small>{dateLabel(r.vencimento)}</small></span></label>)}</fieldset>
        </>}
        <label>{operation.kind==='communication'?'Comunicação recebida *':operation.kind==='response'?'Peça de resposta *':'Peça de resposta (opcional)'}<select value={docId} onChange={e=>setDocId(e.target.value)} required={operation.kind!=='protocol'} disabled={busy}><option value="">{operation.kind==='protocol'?'Sem vincular documento':'Selecione nos autos'}</option>{documents.map(d=><option key={d.id} value={d.id}>{docTitle(d)}</option>)}</select></label>
        {operation.kind==='protocol'&&<small>Registro interno: não transmite petição ao tribunal. A peça poderá ser vinculada depois.</small>}
        <div className="comm-actions"><button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Cancelar</button><button type="submit" className="primary-button" disabled={busy||!selected.length||(operation.kind==='protocol'?!date:!docId)}>{busy?'Salvando…':operation.kind==='protocol'?'Registrar e encerrar '+selected.length+' prazo(s)':'Salvar vínculo'}</button></div>
      </form>}
      {!visible.length&&<p className="comm-empty">Nenhuma comunicação nesta seção.</p>}
      {visible.map(row=>{
        const key=row.deadlineKey,status=communicationStatus(row,today),isExpanded=expanded===key,protocol=row.protocoloManual
        const receivedLink=row.comunicacaoDocumento
        const responseLink=row.respostaDocumento||protocol?.documento
        const received=resolveDocument(receivedLink,documents),response=resolveDocument(responseLink,documents)
        const canLink=canWrite&&!!row.documentId&&!operation
        return <article className="comm-item" key={key}>
          <button type="button" className="comm-summary" aria-expanded={isExpanded} onClick={()=>setExpanded(isExpanded?null:key)} disabled={busy}><Mail size={19} aria-hidden="true"/><span className="comm-summary-name"><strong>{row.item||'Prazo processual'}</strong><small>{row.dataRecebimento?'Recebida em '+dateLabel(row.dataRecebimento):row.parte||'Comunicação processual'}</small></span><span className="comm-date"><strong>{dateLabel(row.vencimento)}</strong><small className={status==='Vencido sem protocolo'?'comm-overdue':''}>{status}</small></span><ChevronDown size={16} aria-hidden="true"/></button>
          {isExpanded&&<div className="comm-item-details">
            <div className="comm-document"><FileText size={17}/><div><strong>Comunicação recebida</strong><small>{received?docTitle(received):receivedLink?receivedLink.name+' · arquivo indisponível':'Documento não vinculado'}</small></div>{received&&<button type="button" className="comm-text-button" onClick={()=>openDoc(received)}>Ver</button>}{canLink&&<button type="button" className="comm-text-button" onClick={()=>begin('communication',row)}><Link2 size={14}/> {receivedLink?'Alterar':'Vincular'}</button>}</div>
            {status==='Protocolado'&&<><div className="comm-document"><FileCheck size={17}/><div><strong>Peça de resposta</strong><small>{response?docTitle(response):responseLink?responseLink.name+' · arquivo indisponível':'Documento não vinculado'}</small></div>{response&&<button type="button" className="comm-text-button" onClick={()=>openDoc(response)}>Ver</button>}{canLink&&<button type="button" className="comm-text-button" onClick={()=>begin('response',row)}><Link2 size={14}/> {responseLink?'Alterar':'Vincular'}</button>}</div>{protocol&&<p className="comm-protocol"><Check size={15}/> Protocolo informado em {dateLabel(protocol.data)}{protocol.referencia?' · ID '+protocol.referencia:''}{protocol.nomeUsuario?' · registrado por '+protocol.nomeUsuario:''}{dateKey(row.vencimento)&&protocol.data>dateKey(row.vencimento)?' · após o vencimento':''}</p>}</>}
            {communicationPending(row)&&canLink&&<button type="button" className="secondary-button comm-register" onClick={()=>begin('protocol',row)}><FileCheck size={16}/> Informar protocolo manual</button>}
            {!row.documentId&&<small>Registro legado. Regularize o cadastro na aba Demandas e prazos antes de vincular documentos ou registrar protocolo.</small>}
          </div>}
        </article>
      })}
    </div>
  </dialog>
}
