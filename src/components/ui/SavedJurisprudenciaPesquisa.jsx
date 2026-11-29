
import {useState} from 'react'
import {Scale,Copy,ExternalLink,UserRound,CalendarDays,Search} from 'lucide-react'
import {useCollectionData} from '../../services/local/useCollectionData'
import {rowBelongsToSector} from '../../utils/sectorScope'
import {precedentes} from '../../data/mockData'
import {highlightSTJ} from '../../utils/stjHighlight.mjs'
import {savedParagraphs,savedTitle,savedCitation,savedSource,searchSavedPrecedents} from '../../utils/savedJurisprudence.mjs'
function Highlight({value,query}){return highlightSTJ(value,query).map((part,i)=>part.match?<mark key={i} className="stj-result__highlight">{part.text}</mark>:part.text)}
export function SavedJurisprudenciaPesquisa({user,mine,onInsert,disabled}){
 const [query,setQuery]=useState(''),[page,setPage]=useState(1),[notice,setNotice]=useState('')
 const {rows,loading,error}=useCollectionData({collectionName:'precedentes',fallbackData:precedentes,orderByField:'createdAtTs',orderDirection:'desc',clientFilter:user.isAdmin?null:r=>rowBelongsToSector(r,user.sectorId)})
 const result=searchSavedPrecedents(rows,query,user.uid,mine,page)
 async function copy(row){try{await navigator.clipboard.writeText(savedCitation(row));setNotice('Citação copiada. Confira o julgamento antes do protocolo.')}catch(e){setNotice(e.message||'Não foi possível copiar.')}}
 function insert(row){try{if(!onInsert(savedCitation(row)))throw Error('Posicione o cursor em um parágrafo editável.');setNotice('Citação inserida. Revise antes de salvar.')}catch(e){setNotice(e.message)}}
 return <section className="form-panel saved-juris-panel"><div className="form-panel__header"><div><h4>{mine?'Meus cadastros':'Acervo de jurisprudência'}</h4><p>{mine?'Precedentes cadastrados por você.':'Precedentes já salvos no acervo autorizado.'}</p></div></div>
 <label className="form-field"><span>Pesquisar no acervo</span><input type="search" value={query} maxLength={240} placeholder="Ementa, tribunal, processo ou relator" onChange={e=>{setQuery(e.target.value);setPage(1);setNotice('')}}/></label>
 {loading&&<p role="status">Carregando acervo…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {!loading&&!error&&<div className="stj-results"><div className="stj-results__summary"><strong>{result.total} resultado(s)</strong><span>Página {result.page} de {Math.max(1,Math.ceil(result.total/10))}</span></div>
 {!result.total&&<p>{query?'Nenhum precedente corresponde à busca.':mine?'Você ainda não possui precedentes cadastrados neste acervo.':'Nenhum precedente disponível no acervo.'}</p>}
 {result.rows.map(row=><article className="process-card stj-result saved-juris-result" key={row.documentId||row.id}>
 <header className="stj-result__header"><div className="stj-result__identity"><span className="process-card__folder"><Scale size={19} aria-hidden="true"/></span><div><span className="stj-result__eyebrow"><Highlight value={row.tribunal||'Acervo jurídico'} query={query}/></span><h5><Highlight value={savedTitle(row)} query={query}/></h5></div></div>{savedSource(row)&&<a className="process-card__access" href={savedSource(row)} target="_blank" rel="noreferrer">Fonte cadastrada <ExternalLink size={15}/></a>}</header>
 <div className="stj-result__meta">{row.relator&&<span><UserRound size={15}/> Relator: <Highlight value={row.relator} query={query}/></span>}{row.data&&<span><CalendarDays size={15}/> Julgamento: {row.data}</span>}</div>
 <section className="stj-result__body"><h6>Ementa</h6><div className="stj-result__text">{savedParagraphs(row).map((p,i)=><p key={i}><Highlight value={p} query={query}/></p>)}</div></section>
 {row.tese&&<section className="stj-result__body"><h6>Tese</h6><div className="stj-result__text"><p><Highlight value={row.tese} query={query}/></p></div></section>}
 <div className="process-card__footer stj-result__footer"><small>{row.createdByUid===user.uid?'Cadastrado por você':row.createdBy?'Cadastro: '+row.createdBy:'Registro do acervo'}</small><div className="stj-result__actions"><button type="button" className="secondary-button" disabled={!savedParagraphs(row).length} onClick={()=>copy(row)}><Copy size={15}/> Copiar citação</button><button type="button" className="secondary-button" disabled={disabled||!savedParagraphs(row).length} onClick={()=>insert(row)}>Inserir na minuta</button></div></div>
 </article>)}
 {result.total>10&&<div className="stj-results__pagination"><button type="button" className="secondary-button" disabled={result.page===1} onClick={()=>setPage(result.page-1)}>Anterior</button><button type="button" className="secondary-button" disabled={result.page*10>=result.total} onClick={()=>setPage(result.page+1)}>Próxima</button></div>}</div>}
 </section>
}
