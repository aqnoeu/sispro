
import {useEffect,useRef,useState} from 'react'
import {Plus,Upload,Copy,FileText,Bold,Italic,Underline,Undo2,Redo2,AlignLeft,AlignCenter,AlignJustify,ArrowLeft,ChevronRight,Settings2,Files,BookOpen,Signature,FilePlus2} from 'lucide-react'
import {DOMSerializer} from 'prosemirror-model'
import {pageDimensions} from '../../utils/minutaPages.mjs'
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
import {RULES,ROLES,presetRules,validateRules,modelMeta,effectiveRules,scopeLabel,classifyParagraph,applyPetitionRules,formatPetition} from '../../utils/petitionRules.mjs'
import {DocumentIdentityControls} from './DocumentIdentityControls'
import {effectiveIdentity,validateIdentity} from '../../utils/documentIdentity.mjs'
import {PetitionOpeningControls} from './PetitionOpeningControls'
import {effectiveOpening,validateOpening} from '../../utils/petitionOpening.mjs'
import {callLibrary} from '../../services/local/minutaLibraryStore'
import 'prosemirror-view/style/prosemirror.css'
import '../../styles/minuta-editor.css'
const kinds={model:'Modelo de petição',snippet:'Trecho jurídico',header:'Cabeçalho',signature:'Assinatura textual'}
const emptyDoc=()=>readMinutaDocument({texto:''})
const labels={a4:'A4',letter:'Carta',left:'Esquerda',center:'Centro',right:'Direita',justify:'Justificado'}
export function RuleControls({rules,setRules,shared,upstream={},keys=Object.keys(RULES)}){
 const patch=(k,p)=>setRules({...rules,[k]:{...(rules[k]||{enabled:true,value:structuredClone(upstream[k]?.value??RULES[k].default),locked:false}),...p}})
 return <div className="petition-rule-list">{keys.map(k=>{const r=RULES[k]
  const own=rules[k],inherited=upstream[k],blocked=!!inherited?.locked,value=blocked?inherited.value:own?.value??inherited?.value??r.default,active=blocked?inherited.enabled:own?.enabled??inherited?.enabled??false
  return <section key={k} className="petition-rule"><div><strong>{r.label}</strong><small>{blocked?'Obrigatória por nível superior':own?'Regra própria':inherited?'Herdada':'Sem regra definida'}</small></div><div className="petition-rule-controls">
  <select aria-label={'Estado '+r.label} value={blocked?'inherit':own?own.enabled?'on':'off':'inherit'} disabled={blocked} onChange={e=>{if(e.target.value==='inherit'){const next={...rules};delete next[k];setRules(next)}else patch(k,{enabled:e.target.value==='on'})}}><option value="inherit">Herdar</option><option value="on">Habilitar</option><option value="off">Desabilitar</option></select>
  {typeof r.default==='boolean'&&own?.enabled&&<label><input type="checkbox" aria-label={r.label} disabled={blocked} checked={value} onChange={e=>patch(k,{value:e.target.checked})}/> Aplicar</label>}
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

const sections=[
 {id:'general',title:'Padrão geral de petições',description:'Defina a aparência, a estrutura inicial e as orientações comuns às suas peças.',Icon:Settings2},
 {id:'models',title:'Modelos de petições',description:'Crie documentos do zero ou aproveite um arquivo Word.',Icon:Files},
 {id:'snippets',title:'Biblioteca jurídica',description:'Organize fundamentos e trechos reutilizáveis.',Icon:BookOpen},
 {id:'identity',title:'Identidade documental',description:'Configure imagens institucionais, numeração e assinaturas textuais.',Icon:Signature}
]
const ruleGroups=[
 {title:'Texto',keys:['font','size','align','first','line','bodyGap'],open:true},
 {title:'Estrutura da petição',keys:['addressBold','caseBold','caseGap','titleBox','topicGap','signatureCenter'],open:true},
 {title:'Papel e margens',keys:['paper','margins','numbering'],open:false},
 {title:'Espaçamento e citações',keys:['before','after','quoteIndent','quoteGap'],open:false}
]
function RulePreview({rules}){
 const ref=useRef(null),viewport=useRef(null),[error,setError]=useState(''),[scale,setScale]=useState(.32)
 const [size,setSize]=useState({width:210,height:297})
 useEffect(()=>{
  try{
   const p=(role,text)=>schema.nodes.paragraph.create({legalRole:role},schema.text(text))
   const sample=schema.nodes.doc.create(null,[p('address','AO JUÍZO DA VARA CÍVEL'),p('case','Processo nº 0000000-00.2026.8.00.0000'),p('body','O MUNICÍPIO, por seu Procurador, vem apresentar a presente:'),p('title','Manifestação'),p('topic','I – DOS FATOS'),p('body','Exemplo fictício de texto jurídico para visualizar o padrão escolhido. Este documento não contém dados processuais reais.'),p('quote','Exemplo de citação literal.'),p('signature','PROCURADOR MUNICIPAL')])
   const doc=formatPetition(sample,rules),dim=pageDimensions(doc.attrs.page.orientation,doc.attrs.page.paper)
   const host=ref.current;host.replaceChildren(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));const m=doc.attrs.margins
   Object.assign(host.style,{padding:[m.top,m.right,m.bottom,m.left].map(v=>v+'mm').join(' '),width:dim.width+'mm',minHeight:dim.height+'mm'})
   host.dataset.numbering=String(doc.attrs.page.numbering);setSize(dim);setError('')
  }catch(e){setError(e.message)}
 },[rules])
 useEffect(()=>{const host=viewport.current;if(!host)return;const resize=()=>setScale(Math.max(.1,host.clientWidth/(size.width*96/25.4)));resize();const observer=new ResizeObserver(resize);observer.observe(host);return()=>observer.disconnect()},[size.width])
 return <aside className="petition-preview-panel"><strong>Prévia do padrão</strong><small>Exemplo fictício · alterações em tempo real</small><div className="petition-preview-viewport" ref={viewport} style={{aspectRatio:size.width+'/'+size.height}}><div className="petition-preview-sheet ProseMirror" style={{zoom:scale}} ref={ref}/></div>{error&&<p role="alert">{error}</p>}<small>Prévia de formatação, não de paginação final.</small></aside>
}
export function PetitionSettings({user}){

 const [catalog,setCatalog]=useState(null),[form,setForm]=useState(null),[initial,setInitial]=useState(null),[doc,setDoc]=useState(null),[section,setSection]=useState('document'),[scope,setScope]=useState('all'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[warnings,setWarnings]=useState([])
 const lock=useRef(false),file=useRef(null),dirty=useRef(false)
 const [area,setArea]=useState('home'),[chooser,setChooser]=useState(false),[importOnOpen,setImportOnOpen]=useState(false),[advanced,setAdvanced]=useState(false)
 async function task(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');setMessage('');try{await fn()}catch(e){setError(e.message||'Não foi possível executar a operação.')}finally{lock.current=false;setBusy(false)}}
 async function refresh(){setCatalog(await callLibrary(user,'list'))}
 useEffect(()=>{task(refresh)},[user.uid,user.profileMode])
 useEffect(()=>{function warn(e){if(dirty.current){e.preventDefault();e.returnValue=''}}window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[])
 const [identityBusy,setIdentityBusy]=useState(false)
 const ctx=catalog?.context,entries=catalog?.entries||[],canWrite=ctx?.canWrite&&!busy&&!identityBusy
 function start(entry,duplicate=false,kind='model',general=false){
  if(dirty.current&&!confirm('Descartar alterações do modelo?'))return
  const meta=entry?.kind==='model'?modelMeta(entry.payload):{general:false,rules:{},guidance:''}
  const d=entry?.kind==='model'?readMinutaDocument({documento:entry.payload.documento}):emptyDoc()
  setInitial(d);setDoc(d);setWarnings([]);setSection(general||meta.general&&!duplicate?'rules':'document');setAdvanced(false);setChooser(false);setForm({...(!duplicate&&entry?{id:entry.id,revision:entry.revision}:{}),title:entry?(duplicate?'Cópia de '+entry.title:entry.title):general?'Padrão geral de petições':'',kind:entry?.kind||kind,scope:duplicate?'personal':entry?.scope||'personal',general:duplicate?false:general||meta.general,rules:meta.rules,guidance:meta.guidance,opening:!duplicate&&entry?.payload?.petition?.general?entry.payload.petition.opening||{}:{},identity:!duplicate&&entry?.payload?.petition?.general?entry.payload.petition.identity||{}:{},text:entry?.payload.text||'',ack:false,contextKey:ctx.key});dirty.current=false
 }
 useEffect(()=>{if(importOnOpen&&form&&file.current){setImportOnOpen(false);file.current.click()}},[importOnOpen,form])
 function go(next){if(dirty.current&&!confirm('Descartar alterações do modelo?'))return;dirty.current=false;setForm(null);setChooser(false);setArea(next);setScope('all')}
 function patch(next){dirty.current=true;setForm(old=>({...old,...next}))}
 function cancel(){if(dirty.current&&!confirm('Descartar alterações do modelo?'))return;dirty.current=false;setForm(null)}
 async function importFile(e){const selected=e.target.files?.[0];e.target.value='';if(!selected)return;await task(async()=>{if(!/\.docx$/i.test(selected.name)||selected.size>12*1024*1024)throw Error('Selecione DOCX de até 12 MB.');const result=await importDocx(await selected.arrayBuffer());if(!confirm('Substituir o documento-base por '+selected.name+'? Nenhuma minuta será alterada.'))return;setInitial(result.doc);setDoc(result.doc);setWarnings(result.warnings);dirty.current=true;setSection('document')})}
 const hierarchy={institution:0,cabinet:1,personal:2}
 let inherited={},effective={},inheritedOpening={},inheritedIdentity={},ruleError=''
 if(form?.kind==='model')try{
  const parents=entries.filter(e=>e.id!==form.id&&hierarchy[e.scope]<=hierarchy[form.scope]&&(!form.general||e.scope!==form.scope))
  inherited=effectiveRules(parents).rules
  inheritedOpening=effectiveOpening(parents)
  inheritedIdentity=effectiveIdentity(parents)
  const virtual={kind:'model',scope:form.scope,title:form.title,payload:{petition:{general:false,rules:form.rules,guidance:form.guidance}}}
  effective=effectiveRules(parents,virtual).rules
 }catch(e){ruleError=e.message}
 async function save(){if(identityBusy)return;await task(async()=>{
  if(!form.title.trim())throw Error('Informe o nome do modelo.')
  if(form.scope!=='personal'&&(!ctx.canShare||!form.ack))throw Error('Revise o conteúdo e confirme o compartilhamento.')
  const latest=await callLibrary(user,'list')
  if(latest.context.key!==form.contextKey)throw Error('Sua lotação mudou. Reabra o formulário.')
  let payload
  if(form.kind==='model'){
   if(form.general&&latest.entries.some(e=>e.id!==form.id&&e.kind==='model'&&e.scope===form.scope&&e.payload?.petition?.general))throw Error('Já existe um modelo geral neste nível.')
   validateRules(form.rules)
   if(form.general){validateOpening(form.opening);validateIdentity(form.identity)}
   if(ruleError)throw Error(ruleError)
   if(!plainText(doc).trim()&&!form.general)throw Error('O documento-base está vazio.')
   payload={documento:documentPayload(doc),petition:{general:form.general,rules:form.rules,guidance:form.guidance,...(form.general?{opening:form.opening,identity:form.identity}:{})}}
  }else{if(!form.text.trim())throw Error('Informe o conteúdo.');if(form.kind==='header'&&(form.text.length>80||/[\r\n]/.test(form.text)))throw Error('Cabeçalho: até 80 caracteres em uma linha.');payload={text:form.text.trim()}}
  await callLibrary(user,'save',{contextKey:form.contextKey,id:form.id,revision:form.revision,title:form.title.trim(),kind:form.kind,scope:form.scope,payload});dirty.current=false;setForm(null);await refresh();setMessage('Modelo salvo na biblioteca.')
 })}
 const listed=entries.filter(e=>area==='general'?e.kind==='model'&&e.payload?.petition?.general:area==='models'?e.kind==='model'&&!e.payload?.petition?.general:area==='snippets'?e.kind==='snippet':area==='identity'?['header','signature'].includes(e.kind):false)
 function openIdentity(level){
  const existing=entries.find(e=>e.kind==='model'&&e.scope===level&&e.payload?.petition?.general)
  if(existing&&!editable(existing))return
  start(existing||null,false,'model',true);setSection('identity');if(!existing)setForm(old=>({...old,scope:level}))
 }
 const editable=e=>ctx?.canWrite&&e.owner_uid===ctx.uid&&(e.scope==='personal'||ctx.canShare)
 return <section className="panel-card petition-settings petition-settings-v2"><header className="petition-settings-header"><div>{area!=='home'&&<button className="petition-back" type="button" onClick={()=>go('home')}><ArrowLeft size={16}/> Estilo das peças</button>}<h3>{area==='home'?'Estilo das peças':sections.find(s=>s.id===area)?.title}</h3><p>{area==='home'?'Personalize seus documentos jurídicos.':sections.find(s=>s.id===area)?.description}</p></div>{!form&&area!=='home'&&<button type="button" className="primary-button" disabled={!canWrite} onClick={()=>area==='models'?setChooser(true):start(null,false,area==='snippets'?'snippet':area==='identity'?'header':'model',area==='general')}><Plus size={18}/> {area==='general'?'Novo padrão':area==='models'?'Novo modelo':'Novo item'}</button>}</header>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{busy&&<p role="status">Carregando biblioteca…</p>}
 {area==='home'?<div className="petition-section-grid">{sections.map(({id,title,description,Icon})=><button key={id} className="petition-section-card" type="button" onClick={()=>go(id)}><span className="petition-section-icon"><Icon size={24}/></span><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={18}/></button>)}</div>:!form?<>
 {area==='identity'&&<section className="identity-scope-panel"><h4>Imagens institucionais</h4><p>As imagens fazem parte do padrão geral de cada nível. Escolha onde configurar a identidade.</p><div className="petition-filter">{Object.entries(scopeLabel).map(([level,label])=>{const existing=entries.find(e=>e.kind==='model'&&e.scope===level&&e.payload?.petition?.general),allowed=level==='personal'||level==='cabinet'&&ctx?.canCabinet||level==='institution'&&ctx?.canShare;return <button type="button" key={level} className="secondary-button" disabled={!canWrite||!allowed||!!existing&&!editable(existing)} onClick={()=>openIdentity(level)}>Configurar imagens — {label}</button>})}</div><h4>Itens textuais</h4></section>}
 {area==='general'&&<p>O padrão da procuradoria é herdado pelo gabinete e pelo usuário. Crie um padrão próprio apenas quando precisar de regras diferentes.</p>}
 <nav className="petition-scope-tabs" aria-label="Escopo dos modelos">{[['all','Todos'],...Object.entries(scopeLabel)].map(([k,v])=><button key={k} type="button" aria-pressed={scope===k} onClick={()=>setScope(k)}>{v}</button>)}</nav>
 {chooser&&<section className="petition-choice" role="dialog" aria-label="Novo modelo"><button type="button" className="petition-section-card" onClick={()=>start(null)}><FilePlus2 size={25}/><span><strong>Criar documento</strong><small>Começar do zero, usando o padrão geral.</small></span></button><button type="button" className="petition-section-card" onClick={()=>{start(null);setImportOnOpen(true)}}><Upload size={25}/><span><strong>Importar documento</strong><small>Usar um arquivo Word existente.</small></span></button><button type="button" className="secondary-button" onClick={()=>setChooser(false)}>Cancelar</button></section>}
 {listed.filter(e=>scope==='all'||e.scope===scope).map(e=><article className="petition-entry" key={e.id}><span className="petition-section-icon"><FileText size={21}/></span><div><strong>{e.title}</strong><small>{scopeLabel[e.scope]} · {kinds[e.kind]}</small></div><button type="button" className="secondary-button" disabled={!canWrite} onClick={()=>{if(area==='general'){go('models');start(e,true)}else start(e,true)}}><Copy size={16}/> Duplicar</button>{editable(e)&&<><button type="button" className="secondary-button" disabled={busy} onClick={()=>start(e)}>Editar</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>{if(confirm('Excluir este item? Minutas existentes serão preservadas.'))task(async()=>{await callLibrary(user,'delete',{id:e.id,revision:e.revision,contextKey:ctx.key});await refresh()})}}>Excluir</button></>}</article>)}{!listed.filter(e=>scope==='all'||e.scope===scope).length&&!busy&&<div className="petition-empty"><FileText size={27}/><strong>{area==='general'?'Nenhum padrão próprio neste escopo':'Nenhum item neste escopo'}</strong><small>{area==='general'?'Você pode criar um padrão ou continuar com as regras herdadas.':'Use o botão acima para adicionar um item.'}</small></div>}</>:<>
 <div className="petition-form-grid"><label>Nome<input aria-label="Nome do modelo" maxLength={120} value={form.title} onChange={e=>patch({title:e.target.value})}/></label>{area==='identity'&&!form.general&&<label>Tipo<select aria-label="Tipo do modelo" disabled={!!form.id} value={form.kind} onChange={e=>patch({kind:e.target.value})}>{Object.entries(kinds).filter(([k])=>['header','signature'].includes(k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}<label>Escopo<select aria-label="Escopo do modelo" value={form.scope} disabled={!!form.id} onChange={e=>patch({scope:e.target.value,ack:false})}><option value="personal">Pessoal</option>{ctx.canCabinet&&<option value="cabinet">Gabinete</option>}{ctx.canShare&&<option value="institution">Procuradoria</option>}</select></label></div>
 {form.kind==='model'?<>{!form.general&&<p>Este modelo usa as regras gerais automaticamente. Personalize apenas se precisar de uma exceção.</p>}{!form.general&&!advanced&&<button type="button" className="petition-back" onClick={()=>setAdvanced(true)}><Settings2 size={16}/> Personalizar regras deste modelo</button>}{(form.general||advanced)&&<nav className="settings-tabs" aria-label="Configuração do modelo">{(form.general?[['rules','Regras de formatação'],['opening','Estrutura inicial'],['identity','Identidade documental'],['guidance','Manual de redação'],['document','Documento-base (opcional)']]:[['document','Documento-base'],['rules','Regras de formatação'],['guidance','Manual de redação']]).map(([k,v])=><button type="button" className={section===k?'primary-button':'secondary-button'} key={k} onClick={()=>setSection(k)}>{v}</button>)}</nav>}
 <div hidden={section!=='document'}><div className="petition-filter"><button type="button" className="secondary-button" disabled={busy} onClick={()=>file.current.click()}><Upload size={17}/> Importar DOCX</button><input ref={file} hidden type="file" accept=".docx" aria-label="Importar documento-base" onChange={importFile}/></div>{warnings.map(w=><p key={w}>{w}</p>)}<ModelEditor initial={initial} onChange={d=>{setDoc(d);dirty.current=true}} rules={effective}/></div>
 {section==='rules'&&<><div className="petition-filter"><button type="button" className="secondary-button" onClick={()=>patch({rules:presetRules()})}>Carregar padrão PGM AMUR</button><button type="button" className="secondary-button" onClick={()=>patch({rules:{}})}>Restaurar regras herdadas</button></div><div className="petition-rules-workspace"><div className="petition-rule-groups">{ruleGroups.map(g=><details key={g.title} open={g.open}><summary>{g.title}</summary><RuleControls keys={g.keys} rules={form.rules} setRules={rules=>patch({rules})} shared={form.scope!=='personal'} upstream={inherited}/></details>)}</div><RulePreview rules={effective}/></div></>}
 {section==='identity'&&form.general&&<DocumentIdentityControls value={form.identity} upstream={inheritedIdentity} rules={effective} onChange={identity=>patch({identity})} onBusy={setIdentityBusy} disabled={busy}/>}
 {section==='opening'&&form.general&&<PetitionOpeningControls value={form.opening} upstream={inheritedOpening} onChange={opening=>patch({opening})}/>}
 {section==='guidance'&&<><p>Orientações jurídicas para revisão humana; não geram jurisprudência nem alteram a redação automaticamente.</p><textarea aria-label="Manual de redação" rows={8} maxLength={12000} value={form.guidance} onChange={e=>patch({guidance:e.target.value})}/><button type="button" className="secondary-button" onClick={()=>patch({guidance:'Transcrever literalmente o dispositivo legal citado e os trechos relevantes dos autos. Identificar o dispositivo; nos autos, indicar ID e página quando disponíveis. Sinalizar supressões com […]. Revisar endereçamento, apresentação do Município e assinatura.'})}>Carregar orientações PGM AMUR</button></>}
 </>:<label>Conteúdo<textarea aria-label="Conteúdo do modelo" maxLength={form.kind==='header'?80:20000} rows={6} value={form.text} onChange={e=>patch({text:e.target.value})}/></label>}
 {ruleError&&<p role="alert">{ruleError}</p>}{form.scope!=='personal'&&<label className="petition-check"><input type="checkbox" checked={form.ack} onChange={e=>patch({ack:e.target.checked})}/> Revisei o documento e autorizo o compartilhamento sem dados sigilosos.</label>}
 <div className="petition-filter"><button type="button" className="primary-button" disabled={!canWrite||!form.title.trim()||!!ruleError} onClick={save}>Salvar modelo</button><button type="button" className="secondary-button" disabled={busy} onClick={cancel}>Cancelar</button></div></>}
 </section>
}
