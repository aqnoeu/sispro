import {useState} from 'react'
import {ExternalLink,Search} from 'lucide-react'
import {searchDjen} from '../../services/local/database.js'

const official='https://comunica.pje.jus.br/consulta'
const dt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})
const br=date=>date.split('-').reverse().join('/')
const certificate=row=>typeof row.link==='string'&&/^https:\/\/comunicaapi\.pje\.jus\.br\/api\/v1\/comunicacao\/[A-Za-z0-9_-]{12,128}\/certidao$/.test(row.link)?row.link:null

export function DjenSearch({user}){
 const today=dt.format(new Date())
 const [period,setPeriod]=useState(()=>({from:dt.format(new Date(Date.now()-6*86400000)),to:today}))
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function search(page){
  if(busy)return
  setBusy(true);setError('');setResult(null)
  try{setResult(await searchDjen(user,{...period,page}))}
  catch(e){setError(e.message||'Não foi possível consultar o DJEN.')}
  finally{setBusy(false)}
 }
 function change(e){
  const {name,value}=e.target
  setPeriod(p=>({...p,[name]:value}));setResult(null);setError('')
 }
 return <section className="panel-card comm-form djen-panel" aria-label="Consulta ao DJEN">
  <h2>Publicações do DJEN</h2>
  <p>Consulta pública do TJES pela OAB cadastrada no seu Perfil. Não precisa conectar ao PJe.</p>
  <form className="djen-period" onSubmit={e=>{e.preventDefault();search(1)}}>
   <label>De<input type="date" name="from" value={period.from} max={period.to||today} onChange={change} required disabled={busy}/></label>
   <label>Até<input type="date" name="to" value={period.to} min={period.from} max={today} onChange={change} required disabled={busy}/></label>
   <button className="primary-button" disabled={busy}><Search size={16} aria-hidden="true"/> Consultar DJEN</button>
  </form>
  <small>Até 31 dias por consulta. A data exibida é a de disponibilização, não o vencimento do prazo.</small>
  <a href={official} target="_blank" rel="noopener noreferrer">Abrir o portal oficial do DJEN</a>
  {busy&&<p role="status">Consultando o DJEN…</p>}
  {error&&<p role="alert">{error}</p>}
  {result&&<div className="djen-results">
   <p role="status">{result.count===0?'Nenhuma publicação encontrada':result.count+' publicação(ões) encontrada(s)'} para OAB/{result.uf} {result.oab} no período.</p>
   {!!result.rows.length&&<ul className="djen-list">{result.rows.map(row=><li key={row.hash} className="comm-card">
    <h3>{row.process}</h3><p>{[row.kind,row.courtUnit].filter(Boolean).join(' · ')}</p>
    <small>Disponibilizada em {br(row.date)}</small>
    {certificate(row)&&<a href={certificate(row)} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true"/> Ver publicação oficial</a>}
   </li>)}</ul>}
   {(result.page>1||result.more)&&<div className="comm-tabs" aria-label="Páginas do DJEN">
    <button className="secondary-button" type="button" disabled={result.page<=1} onClick={()=>search(result.page-1)}>Anterior</button>
    <button className="secondary-button" type="button" disabled={!result.more||result.limitReached} onClick={()=>search(result.page+1)}>Próxima</button>
   </div>}
   {result.limitReached&&<p>Reduza o período para consultar as publicações restantes.</p>}
  </div>}
 </section>
}
