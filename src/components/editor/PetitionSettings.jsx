
import {useEffect,useRef,useState} from 'react'
import {Plus,Upload,Copy,FileText,Bold,Italic,Underline,Undo2,Redo2,AlignLeft,AlignCenter,AlignJustify} from 'lucide-react'
import {EditorState} from 'prosemirror-state'
import {EditorView} from 'prosemirror-view'
import {baseKeymap,toggleMark} from 'prosemirror-commands'
import {keymap} from 'prosemirror-keymap'
import {history,undo,redo} from 'prosemirror-history'
import {tableEditing} from 'prosemirror-tables'
import {minutaSchema as schema,readMinutaDocument,documentPayload,FONTS,SIZES,setFormattingMark,alignParagraph,plainText} from '../../utils/minutaDocument.mjs'
import {insertionPlugin} from '../../utils/minutaInsert.mjs'
import {importDocx} from '../../utils/minutaDocx.mjs'
import {VARIABLES,insertLibraryText} from '../../utils/minutaLibrary.mjs'
import {RULES,ROLES,presetRules,validateRules,modelMeta,effectiveRules,scopeLabel,classifyParagraph,applyPetitionRules} from '../../utils/petitionRules.mjs'
import {callLibrary} from '../../services/local/minutaLibraryStore'
import 'prosemirror-view/style/prosemirror.css'
import '../../styles/minuta-editor.css'
const kinds={model:'Modelo de petição',snippet:'Trecho jurídico',header:'Cabeçalho',signature:'Assinatura textual'}
const emptyDoc=()=>readMinutaDocument({texto:''})
const labels={a4:'A4',letter:'Carta',left:'Esquerda',center:'Centro',right:'Direita',justify:'Justificado'}
export function RuleControls({rules,setRules,shared,upstream={}}){
 const patch=(k,p)=>setRules({...rules,[k]:{...(rules[k]||{enabled:true,value:structuredClone(RULES[k].default),locked:false}),...p}})
 return <div className="petition-rule-list">{Object.entries(RULES).map(([k,r])=>{
  const own=rules[k],inherited=upstream[k],blocked=!!inherited?.locked,value=blocked?inherited.value:own?.value??inherited?.value??r.default,active=blocked?inherited.enabled:own?.enabled??inherited?.enabled??false
  return <section key={k} className="petition-rule"><div><strong>{r.label}</strong><small>{blocked?'Obrigatória por nível superior':own?'Regra própria':inherited?'Herdada':'Sem regra definida'}</small></div><div className="petition-rule-controls">
  <select aria-label={'Estado '+r.label} value={blocked?'inherit':own?own.enabled?'on':'off':'inherit'} disabled={blocked} onChange={e=>{if(e.target.value==='inherit'){const next={...rules};delete next[k];setRules(next)}else patch(k,{enabled:e.target.value==='on'})}}><option value="inherit">Herdar</option><option value="on">Habilitar</option><option value="off">Desabilitar</option></select>
  {r.options&&<select aria-label={r.label} disabled={blocked||!own||!active} value={value} onChange={e=>patch(k,{value:typeof r.default==='number'?Number(e.target.value):e.target.value})}>{r.options.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}</select>}
  {r.min!==undefined&&<input type="number" aria-label={r.label} min={r.min} max={r.max} step={(k==='before'||k==='after')?0.5:1} disabled={blocked||!own||!active} value={value??0} onChange={e=>{const n=Number(e.target.value);if(r.valid(n))patch(k,{value:n})}}/>}
  {k==='margins'&&<div className="petition-margins">{Object.entries({left:'Esquerda',top:'Superior',right:'Direita',bottom:'Inferior'}).map(([side,l])=><label key={side}>{l}<input aria-label={'Margem '+l} type="number" min={10} max={50} disabled={blocked||!own||!active} value={value[side]} onChange={e=>{const next={...value,[side]:Number(e.target.value)};if(r.valid(next))patch(k,{value:next})}}/></label>)}</div>}
  {shared&&own&&<label><input type="checkbox" disabled={blocked} checked={own.locked} onChange={e=>patch(k,{locked:e.target.checked})}/> Obrigatória</label>}
  </div></section>
 })}</div>
}
function ModelEditor({initial,onChange,rules}){
 const mount=useRef(null),view=useRef(null),callback=useRef(onChange);callback.current=onChange
 const [variable,setVariable]=useState('processo'),[role,setRole]=useState('body'),[err,setErr]=useState('')
 useEffect(()=>{
  const v=new EditorView(mount.current,{state:EditorState.create({doc:initial,plugins:[history(),keymap({'Mod-z':undo,'Mod-y':redo,'Mod-Shift-z':redo}),keymap(baseKeymap),insertionPlugin(setErr),tableEditing()]}),attributes:{role:'textbox','aria-label':'Documento do modelo','aria-multiline':'true'},dispatchTransaction(tr){v.updateState(v.state.apply(tr));if(tr.docChanged)callback.current(v.state.doc)}});view.current=v;return()=>{v.destroy();view.current=null}
 },[initial])
 function run(cmd){const v=view.current;if(!v)return;try{cmd(v.state,v.dispatch,v);v.focus()}catch(e){setErr(e.message)}}
 const tool=(name,Icon,cmd)=><button type="button" className="secondary-button" aria-label={name} title={name} onMouseDown={e=>e.preventDefault()} onClick={()=>run(cmd)}><Icon size={17}/></button>
 return <><div className="petition-model-toolbar">{tool('Negrito',Bold,toggleMark(schema.marks.strong))}{tool('Itálico',Italic,toggleMark(schema.marks.em))}{tool('Sublinhado',Underline,toggleMark(schema.marks.underline))}{tool('Desfazer',Undo2,undo)}{tool('Refazer',Redo2,redo)}{tool('Alinhar à esquerda',AlignLeft,alignParagraph('left'))}{tool('Centralizar',AlignCenter,alignParagraph('center'))}{tool('Justificar',AlignJustify,alignParagraph('justify'))}<select aria-label="Fonte do modelo" defaultValue="Arial" onChange={e=>run(setFormattingMark(schema.marks.font,{family:e.target.value}))}>{FONTS.map(x=><option key={x}>{x}</option>)}</select><select aria-label="Tamanho do modelo" defaultValue="12" onChange={e=>run(setFormattingMark(schema.marks.size,{pt:Number(e.target.value)}))}>{SIZES.map(x=><option key={x}>{x}</option>)}</select><select aria-label="Classificação do parágrafo" value={role} onChange={e=>setRole(e.target.value)}>{Object.entries(ROLES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className="secondary-button" type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>run(classifyParagraph(role))}>Classificar</button><select aria-label="Variável do modelo" value={variable} onChange={e=>setVariable(e.target.value)}>{Object.entries(VARIABLES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><button className="secondary-button" type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>run(insertLibraryText('{{'+variable+'}}'))}>Inserir variável</button><button className="secondary-button" type="button" onClick={()=>{if(confirm('Aplicar as regras ao documento-base? É possível desfazer.'))run(applyPetitionRules(rules))}}>Aplicar regras</button></div><div className="petition-model-paper" ref={mount}/>{err&&<p role="alert">{err}</p>}</>
}
export function PetitionSettings({user}){
 const [catalog,setCatalog]=useState(null),[form,setForm]=useState(null),[initial,setInitial]=useState(null),[doc,setDoc]=useState(null),[section,setSection]=useState('document'),[scope,setScope]=useState('all'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[warnings,setWarnings]=useState([])
 const lock=useRef(false),file=useRef(null),dirty=useRef(false)
 async function task(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');try{await fn()}catch(e){setError(e.message||'Não foi possível executar a operação.')}finally{lock.current=false;setBusy(false)}}
 async function refresh(){setCatalog(await callLibrary(user,'list'))}
 useEffect(()=>{task(refresh)},[user.uid,user.profileMode])
 useEffect(()=>{function warn(e){if(dirty.current){e.preventDefault();e.returnValue=''}}window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[])
 const ctx=catalog?.context,entries=catalog?.entries||[],canWrite=ctx?.canWrite&&!busy
 function start(entry,duplicate=false){
  if(dirty.current&&!confirm('Descartar alterações do modelo?'))return
  const meta=entry?.kind==='model'?modelMeta(entry.payload):{general:false,rules:{},guidance:''}
  const d=entry?.kind==='model'?readMinutaDocument({documento:entry.payload.documento}):emptyDoc()
  setInitial(d);setDoc(d);setWarnings([]);setSection('document');setForm({...(!duplicate&&entry?{id:entry.id,revision:entry.revision}:{}),title:entry?(duplicate?'Cópia de '+entry.title:entry.title):'',kind:entry?.kind||'model',scope:duplicate?'personal':entry?.scope||'personal',general:duplicate?false:meta.general,rules:meta.rules,guidance:meta.guidance,text:entry?.payload.text||'',ack:false,contextKey:ctx.key});dirty.current=false
 }
 function patch(next){dirty.current=true;setForm(old=>({...old,...next}))}
 function cancel(){if(dirty.current&&!confirm('Descartar alterações do modelo?'))return;dirty.current=false;setForm(null)}
 async function importFile(e){const selected=e.target.files?.[0];e.target.value='';if(!selected)return;await task(async()=>{if(!/\.docx$/i.test(selected.name)||selected.size>12*1024*1024)throw Error('Selecione DOCX de até 12 MB.');const result=await importDocx(await selected.arrayBuffer());if(!confirm('Substituir o documento-base por '+selected.name+'? Nenhuma minuta será alterada.'))return;setInitial(result.doc);setDoc(result.doc);setWarnings(result.warnings);dirty.current=true;setSection('document')})}
 const hierarchy={institution:0,cabinet:1,personal:2}
 let inherited={},effective={},ruleError=''
 if(form?.kind==='model')try{
  const parents=entries.filter(e=>e.id!==form.id&&hierarchy[e.scope]<=hierarchy[form.scope]&&(!form.general||e.scope!==form.scope))
  inherited=effectiveRules(parents).rules
  const virtual={kind:'model',scope:form.scope,title:form.title,payload:{petition:{general:false,rules:form.rules,guidance:form.guidance}}}
  effective=effectiveRules(parents,virtual).rules
 }catch(e){ruleError=e.message}
 async function save(){await task(async()=>{
  if(!form.title.trim())throw Error('Informe o nome do modelo.')
  if(form.scope!=='personal'&&(!ctx.canShare||!form.ack))throw Error('Revise o conteúdo e confirme o compartilhamento.')
  const latest=await callLibrary(user,'list')
  if(latest.context.key!==form.contextKey)throw Error('Sua lotação mudou. Reabra o formulário.')
  let payload
  if(form.kind==='model'){
   if(form.general&&latest.entries.some(e=>e.id!==form.id&&e.kind==='model'&&e.scope===form.scope&&e.payload?.petition?.general))throw Error('Já existe um modelo geral neste nível.')
   validateRules(form.rules)
   if(ruleError)throw Error(ruleError)
   if(!plainText(doc).trim()&&!form.general)throw Error('O documento-base está vazio.')
   payload={documento:documentPayload(doc),petition:{general:form.general,rules:form.rules,guidance:form.guidance}}
  }else{if(!form.text.trim())throw Error('Informe o conteúdo.');if(form.kind==='header'&&(form.text.length>80||/[\r\n]/.test(form.text)))throw Error('Cabeçalho: até 80 caracteres em uma linha.');payload={text:form.text.trim()}}
  await callLibrary(user,'save',{contextKey:form.contextKey,id:form.id,revision:form.revision,title:form.title.trim(),kind:form.kind,scope:form.scope,payload});dirty.current=false;setForm(null);await refresh();setMessage('Modelo salvo na biblioteca.')
 })}
 const editable=e=>ctx?.canWrite&&e.owner_uid===ctx.uid&&(e.scope==='personal'||ctx.canShare)
 return <section className="panel-card petition-settings"><header className="petition-settings-header"><div><h3>Peticionamento</h3><p>Modelos, regras de formatação e textos reutilizáveis.</p></div>{!form&&<button type="button" className="primary-button" disabled={!canWrite} onClick={()=>start(null)}><Plus size={18}/> Novo modelo</button>}</header>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{busy&&<p role="status">Carregando biblioteca…</p>}
 {!form?<><p>Os padrões gerais são herdados da procuradoria, do gabinete e do usuário. Regras obrigatórias são respeitadas pelo aplicador de formatação.</p><div className="petition-filter"><label>Escopo <select aria-label="Filtrar escopo" value={scope} onChange={e=>setScope(e.target.value)}><option value="all">Todos</option>{Object.entries(scopeLabel).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button type="button" className="secondary-button" disabled={busy} onClick={()=>task(refresh)}>Atualizar</button></div>
 {entries.filter(e=>scope==='all'||e.scope===scope).map(e=><article className="petition-entry" key={e.id}><FileText size={21}/><div><strong>{e.title}</strong><small>{scopeLabel[e.scope]} · {kinds[e.kind]}{e.payload?.petition?.general?' · Geral':''}</small></div><button type="button" className="secondary-button" disabled={!canWrite} onClick={()=>start(e,true)}><Copy size={16}/> Duplicar</button>{editable(e)&&<><button type="button" className="secondary-button" disabled={busy} onClick={()=>start(e)}>Editar</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>{if(confirm('Excluir este item? Minutas existentes serão preservadas.'))task(async()=>{await callLibrary(user,'delete',{id:e.id,revision:e.revision,contextKey:ctx.key});await refresh()})}}>Excluir</button></>}</article>)}{!entries.length&&!busy&&<p>Nenhum modelo cadastrado.</p>}</>:<>
 <div className="petition-form-grid"><label>Nome<input aria-label="Nome do modelo" maxLength={120} value={form.title} onChange={e=>patch({title:e.target.value})}/></label><label>Tipo<select aria-label="Tipo do modelo" disabled={!!form.id} value={form.kind} onChange={e=>patch({kind:e.target.value})}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Escopo<select aria-label="Escopo do modelo" value={form.scope} disabled={!!form.id} onChange={e=>patch({scope:e.target.value,ack:false})}><option value="personal">Pessoal</option>{ctx.canCabinet&&<option value="cabinet">Gabinete</option>}{ctx.canShare&&<option value="institution">Procuradoria</option>}</select></label></div>
 {form.kind==='model'?<><label className="petition-check"><input type="checkbox" checked={form.general} onChange={e=>patch({general:e.target.checked})}/> Modelo geral deste nível (pode conter somente regras)</label><nav className="settings-tabs" aria-label="Configuração do modelo">{[['document','Documento-base'],['rules','Regras de formatação'],['guidance','Manual de redação']].map(([k,v])=><button type="button" className={section===k?'primary-button':'secondary-button'} key={k} onClick={()=>setSection(k)}>{v}</button>)}</nav>
 <div hidden={section!=='document'}><div className="petition-filter"><button type="button" className="secondary-button" disabled={busy} onClick={()=>file.current.click()}><Upload size={17}/> Importar DOCX</button><input ref={file} hidden type="file" accept=".docx" aria-label="Importar documento-base" onChange={importFile}/></div>{warnings.map(w=><p key={w}>{w}</p>)}<ModelEditor initial={initial} onChange={d=>{setDoc(d);dirty.current=true}} rules={effective}/></div>
 {section==='rules'&&<><div className="petition-filter"><button type="button" className="secondary-button" onClick={()=>patch({rules:presetRules()})}>Carregar padrão PGM AMUR</button><button type="button" className="secondary-button" onClick={()=>patch({rules:{}})}>Restaurar regras herdadas</button></div><RuleControls rules={form.rules} setRules={rules=>patch({rules})} shared={form.scope!=='personal'} upstream={inherited}/></>}
 {section==='guidance'&&<><p>Orientações jurídicas para revisão humana; não geram jurisprudência nem alteram a redação automaticamente.</p><textarea aria-label="Manual de redação" rows={8} maxLength={12000} value={form.guidance} onChange={e=>patch({guidance:e.target.value})}/><button type="button" className="secondary-button" onClick={()=>patch({guidance:'Transcrever literalmente o dispositivo legal citado e os trechos relevantes dos autos. Identificar o dispositivo; nos autos, indicar ID e página quando disponíveis. Sinalizar supressões com […]. Revisar endereçamento, apresentação do Município e assinatura.'})}>Carregar orientações PGM AMUR</button></>}
 </>:<label>Conteúdo<textarea aria-label="Conteúdo do modelo" maxLength={form.kind==='header'?80:20000} rows={6} value={form.text} onChange={e=>patch({text:e.target.value})}/></label>}
 {ruleError&&<p role="alert">{ruleError}</p>}{form.scope!=='personal'&&<label className="petition-check"><input type="checkbox" checked={form.ack} onChange={e=>patch({ack:e.target.checked})}/> Revisei o documento e autorizo o compartilhamento sem dados sigilosos.</label>}
 <div className="petition-filter"><button type="button" className="primary-button" disabled={!canWrite||!form.title.trim()||!!ruleError} onClick={save}>Salvar modelo</button><button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Cancelar</button></div></>}
 </section>
}
