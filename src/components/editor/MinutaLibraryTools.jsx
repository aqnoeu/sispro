
import {JurisprudenciaPesquisa} from '../ui/JurisprudenciaPesquisa'
import {canAccess} from '../../utils/mechanicAccess.js'
import {useEffect,useState,useRef} from 'react'
import {BookOpen,Plus,RefreshCw,Braces} from 'lucide-react'
import {callLibrary} from '../../services/local/minutaLibraryStore'
import {VARIABLES,libraryValues,entryPayload,resolveEntry,replaceModel,insertLibraryText,applyLibraryHeader} from '../../utils/minutaLibrary.mjs'
import {effectiveRules,formatPetition,applyPetitionRules,classifyParagraph,ROLES} from '../../utils/petitionRules.mjs'
import {plainText} from '../../utils/minutaDocument.mjs'
const kinds={model:'Modelo de petição',snippet:'Trecho jurídico',header:'Cabeçalho',signature:'Assinatura textual'}
const scopes={personal:'Pessoal',cabinet:'Gabinete',institution:'Instituição'}
export function MinutaLibraryTools({user,loaded,getDoc,run,disabled,readOnly}){
 const [jurisOpen,setJurisOpen]=useState(false)
 const [catalog,setCatalog]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[panel,setPanel]=useState(false),[query,setQuery]=useState(''),[form,setForm]=useState(null),[pending,setPending]=useState(null),[values,setValues]=useState({}),[variable,setVariable]=useState('processo'),[role,setRole]=useState('body'),[manual,setManual]=useState(null)
 const lock=useRef(false)
 async function task(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e.message||'Não foi possível acessar a biblioteca.')}finally{lock.current=false;setBusy(false)}}
 async function refresh(){const result=await callLibrary(user,'list');setCatalog(result)}
 useEffect(()=>{setCatalog(null);setForm(null);setPending(null);task(refresh)},[user.uid,user.profileMode])
 const context=catalog?.context,canWrite=(!disabled||readOnly)&&context?.canWrite,canShare=canWrite&&context?.canShare
 function start(entry){setPending(null);setForm(entry?{...entry,text:entry.payload.text||'',ack:false}:{kind:'model',scope:'personal',title:'',text:'',ack:false})}
 function patch(p){setForm(old=>({...old,...p}))}
 async function save(){await task(async()=>{
  if(!canWrite||!form.title.trim())throw Error('Informe um título.')
  if(form.scope!=='personal'&&(!canShare||!form.ack))throw Error('Confirme a revisão do conteúdo antes de compartilhar.')
  const payload={...form.payload,...entryPayload(form.kind,getDoc(),form.text)}
  if(form.kind==='model'&&!plainText(getDoc()).trim())throw Error('O modelo está vazio.')
  await callLibrary(user,'save',{contextKey:context.key,id:form.id,revision:form.revision,title:form.title.trim(),scope:form.scope,kind:form.kind,payload})
  setForm(null);await refresh()
 })}
 function prepare(entry){setForm(null);setValues(libraryValues(loaded,context));setPending({entry,original:getDoc(),contextKey:context.key})}
 let resolved=null,resolveError=''
 if(pending)try{resolved=resolveEntry(pending.entry,values)}catch(e){resolveError=e.message}
 function apply(){task(async()=>{
  const latest=await callLibrary(user,'list'),entry=latest.entries.find(e=>e.id===pending.entry.id&&e.revision===pending.entry.revision)
  if(latest.context.key!==pending.contextKey)throw Error('Sua lotação mudou. Atualize a biblioteca.');
  if(!entry)throw Error('O modelo foi alterado ou o acesso revogado. Atualize a biblioteca.')
  if(!getDoc().eq(pending.original))throw Error('A minuta mudou. Selecione novamente o item.')
  const result=resolveEntry(entry,values)
  if(result.missing.length)throw Error('Preencha as variáveis pendentes.')
  const cmd=entry.kind==='model'?replaceModel(formatPetition(result.doc,effectiveRules(latest.entries,entry).rules)):entry.kind==='header'?applyLibraryHeader(result.text):insertLibraryText(result.text)
  if(!run(cmd))throw Error('Posicione o cursor sem selecionar texto. Trechos com várias linhas exigem um parágrafo fora de listas e tabelas.')
  setPending(null)
 })}
 async function reviewRules(){await task(async()=>{const fresh=await callLibrary(user,'list');setCatalog(fresh);const effective=effectiveRules(fresh.entries);setManual({...effective,key:fresh.context.key,original:getDoc(),revisions:JSON.stringify(fresh.entries.filter(e=>e.payload?.petition?.general).map(e=>[e.id,e.revision]).sort())})})}
 async function applyManual(){await task(async()=>{const latest=await callLibrary(user,'list');if(latest.context.key!==manual.key||!getDoc().eq(manual.original)||JSON.stringify(latest.entries.filter(e=>e.payload?.petition?.general).map(e=>[e.id,e.revision]).sort())!==manual.revisions)throw Error('Documento ou regras alterados. Revise novamente.');if(!run(applyPetitionRules(effectiveRules(latest.entries).rules)))throw Error('Não foi possível aplicar as regras.');setManual(null)})}
 const entries=(catalog?.entries||[]).filter(e=>String(e.title).toLowerCase().includes(query.toLowerCase()))
 return <div className="minuta-toolbar minuta-insert-toolbar" role="toolbar" aria-label="Biblioteca jurídica">
 <div className="minuta-tool-group"><button type="button" className="minuta-insert-command" onClick={()=>{setPanel(!panel);if(!panel)task(refresh)}} aria-expanded={panel}><BookOpen size={17}/> Biblioteca</button><button type="button" className="minuta-insert-command" disabled={!canWrite||busy} onClick={()=>{setPanel(true);start(null)}}><Plus size={17}/> Novo item</button><select aria-label="Variável jurídica" value={variable} onChange={e=>setVariable(e.target.value)}>{Object.entries(VARIABLES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className="minuta-insert-command" type="button" disabled={disabled||readOnly} onMouseDown={e=>e.preventDefault()} onClick={()=>run(insertLibraryText('{{'+variable+'}}'))}><Braces size={17}/> Inserir variável</button></div>
 <div className="minuta-tool-group"><select aria-label="Classificar parágrafo" value={role} onChange={e=>setRole(e.target.value)}>{Object.entries(ROLES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button type="button" className="minuta-insert-command" disabled={disabled||readOnly} onMouseDown={e=>e.preventDefault()} onClick={()=>run(classifyParagraph(role))}>Classificar</button><button type="button" className="minuta-insert-command" disabled={disabled||readOnly||busy} onClick={reviewRules}>Aplicar padrão geral</button></div>
 {canAccess(user,"jurisprudencia",1)&&<div><button type="button" className="minuta-insert-command" aria-expanded={jurisOpen} onClick={()=>setJurisOpen(v=>!v)}>Pesquisar jurisprudência</button>{jurisOpen&&<JurisprudenciaPesquisa key={user?.uid+":"+user?.sectorId} user={user} disabled={disabled||readOnly} onInsert={text=>!disabled&&!readOnly&&run(insertLibraryText(text))}/>}</div>}
 {manual&&<section className="minuta-layout-panel minuta-insert-panel" role="dialog" aria-label="Confirmar formatação"><strong>Aplicar regras gerais à minuta?</strong><p>O texto jurídico não será reescrito. Títulos classificados podem passar para caixa alta e linhas vazias podem ser adicionadas. É possível desfazer.</p><p>{Object.values(manual.rules).filter(r=>r.enabled).length} regras habilitadas.</p>{manual.guidance.map((g,i)=><p key={i}>{g.text}</p>)}<button className="primary-button minuta-insert-apply" type="button" disabled={busy||disabled||readOnly} onClick={applyManual}>Confirmar formatação</button><button type="button" onClick={()=>setManual(null)}>Cancelar formatação</button></section>}
 {error&&<span role="alert">{error}</span>}
 {panel&&<section className="minuta-layout-panel minuta-insert-panel minuta-library-panel" role="group" aria-label="Catálogo de modelos"><header><strong>Biblioteca jurídica</strong><button type="button" aria-label="Atualizar biblioteca" disabled={busy} onClick={()=>task(refresh)}><RefreshCw size={16}/></button><button type="button" aria-label="Fechar biblioteca" onClick={()=>{setPanel(false);setForm(null);setPending(null)}}>×</button></header>
 {context&&<small>{context.institution} · {context.role}</small>}
 <label>Pesquisar<input aria-label="Pesquisar modelos" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 {busy&&<small role="status">Consultando biblioteca…</small>}
 {!form&&!pending&&<div className="minuta-library-items">{entries.map(e=><article key={e.id}><div><strong>{e.title}</strong><small>{kinds[e.kind]} · {scopes[e.scope]}</small></div><button type="button" disabled={disabled||readOnly||busy} onClick={()=>prepare(e)}>Usar</button>{canWrite&&e.owner_uid===context.uid&&(e.scope==='personal'||canShare)&&<><button type="button" disabled={busy} onClick={()=>start(e)}>Editar</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('Excluir este item da biblioteca? Nenhuma minuta será alterada.'))task(async()=>{await callLibrary(user,'delete',{id:e.id,revision:e.revision,contextKey:context.key});await refresh()})}}>Excluir</button></>}</article>)}{!entries.length&&!busy&&<small>Nenhum item disponível.</small>}</div>}
 {form&&<div className="minuta-library-form"><label>Título<input aria-label="Título do item" maxLength={120} value={form.title} onChange={e=>patch({title:e.target.value})}/></label><label>Tipo<select aria-label="Tipo do item" disabled={!!form.id} value={form.kind} onChange={e=>patch({kind:e.target.value})}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Compartilhamento<select aria-label="Compartilhamento do item" disabled={!!form.id} value={form.scope} onChange={e=>patch({scope:e.target.value,ack:false})}><option value="personal">Pessoal</option>{canShare&&<option value="institution">Instituição (todos os gabinetes)</option>}{context?.canCabinet&&<option value="cabinet">Gabinete</option>}</select></label>
 {form.kind==='model'?<p>O conteúdo, margens e configurações da minuta atual serão copiados para o modelo. Revise e retire dados específicos antes de salvar. Editar um modelo substitui sua cópia pelo documento atual.</p>:<label>Conteúdo<textarea aria-label="Conteúdo do item" rows={5} maxLength={form.kind==='header'?80:20000} value={form.text} onChange={e=>patch({text:e.target.value})}/></label>}
 <small>Variáveis: {Object.keys(VARIABLES).map(k=>'{{'+k+'}}').join(' · ')}. Assinatura textual não é assinatura digital.</small>
 {form.scope!=='personal'&&<label className="minuta-library-check"><input type="checkbox" checked={form.ack} onChange={e=>patch({ack:e.target.checked})}/> Revisei o conteúdo e autorizo o compartilhamento sem dados processuais sigilosos.</label>}
 <button type="button" className="primary-button minuta-insert-apply" disabled={!canWrite||busy||!form.title.trim()} onClick={save}>Salvar item</button><button type="button" onClick={()=>setForm(null)}>Cancelar</button></div>}
 {pending&&<div className="minuta-library-form"><strong>{pending.entry.title}</strong><small>{pending.entry.kind==='model'?'Confirme a substituição integral da minuta (desfazível; só grava ao salvar).':pending.entry.kind==='header'?'Confirme a substituição do cabeçalho.':'O trecho será inserido sem substituir texto selecionado.'}</small>
 {Object.entries(VARIABLES).map(([k,v])=><label key={k}>{v}<input aria-label={'Valor '+v} value={values[k]||''} onChange={e=>setValues(old=>({...old,[k]:e.target.value}))}/></label>)}
 {resolved?.missing.length>0&&<p role="alert">Variáveis sem dados: {resolved.missing.join(', ')}.</p>}{resolveError&&<p role="alert">{resolveError}</p>}
 <pre className="minuta-library-preview">{resolved?.doc?plainText(resolved.doc):resolved?.text}</pre><button className="primary-button minuta-insert-apply" type="button" disabled={disabled||readOnly||busy||!resolved||!!resolved.missing.length} onClick={apply}>{pending.entry.kind==='model'?'Confirmar substituição':'Confirmar aplicação'}</button><button type="button" onClick={()=>setPending(null)}>Cancelar aplicação</button></div>}
 </section>}
 </div>
}
