import {useEffect, useState} from 'react'
import {BarChart3, FileSpreadsheet, ClipboardCheck, LockKeyhole, Plus, Upload, Download} from 'lucide-react'
import {CATEGORIES, compareActivities, summarize, validateActivity} from '../utils/productivity.mjs'
import {exportCsv, makeReportPdf, parseProductivityFile, workbookBytes} from '../utils/productivity-files.mjs'
import {useAuth} from '../contexts/useAuth'
import './ProductivityPage.css'

const tabs=['Visão geral','Planilha','Conferência','Relatórios']
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
const blank=(data=today())=>({data,categoria:'Judicial',processo:'',parte:'',atividade:''})
const labels={data:'Data',categoria:'Categoria',processo:'Processo',parte:'Parte ou requerente',atividade:'Atividade'}
const fields=['data','categoria','processo','parte','atividade']
const textFields=fields.filter(key=>!['data','categoria'].includes(key))
const plain=row=>Object.fromEntries(fields.map(key=>[key,row[key]]))
const dateLabel=date=>date.split('-').reverse().join('/')
function download(data,type,name){
 const url=URL.createObjectURL(new Blob([data],{type})), a=document.createElement('a')
 a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export function ProductivityPage() {
 const {productivityRequest:request,currentUser}=useAuth()
 return <ProductivityWorkspace key={currentUser?.productivity?.scopeVersion??currentUser?.uid??'local'}
  request={request} capability={currentUser?.productivity} cloud={currentUser?.isCloud===true}/>
}

function ProductivityWorkspace({request,capability,cloud}) {
 const cabinet=capability ? capability.canAccessCabinet : !cloud
 const institutional=capability?.institutionReports===true
 const [state,setState]=useState(null),[tab,setTab]=useState(tabs[0]),[month,setMonth]=useState(today().slice(0,7))
 const [category,setCategory]=useState(''),[term,setTerm]=useState(''),[form,setForm]=useState(null),[pending,setPending]=useState(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [suggestions,setSuggestions]=useState([]),[external,setExternal]=useState(null),[sort,setSort]=useState('data')
 const [refresh,setRefresh]=useState(0),[institutionReport,setInstitutionReport]=useState(null)
 const sections=[...(cabinet?tabs:[]),...(institutional?['Consolidado da procuradoria']:[]) ]
 const activeTab=sections.includes(tab)?tab:sections[0]
 useEffect(()=>{
  let live=true
  if(!cabinet)return
  if(capability)setState(null)
  request({action:'list',...(capability?{month}:{})}).then(next=>{if(live)setState(next)}).catch(e=>{if(live){setState(null);setError(e.message)}})
  return()=>{live=false}
 },[request,refresh,capability,cabinet,month])
 useEffect(()=>{
  if(!institutional||activeTab!=='Consolidado da procuradoria')return
  let live=true
  setInstitutionReport(null)
  request({action:'institution',month}).then(result=>{if(live)setInstitutionReport(result)}).catch(e=>{if(live)setError(e.message)})
  return()=>{live=false}
 },[request,institutional,activeTab,month])
 const period=(state?.rows??[]).filter(r=>r.data.startsWith(month+'-')).sort((a,b)=>b.data.localeCompare(a.data))
 const report=(!capability&&state?.closed[month])||summarize(period,month)
 const closed=capability?state?.closed===true:Boolean(state?.closed[month]), canWrite=state?.canWrite&&!closed
 const visible=period.filter(r=>(!category||r.categoria===category)&&(!term||textFields.some(key=>r[key]?.toLocaleLowerCase('pt-BR').includes(term.toLocaleLowerCase('pt-BR')))))
  .sort((a,b)=>sort==='data'?b.data.localeCompare(a.data):a[sort].localeCompare(b[sort],'pt-BR'))
 const compared=external&&compareActivities(period,external.filter(row=>row.data.startsWith(month+'-')))
 const navigate=next=>{setTab(next);setForm(null);setPending(null);setError('');setNotice('')}
 async function run(fn){
  setBusy(true);setError('');setNotice('')
  try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function save(action,params,label){
  if(!state||busy)return
  await run(async()=>{
   try{
    const next=await request({action,expected:state.revision,...(capability?{month}:{}),...params})
    setState(next);setPending(null);setForm(null)
    if(action==='capture')setSuggestions(rows=>rows.filter(item=>item.sourceId!==params.sourceId))
    setNotice(label)
   }catch(e){if(e.status===409){setState(null);setRefresh(r=>r+1);throw Error('Os dados ou o fechamento mudaram. Confira a planilha atualizada.')}throw e}
  })
 }
 const change=(key,value)=>setForm(prior=>({...prior,row:{...prior.row,[key]:value}}))
 function submit(e){
  e.preventDefault()
  try{void save('save',{id:form.id,row:validateActivity(form.row)},'Lançamento salvo.')}catch(err){setError(err.message)}
 }
 function importFile(file,forComparison=false){
  if(!file)return
  void run(async()=>{
   const all=await parseProductivityFile(file)
   if(!all.length)throw Error('A planilha não tem lançamentos.')
   if(forComparison){setExternal(all);return}
   if(all.length>50||all.some(row=>!row.data.startsWith(month+'-')))throw Error('Importe até 50 lançamentos, todos do mês selecionado.')
   setPending({type:'import',rows:all})
  })
 }
 const exportFile=format=>void run(async()=>{
  if(format==='pdf')download(await makeReportPdf(month,report),'application/pdf','produtividade-'+month+'.pdf')
  else if(format==='xlsx')download(await workbookBytes(period),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','produtividade-'+month+'.xlsx')
  else download(exportCsv(period),'text/csv;charset=utf-8','produtividade-'+month+'.csv')
 })

 return <section className="page-stack productivity-page">
  <header className="minutas-title"><div><h1>Produtividade</h1><p>Lançamentos e relatórios do gabinete</p></div>
   {sections.length>0&&<label className="productivity-month">Competência <input type="month" value={month} onChange={e=>{if(e.target.value){setMonth(e.target.value);setForm(null);setPending(null)}}}/></label>}
  </header>
  {sections.length>0&&<nav aria-label="Seções de Produtividade" className="minutas-tabs">{sections.map(item=><button key={item} type="button" aria-pressed={activeTab===item} onClick={()=>navigate(item)}>{item}</button>)}</nav>}
  {error&&<p className="productivity-alert" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!sections.length?<section className="panel-card">{cloud&&!capability?<><h2>Produtividade indisponível</h2><p>Não foi possível verificar seu acesso agora. Tente recarregar a página.</p></>:<><h2>Sem gabinete vinculado</h2><p>Os lançamentos ficam disponíveis após sua vinculação a um gabinete.</p></>}</section>:activeTab==='Consolidado da procuradoria'?<section className="panel-card">
   <h2><BarChart3 size={20}/> Consolidado da procuradoria</h2>
   {institutionReport?<p>{institutionReport.total} lançamentos: {institutionReport.judicial} judiciais e {institutionReport.extrajudicial} extrajudiciais.</p>:!error&&<p role="status">Carregando consolidado…</p>}
  </section>:!state?<section className="panel-card">{error?<button className="secondary-button" onClick={()=>{setError('');setRefresh(n=>n+1)}}>Tentar novamente</button>:'Carregando lançamentos…'}</section>:<>
   {closed&&<p className="productivity-status"><LockKeyhole size={15}/> Competência fechada</p>}
   {activeTab===tabs[0]&&<>
    <div className="productivity-counters">{[['Judiciais',report.judicial],['Extrajudiciais',report.extrajudicial],['Total',report.total]].map(([label,value])=><section className="panel-card" key={label}><span>{label}</span><strong>{value}</strong></section>)}</div>
    <section className="panel-card"><h2><BarChart3 size={20}/> Atividades por tipo</h2>{report.activities.length?<ul className="productivity-list">{report.activities.map(([name,count])=><li key={name}><span>{name}</span><strong>{count}</strong></li>)}</ul>:<p>Nenhum lançamento nesta competência.</p>}</section>
   </>}
   {activeTab===tabs[1]&&<section className="panel-card productivity-stack">
    <div className="productivity-controls">
     <label>Categoria <select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas</option>{CATEGORIES.map(value=><option key={value}>{value}</option>)}</select></label>
     <label>Pesquisar <input type="search" value={term} onChange={e=>setTerm(e.target.value)}/></label>
     <label>Ordenar por <select value={sort} onChange={e=>setSort(e.target.value)}>{fields.map(key=><option value={key} key={key}>{labels[key]}</option>)}</select></label>
     {canWrite&&<button className="primary-button" type="button" disabled={busy} onClick={()=>setForm({id:null,row:blank(today().startsWith(month+'-')?today():month+'-01')})}><Plus size={16}/> Novo lançamento</button>}
     {canWrite&&<button className="secondary-button" type="button" disabled={busy} onClick={()=>void run(async()=>setSuggestions(await request({action:'suggest',...(capability?{month}:{})})))}><ClipboardCheck size={16}/> Buscar minutas concluídas</button>}
     {canWrite&&<label className="productivity-file"><Upload size={14}/> Importar planilha <input type="file" accept=".csv,.xlsx" disabled={busy} onChange={e=>{importFile(e.target.files[0]);e.target.value=''}}/></label>}
    </div>
    {form&&<form className="productivity-controls" aria-label="Lançamento" onSubmit={submit}>
     {fields.map(key=><label key={key}>{labels[key]} {key==='categoria'?<select value={form.row[key]} onChange={e=>change(key,e.target.value)}>{CATEGORIES.map(v=><option key={v}>{v}</option>)}</select>:<input type={key==='data'?'date':'text'} required={key==='data'||key==='atividade'} maxLength={{processo:100,parte:300,atividade:200}[key]} value={form.row[key]} onChange={e=>change(key,e.target.value)}/>}</label>)}
     <button className="primary-button" disabled={busy}>Salvar lançamento</button><button className="secondary-button" type="button" onClick={()=>setForm(null)}>Cancelar</button>
    </form>}
    {suggestions.filter(r=>r.data.startsWith(month+'-')).map(row=><div className="productivity-inline" key={row.sourceId}><span>{row.atividade} · {row.processo} · {dateLabel(row.data)}</span>{canWrite&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>void save('capture',{sourceId:row.sourceId},'Lançamento da minuta registrado.')}>Registrar minuta</button>}</div>)}
    <div className="productivity-table-wrap"><table><thead><tr>{fields.map(key=><th scope="col" key={key}>{labels[key]}</th>)}{canWrite&&<th scope="col">Ações</th>}</tr></thead>
     <tbody>{visible.map(r=><tr key={r.id}>{fields.map(key=><td key={key}>{key==='data'?dateLabel(r.data):r[key]||'—'}</td>)}{canWrite&&<td><button className="secondary-button" disabled={busy} onClick={()=>setForm({id:r.id,row:plain(r)})}>Editar</button>{state.canDelete&&<button className="secondary-button" disabled={busy} onClick={()=>setPending({type:'remove',row:r})}>Excluir</button>}</td>}</tr>)}</tbody>
    </table></div>
    {!visible.length&&<p>Nenhum lançamento para os filtros selecionados.</p>}
   </section>}
   {activeTab===tabs[2]&&<section className="panel-card productivity-stack"><h2><ClipboardCheck size={20}/> Conferência com planilha externa</h2>
    <label>Relatório externo <input type="file" accept=".csv,.xlsx" disabled={busy} onChange={e=>{importFile(e.target.files[0],true);e.target.value=''}}/></label>
    {compared&&<div className="productivity-reconcile">{[['No gabinete, ausentes no arquivo',compared.missing],['No arquivo, sem correspondência no gabinete',compared.extra]].map(([label,rows])=><section key={label}><h3>{label}: {rows.length}</h3><ul>{rows.map((r,i)=><li key={i}>{dateLabel(r.data)} · {r.atividade} · {r.processo||r.parte||'Sem processo'}</li>)}</ul></section>)}</div>}
   </section>}
   {activeTab===tabs[3]&&<section className="panel-card productivity-stack"><h2><FileSpreadsheet size={20}/> Relatório mensal</h2><p>{report.total} lançamentos, sendo {report.judicial} judiciais e {report.extrajudicial} extrajudiciais.</p>
    <div className="productivity-controls">{['pdf','xlsx','csv'].map(format=><button type="button" className="secondary-button" key={format} disabled={busy} onClick={()=>exportFile(format)}><Download size={16}/> Exportar {format.toUpperCase()}</button>)}
     {canWrite&&state.canDelete&&period.length>0&&<button className="primary-button" type="button" disabled={busy} onClick={()=>setPending({type:'close'})}><LockKeyhole size={16}/> Fechar competência</button>}</div>
   </section>}
   {pending&&<section className="panel-card productivity-stack" aria-label="Confirmar operação"><h2>Confirmar {pending.type==='import'?'importação':pending.type==='close'?'fechamento':'exclusão'}</h2>
    <p>{pending.type==='import'?pending.rows.length+' linhas para revisar. Registros idênticos não serão duplicados.':pending.type==='close'?'Após o fechamento, os dados deste mês ficam disponíveis apenas para consulta e exportação.':pending.row.atividade}</p>
    {pending.type==='import'&&<ul className="productivity-list">{pending.rows.map((r,i)=><li key={i}>{dateLabel(r.data)} · {r.atividade} · {r.processo||r.parte||'Sem processo'}</li>)}</ul>}
    <div className="productivity-controls"><button className="primary-button" disabled={busy} onClick={()=>pending.type==='import'?save('import',{rows:pending.rows},'Importação concluída.'):pending.type==='remove'?save('remove',{id:pending.row.id},'Lançamento excluído.'):save('close',{month},'Competência fechada.')}>Confirmar</button><button className="secondary-button" disabled={busy} onClick={()=>setPending(null)}>Cancelar</button></div>
   </section>}
  </>}
 </section>
}
