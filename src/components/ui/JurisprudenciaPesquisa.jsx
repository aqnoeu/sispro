import {useRef,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Search,ExternalLink,Copy,BookmarkPlus} from 'lucide-react'
import {CORES,PORTAL,citation,draftRecord} from '../../../electron/tjes.mjs'
import {useAuth} from '../../contexts/useAuth'
import {canAccess} from '../../utils/mechanicAccess.js'

export function JurisprudenciaPesquisa({user,onInsert,disabled=false}){
  const navigate=useNavigate()
  const {searchJurisprudencia}=useAuth()
  const [query,setQuery]=useState(''),[core,setCore]=useState('pje2g'),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[ack,setAck]=useState(false)
  const lock=useRef(false)
  const allowed=canAccess(user,'jurisprudencia',1),canSave=canAccess(user,'jurisprudencia',2)
  async function search(page=1){
    if(!allowed||!ack||lock.current)return
    lock.current=true;setBusy(true);setError('');setNotice('')
    try{
      const params={core,query,page}
      const data=globalThis.siproJurisprudencia?.search?await globalThis.siproJurisprudencia.search(params):user?.isCloud?await searchJurisprudencia(params):(()=>{throw Error('Pesquisa externa indisponível nesta prévia. Use a versão oficial ou o aplicativo Windows.')})()
      setResult({...data,page})
    }catch(e){setResult(null);setError('Não foi possível consultar o TJES. '+(e?.message==='Failed to fetch'?'Falha de conexão com o serviço do Sispro.':e?.message||'Falha de conexão.')+' Use o portal oficial se necessário.')}
    finally{lock.current=false;setBusy(false)}
  }
  function reset(){setResult(null);setNotice('');setError('')}
  async function copy(row){try{await navigator.clipboard.writeText(citation(row));setNotice('Citação copiada. Confira os dados no portal antes do protocolo.')}catch(e){setNotice(e.message||'Não foi possível copiar.')}}
  function save(row){if(!canSave||disabled)return;try{navigate('/jurisprudencia/cadastro',{state:{tjesDraft:draftRecord(row)}})}catch(e){setNotice(e.message)}}
  if(!allowed)return null
  return <section className="form-panel">
    <div className="form-panel__header"><div><h4>Pesquisar no TJES</h4><p>Consulta externa experimental ao portal público. Sem inteligência artificial. Outros tribunais ainda não integrados.</p></div><a className="table-link" href={PORTAL} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Portal oficial</a></div>
    <form className="record-form" onSubmit={e=>{e.preventDefault();search()}}>
      <div className="record-form__grid">
        <label className="form-field form-field--full"><span>Termos ou número do processo</span><input type="search" required minLength={3} maxLength={240} value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);reset()}} placeholder='Ex.: fornecimento de medicamentos'/></label>
        <label className="form-field"><span>Base do TJES</span><select value={core} disabled={busy} onChange={e=>{setCore(e.target.value);reset()}}>{Object.entries(CORES).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      </div>
      <label><input type="checkbox" checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/> Enviar somente estes termos ao TJES (via servidor Sispro na versão web). Não incluir dados sigilosos.</label>
      <div className="record-form__actions"><button className="primary-button" disabled={busy||!ack||query.trim().length<3} type="submit"><Search size={16}/> {busy?'Consultando…':'Pesquisar'}</button></div>
    </form>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {result&&<div className="jurisprudencia-list" aria-busy={busy}>
      <p>{result.total===null?result.rows.length+' resultado(s) nesta página':result.total+' resultado(s) informados pela fonte'} · Página {result.page}</p>
      {!result.rows.length&&<p>Nenhum resultado nesta página.</p>}
      {result.rows.map(row=><article className="jurisprudencia-card" key={row.id}>
        <span className="jurisprudencia-card__eyebrow">TJES · {CORES[row.core]}</span>
        <strong>{row.numeroProcesso||'Número não informado'}</strong>
        <p>{[row.orgao,row.relator,row.data].filter(Boolean).join(' · ')||'Metadados não informados'}</p>
        <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row.ementa||'Ementa não fornecida pela fonte.'}</p>
        {row.inteiroTeor&&<details><summary>Inteiro teor</summary><div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:420,overflow:'auto'}}>{row.inteiroTeor}</div></details>}
        <div className="record-form__actions">
          <button type="button" className="secondary-button" disabled={busy||!row.ementa||!row.numeroProcesso} onClick={()=>copy(row)}><Copy size={15}/> Copiar citação</button>
          {!onInsert&&canSave&&<button type="button" className="secondary-button" disabled={busy||disabled||!row.ementa||!row.numeroProcesso} onClick={()=>save(row)}><BookmarkPlus size={15}/> Revisar e salvar</button>}
          {onInsert&&<button type="button" className="secondary-button" disabled={busy||disabled||!row.ementa||!row.numeroProcesso} onClick={()=>{try{if(!onInsert(citation(row)))throw Error('Posicione o cursor em um parágrafo editável, sem seleção.');setNotice('Citação inserida. Revise antes de salvar.')}catch(e){setNotice(e.message)}}}>Inserir na minuta</button>}
        </div>
      </article>)}
      <div className="record-form__actions"><button type="button" className="secondary-button" disabled={busy||!ack||result.page===1} onClick={()=>search(result.page-1)}>Anterior</button><button type="button" className="secondary-button" disabled={busy||!ack||result.page>=100||(result.total===null?result.rows.length<10:result.page*10>=result.total)} onClick={()=>search(result.page+1)}>Próxima</button></div>
    </div>}
  </section>
}
