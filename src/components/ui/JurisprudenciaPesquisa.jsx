import {useRef,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {Search,ExternalLink,Copy,BookmarkPlus} from 'lucide-react'
import {PORTAL,DATA_PORTAL,citation,draftRecord,searchSTJ} from '../../utils/stjSearch.mjs'
import sources from '../../data/stj-sources.json'
import {canAccess} from '../../utils/mechanicAccess.js'
const loaders=import.meta.glob('../../data/stj-generated/*.json',{import:'default'})
const links=[['STJ · pesquisa completa',PORTAL],['STF','https://jurisprudencia.stf.jus.br/'],['TJES','https://sistemas.tjes.jus.br/consulta-jurisprudencia/'],['CNJ · Banco Nacional de Precedentes','https://www.cnj.jus.br/tecnologia-da-informacao-e-comunicacao/justica-4-0/banco-nacional-de-precedentes-bnp/']]
const cache=new Map()
async function load(group){
 if(cache.has(group))return cache.get(group)
 const loader=loaders['../../data/stj-generated/'+group+'.json']
 if(!loader)throw Error('O índice STJ ainda não está disponível nesta compilação.')
 const rows=await loader()
 if(!Array.isArray(rows)||!rows.length)throw Error('Índice STJ indisponível.')
 cache.set(group,rows);return rows
}
export function JurisprudenciaPesquisa({user,onInsert,disabled=false}){
 const navigate=useNavigate()
 const [query,setQuery]=useState(''),[group,setGroup]=useState('primeira-turma'),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const lock=useRef(false)
 const allowed=canAccess(user,'jurisprudencia',1),canSave=canAccess(user,'jurisprudencia',2)
 function reset(){setResult(null);setError('');setNotice('')}
 async function search(page=1){
  if(!allowed||lock.current)return
  lock.current=true;setBusy(true);setError('');setNotice('')
  try{setResult(searchSTJ(await load(group),query,page))}
  catch(e){setResult(null);setError(e?.message||'Falha na pesquisa STJ.')}
  finally{lock.current=false;setBusy(false)}
 }
 async function copy(row){try{await navigator.clipboard.writeText(citation(row));setNotice('Citação copiada. Confira o julgamento antes do protocolo.')}catch(e){setNotice(e?.message||'Não foi possível copiar.')}}
 function save(row){if(!canSave||disabled)return;navigate('/jurisprudencia/cadastro',{state:{tjesDraft:draftRecord(row)}})}
 if(!allowed)return null
 return <section className="form-panel">
  <div className="form-panel__header"><div><h4>Pesquisar no STJ</h4><p>Dados abertos oficiais (CC BY). Busca local, sem enviar os termos ao tribunal, sem inteligência artificial.</p></div><a className="table-link" href={DATA_PORTAL} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Fonte dos dados</a></div>
  <p>Acervo parcial: espelhos incluídos nas extrações de agosto, setembro e outubro de 2026 da Primeira Seção e das duas Turmas de Direito Público. A data de extração não é a data do julgamento. Para o histórico completo, utilize o portal do STJ.</p>
  <form className="record-form" onSubmit={e=>{e.preventDefault();search()}}>
   <div className="record-form__grid">
    <label className="form-field form-field--full"><span>Termos, classe ou número do processo</span><input type="search" required minLength={3} maxLength={240} value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);reset()}} placeholder='Ex.: fornecimento de medicamentos'/></label>
    <label className="form-field"><span>Órgão julgador</span><select value={group} disabled={busy} onChange={e=>{setGroup(e.target.value);reset()}}>{Object.entries(sources.groups).map(([id,g])=><option key={id} value={id}>{g.label}</option>)}</select></label>
   </div>
   <div className="record-form__actions"><button className="primary-button" disabled={busy||query.trim().length<3} type="submit"><Search size={16}/> {busy?'Pesquisando…':'Pesquisar'}</button></div>
  </form>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {result&&<div className="jurisprudencia-list" aria-busy={busy}>
   <p>{result.total} resultado(s) no acervo parcial · Página {result.page}</p>
   {!result.rows.length&&<p>Nenhum resultado neste recorte. Consulte a pesquisa completa do STJ.</p>}
   {result.rows.map(row=><article className="jurisprudencia-card" key={row.id}>
    <span className="jurisprudencia-card__eyebrow">STJ · {row.orgao}</span><strong>{row.numeroProcesso}</strong>
    <p>{[row.relator,row.data,row.publicacao].filter(Boolean).join(' · ')}</p>
    <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row.ementa}</p>
    {row.tese&&<p><strong>Tese:</strong> {row.tese}</p>}
    {row.decisao&&<details><summary>Decisão constante do espelho (não é o inteiro teor)</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row.decisao}</p></details>}
    <a className="table-link" href={row.source} target="_blank" rel="noreferrer">Arquivo oficial · espelho {row.id}</a>
    <div className="record-form__actions"><button type="button" className="secondary-button" onClick={()=>copy(row)}><Copy size={15}/> Copiar citação</button>
     {!onInsert&&canSave&&<button type="button" className="secondary-button" disabled={disabled} onClick={()=>save(row)}><BookmarkPlus size={15}/> Revisar e salvar</button>}
     {onInsert&&<button type="button" className="secondary-button" disabled={disabled} onClick={()=>{try{if(!onInsert(citation(row)))throw Error('Posicione o cursor em um parágrafo editável.');setNotice('Citação inserida. Revise antes de salvar.')}catch(e){setNotice(e.message)}}}>Inserir na minuta</button>}
    </div></article>)}
   <div className="record-form__actions"><button type="button" className="secondary-button" disabled={busy||result.page===1} onClick={()=>search(result.page-1)}>Anterior</button><button type="button" className="secondary-button" disabled={busy||result.page*10>=result.total} onClick={()=>search(result.page+1)}>Próxima</button></div>
  </div>}
  <div className="record-form__actions" aria-label="Portais oficiais">{links.map(([label,url])=><a key={url} href={url} target="_blank" rel="noreferrer" className="secondary-button"><ExternalLink size={15}/> {label}</a>)}</div>
 </section>
}
