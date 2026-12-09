import {useEffect,useRef,useState} from 'react'
import {History,X} from 'lucide-react'
import {useAuth} from '../../contexts/useAuth'
import './ProcessHistory.css'

const filters=[['all','Tudo'],['access','Acessos'],['drafts','Minutas'],['deadlines','Prazos']]
const labels={autos_opened:'Abriu os autos',draft_created:'Criou uma minuta',draft_saved:'Salvou uma minuta',
 draft_completed:'Concluiu uma minuta',deadline_created:'Cadastrou um prazo',deadline_changed:'Alterou um prazo',
 deadline_closed:'Encerrou um prazo',deadline_removed:'Removeu um prazo'}
const format=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium'})

export function ProcessHistoryButton({processId}){
 const {processHistory,currentUser}=useAuth()
 const [open,setOpen]=useState(false)
 if(!processHistory||!processId||!['standard','pgm'].includes(currentUser?.profileMode))return null
 return <>
  <button type="button" className="secondary-button" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
   <History size={16} aria-hidden="true"/> Histórico do processo
  </button>
  {open&&<ProcessHistoryDialog processId={processId} load={processHistory} onClose={()=>setOpen(false)}/>}
 </>
}

export function ProcessHistoryDialog({processId,load,onClose}){
 const dialog=useRef(null), loader=useRef(load), sequence=useRef(0)
 const [filter,setFilter]=useState('all'),[rows,setRows]=useState([]),[more,setMore]=useState(false)
 const [loading,setLoading]=useState(true),[error,setError]=useState(false),[reload,setReload]=useState(0)
 loader.current=load
 useEffect(()=>{
  const el=dialog.current
  el.showModal()
  return()=>{sequence.current++;if(el.open)el.close()}
 },[])
 useEffect(()=>{void fetchRows(filter,null)},[processId,filter,reload])
 async function fetchRows(category,before){
  const request=++sequence.current
  setLoading(true);setError(false)
  if(!before){setRows([]);setMore(false)}
  try{
   const page=await loader.current(processId,'list',{filter:category,before})
   if(sequence.current!==request)return
   setRows(old=>before?[...old,...page.slice(0,50)]:page.slice(0,50));setMore(page.length>50)
  }catch{if(sequence.current===request)setError(true)}
  finally{if(sequence.current===request)setLoading(false)}
 }
 return <dialog className="process-history" ref={dialog} aria-label="Histórico do processo" onCancel={e=>{e.preventDefault();onClose()}}>
  <header><h2>Histórico do processo</h2><button className="case-tool" type="button" aria-label="Fechar histórico" onClick={onClose}><X size={20}/></button></header>
  <div className="process-history-filters" aria-label="Filtrar registros">
   {filters.map(([id,label])=><button type="button" className="secondary-button" aria-pressed={filter===id} key={id}
    onClick={()=>{if(filter!==id){sequence.current++;setRows([]);setMore(false);setLoading(true);setError(false);setFilter(id)}}}>{label}</button>)}
  </div>
  <div className="process-history-content">
   {loading&&<p role="status">Carregando histórico…</p>}
   {error&&<p role="alert">Não foi possível carregar o histórico. <button type="button" className="secondary-button" onClick={()=>setReload(x=>x+1)}>Tentar novamente</button></p>}
   {!loading&&!error&&!rows.length&&<p>Nenhum registro neste filtro.</p>}
   {rows.length>0&&<ul>{rows.map(row=><li key={row.id}>
    <div><strong>{row.name}</strong><small>{[row.role,row.cabinet].filter(Boolean).join(' · ')||'Cargo e gabinete não informados'}</small></div>
    <div><span>{labels[row.action]||'Registro interno'}</span><time dateTime={row.date}>{format.format(new Date(row.date))}</time></div>
   </li>)}</ul>}
   {more&&<button type="button" className="secondary-button" disabled={loading} onClick={()=>void fetchRows(filter,rows.at(-1).id)}>Carregar mais</button>}
  </div>
 </dialog>
}
