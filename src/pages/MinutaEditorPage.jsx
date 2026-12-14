
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {Navigate,useNavigate,useParams} from 'react-router-dom'
import {ArrowLeft,AlignLeft,AlignCenter,AlignRight,AlignJustify,Bold,Italic,Underline,List,ListOrdered,IndentDecrease,IndentIncrease,Undo2,Redo2,Save,CheckCircle2,X,Scale} from 'lucide-react'
import {EditorState,Selection} from 'prosemirror-state'
import {AutosPage} from './AutosPage'
import {MinutaAutosPane,useMinutaSplit} from '../components/editor/MinutaAutosPane'
import {JurisprudenciaPesquisa} from '../components/ui/JurisprudenciaPesquisa'
import {unresolvedVariables,insertJurisprudence,VARIABLES,resolveEntry,replaceModel} from '../utils/minutaLibrary.mjs'
import {initialMinuta} from '../utils/minutaInitial.mjs'
import {callLibrary} from '../services/local/minutaLibraryStore'
import {professionalOperation} from '../services/local/database.js'
import {MinutaQuickTools} from '../components/editor/MinutaQuickTools'
import {MinutaLibraryTools} from '../components/editor/MinutaLibraryTools'
import {MinutaFileTools} from '../components/editor/MinutaFileTools'
import {tableEditing} from 'prosemirror-tables'
import {InsertTools} from '../components/editor/MinutaInsertTools'
import {insertionPlugin,selectedElement,tableInfo,nextCell,previousCell,collectPageNotes} from '../utils/minutaInsert.mjs'
import {EditorView} from 'prosemirror-view'
import {baseKeymap,toggleMark,chainCommands} from 'prosemirror-commands'
import {keymap} from 'prosemirror-keymap'
import {history,undo,redo,closeHistory} from 'prosemirror-history'
import {splitListItem,liftListItem} from 'prosemirror-schema-list'
import {MinutaRulers,ParagraphTools} from '../components/editor/MinutaLayoutTools'
import {PageTools,PageFrames,PageNavigation} from '../components/editor/MinutaPageTools'
import {pageDimensions,measurePageLayout,supportsVerticalPages,PAGE_GAP} from '../utils/minutaPages.mjs'
import {DEFAULT_PARAGRAPH,setMargin,setParagraphProperty,clearFormatting,insertTab,insertPageBreak,removePageBreak,splitMinutaParagraph} from '../utils/minutaDocument.mjs'
import {useAuth} from '../contexts/useAuth'
import {canAccess,canOpenRoute} from '../utils/mechanicAccess.js'
import {formatDateLabel} from '../utils/dates'
import {loadMinuta,saveMinuta} from '../services/local/minutaStore'
import {minutaSchema as schema,FONTS,SIZES,readMinutaDocument,documentPayload,plainText,minutaRevision,currentMark,setFormattingMark,alignParagraph,changeIndent,toggleList,insideList,hardBreak} from '../utils/minutaDocument.mjs'
import 'prosemirror-view/style/prosemirror.css'
import '../styles/minuta-editor.css'

export function MinutaEditorPage(){
  const {currentUser}=useAuth(),{prazoId}=useParams()
  if(!canOpenRoute(currentUser,'/minutas'))return <Navigate to="/" replace/>
  return <MinutaLoader key={currentUser.uid+':'+(currentUser.profileMode||'')+':'+prazoId} id={prazoId} user={currentUser}/>
}
function MinutaLoader({id,user}){
  const [loaded,setLoaded]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0)
  useEffect(()=>{
    let active=true
    loadMinuta(id,user).then(async result=>{
      let document,initialWarning=''
      if(result.prazo.minuta==null&&result.canWrite){
        try{
          const [catalog,professional]=await Promise.all([callLibrary(user,'list'),professionalOperation(user,'read').catch(()=>null)])
          document=initialMinuta(result,{...catalog,professional:professional?.profile})
        }
        catch(e){document=initialMinuta(result);initialWarning='Não foi possível aplicar o padrão cadastrado. Estrutura básica aberta; confira as regras e os dados antes de salvar.'}
      }else document=readMinutaDocument(result.prazo.minuta)
      if(active)setLoaded({...result,document,initialWarning})
    }).catch(e=>{if(active)setError(e.message||'Não foi possível abrir a minuta.')})
    return()=>{active=false}
  },[id,user.uid,user.profileMode,retry])
  if(!loaded)return <main className="minuta-editor-loading"><h1>Editor de minutas</h1><p role={error?'alert':'status'}>{error||'Carregando minuta…'}</p><button className="secondary-button" onClick={()=>historyBack()}>Voltar para Minutas</button>{error&&<button className="primary-button" onClick={()=>{setError('');setRetry(n=>n+1)}}>Tentar novamente</button>}</main>
  return <EditorWorkspace id={id} user={user} loaded={loaded}/>
}
function historyBack(){globalThis.location.hash='/minutas'}
function toolbarState(state){
  const marks=schema.marks
  return {font:currentMark(state,marks.font)?.attrs.family||'Arial',size:currentMark(state,marks.size)?.attrs.pt||12,
    bold:!!currentMark(state,marks.strong),italic:!!currentMark(state,marks.em),underline:!!currentMark(state,marks.underline),
    element:selectedElement(state),table:tableInfo(state),selectionEmpty:state.selection.empty,hasNotes:(()=>{let found=false;state.doc.descendants(n=>{if(n.type.name==='footnote')found=true});return found})(),
    paragraph:state.selection.$from.parent.type===schema.nodes.paragraph?state.selection.$from.parent.attrs:DEFAULT_PARAGRAPH,margins:state.doc.attrs.margins,page:state.doc.attrs.page,canBreak:insertPageBreak(state),canRemoveBreak:removePageBreak(state),
    align:state.selection.$from.parent.attrs.align||'left',list:insideList(state)?.name||'',undo:undo(state),redo:redo(state),
    outdent:changeIndent(-1)(state),indent:changeIndent(1)(state)}
}
function EditorWorkspace({id,user,loaded}){
  const navigate=useNavigate(),mount=useRef(null),viewRef=useRef(null),savedRef=useRef(loaded.document),expected=useRef(minutaRevision(loaded.prazo.minuta)),dirtyRef=useRef(false),busyRef=useRef(false),returnUrl=useRef(null)
  const [saved,setSaved]=useState(loaded.prazo.minuta),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[toolbar,setToolbar]=useState(null),[words,setWords]=useState(plainText(loaded.document).trim().split(/\s+/).filter(Boolean).length)
  const [tab,setTab]=useState('Texto'),[zoom,setZoom]=useState(100),[pageCount,setPageCount]=useState(1),[activePage,setActivePage]=useState(1)
  const scroller=useRef(null),sheet=useRef(null)
  const [vertical]=useState(supportsVerticalPages)
  const [jurisOpen,setJurisOpen]=useState(false),[autosOpen,setAutosOpen]=useState(false)
  const numero=loaded.processo.numero
  const canReadAutos=!!numero&&canOpenRoute(user,'/processos/'+encodeURIComponent(numero)+'/autos')
  const showAutos=autosOpen&&canReadAutos
  const split=useMinutaSplit(user)
  function toggleAutos(){setJurisOpen(false);setAutosOpen(v=>!v)}
  function toggleJuris(){setAutosOpen(false);setJurisOpen(v=>!v)}
  const showJuris=jurisOpen&&canAccess(user,'jurisprudencia',1)
  const [notes,setNotes]=useState([]),[noteOverflow,setNoteOverflow]=useState(false)
  const noteOverflowRef=useRef(false)
  const readOnly=!loaded.canWrite||!canAccess(user,'prazos',2)||saved?.status==='concluida'
  const disabled=readOnly||busy
  const locked=useRef(disabled);locked.current=disabled
  const canWriteRef=useRef(!readOnly);canWriteRef.current=!readOnly
  useEffect(()=>{
    const state=EditorState.create({doc:loaded.document,plugins:[history(),keymap({'Mod-z':undo,'Mod-y':redo,'Shift-Mod-z':redo,'Mod-b':toggleMark(schema.marks.strong),'Mod-i':toggleMark(schema.marks.em),'Mod-u':toggleMark(schema.marks.underline),'Enter':chainCommands(splitListItem(schema.nodes.list_item),splitMinutaParagraph,baseKeymap.Enter),'Shift-Enter':hardBreak,'Tab':chainCommands(nextCell,insertTab),'Shift-Tab':chainCommands(previousCell,liftListItem(schema.nodes.list_item)),'Mod-Enter':insertPageBreak}),keymap(baseKeymap),insertionPlugin(setError),tableEditing()]})
    const view=new EditorView(mount.current,{state,editable:()=>!locked.current,attributes:{role:'textbox','aria-label':'Texto da minuta','aria-multiline':'true',spellcheck:'true',lang:'pt-BR'},dispatchTransaction(tr){
      if(tr.docChanged&&locked.current)return
      const next=view.state.apply(tr);view.updateState(next)
      setToolbar(toolbarState(next))
      if(tr.docChanged){const changed=!next.doc.eq(savedRef.current);dirtyRef.current=changed;setDirty(changed);setWords(plainText(next.doc).trim().split(/\s+/).filter(Boolean).length)}
    }})
    viewRef.current=view;setToolbar(toolbarState(view.state))
    return()=>{viewRef.current=null;view.destroy()}
  },[loaded])
  useEffect(()=>{viewRef.current?.setProps({editable:()=>!locked.current,attributes:{role:'textbox','aria-label':'Texto da minuta','aria-multiline':'true','aria-readonly':String(readOnly),spellcheck:'true',lang:'pt-BR'}})},[disabled,readOnly])
  useEffect(()=>{
    returnUrl.current={url:globalThis.location.href,state:globalThis.history.state}
    function unload(event){if(dirtyRef.current||busyRef.current){event.preventDefault();event.returnValue=''}}
    function pop(event){
      if(!dirtyRef.current&&!busyRef.current)return
      if(globalThis.location.href===returnUrl.current.url)return
      if(busyRef.current||!globalThis.confirm('Descartar as alterações não salvas da minuta?')){
        event.stopImmediatePropagation()
        globalThis.history.pushState(returnUrl.current.state,'',returnUrl.current.url)
      }
    }
    globalThis.addEventListener('beforeunload',unload);globalThis.addEventListener('popstate',pop,true)
    return()=>{globalThis.removeEventListener('beforeunload',unload);globalThis.removeEventListener('popstate',pop,true)}
  },[])
  function back(){if(busyRef.current)return;if(!dirtyRef.current||globalThis.confirm('Descartar as alterações não salvas da minuta?')){dirtyRef.current=false;navigate('/minutas')}}
  function run(command,focus=true){const view=viewRef.current;if(!view||locked.current)return false;try{const result=command(view.state,view.dispatch,view);if(focus)view.focus();setToolbar(toolbarState(view.state));return result}catch(e){setError(e.message||'Não foi possível inserir.');return false}}
  async function persist(complete){
    const view=viewRef.current
    if(!view||busyRef.current||!canWriteRef.current)return
    if(complete&&unresolvedVariables(view.state.doc).length){setError('Resolva as variáveis pendentes antes de concluir a minuta.');return}
    if(complete&&noteOverflowRef.current){setError('Distribua as notas de rodapé entre páginas antes de concluir. O rascunho pode ser salvo.');return}
    if(complete&&!plainText(view.state.doc).trim()){setError('Escreva a minuta antes de concluir.');return}
    busyRef.current=true;locked.current=true;setBusy(true);setError('')
    const document=view.state.doc
    try{
      const result=await saveMinuta(id,user,expected.current,document,complete)
      expected.current=minutaRevision(result);savedRef.current=document;dirtyRef.current=false;setDirty(false);setSaved(result)
      if(complete)navigate('/minutas')
    }catch(e){setError(e.message||'Não foi possível salvar. Suas alterações continuam no editor.')}
    finally{busyRef.current=false;locked.current=!canWriteRef.current||complete&&!dirtyRef.current;setBusy(false)}
  }
  useEffect(()=>{
    function shortcut(event){if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(!locked.current)persist(false)}}
    globalThis.addEventListener('keydown',shortcut);return()=>globalThis.removeEventListener('keydown',shortcut)
  })
  const pendingDoc=viewRef.current?.state.doc||loaded.document
  const pending=useMemo(()=>unresolvedVariables(pendingDoc),[pendingDoc])
  const [fieldDialog,setFieldDialog]=useState(false),[fieldValues,setFieldValues]=useState({})
  const status=busy?'Salvando…':error?'Não salvo':dirty?'Alterações não salvas':saved?.status==='concluida'?'Minuta concluída':saved?'Rascunho salvo':'Minuta nova'
  const tool=(Icon,label,command,active,available=true)=><button type="button" title={label} aria-label={label} aria-pressed={active==null?undefined:active} disabled={disabled||!toolbar||!available} onMouseDown={e=>e.preventDefault()} onClick={()=>run(command)}><Icon size={18} strokeWidth={1.8}/></button>
  const margins=toolbar?.margins||loaded.document.attrs.margins
  const paragraph=toolbar?.paragraph||DEFAULT_PARAGRAPH
  const page=toolbar?.page||loaded.document.attrs.page
  const dimensions=pageDimensions(page.orientation,page.paper)
  useLayoutEffect(()=>{
    const editor=viewRef.current?.dom
    if(!editor)return
    let frame=0,live=true
    function measure(){if(!live)return;const layout=measurePageLayout(editor,sheet.current?.querySelector('.minuta-page-frame'),zoom,vertical),count=layout.count;setPageCount(n=>n===count?n:count);setActivePage(n=>Math.min(n,count));const grouped=collectPageNotes(editor,count,PAGE_GAP,zoom,layout);setNotes(old=>JSON.stringify(old)===JSON.stringify(grouped)?old:grouped)}
    function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)}
    measure();schedule()
    const observer=new ResizeObserver(schedule);observer.observe(editor);editor.addEventListener('load',schedule,true)
    document.fonts?.ready.then(schedule)
    return()=>{live=false;cancelAnimationFrame(frame);observer.disconnect();editor.removeEventListener('load',schedule,true)}
  },[toolbar,zoom,dimensions.width,dimensions.height,vertical])
  useLayoutEffect(()=>{const elements=sheet.current?.querySelectorAll('.minuta-page-notes')||[];const overflow=Array.from(elements).some(el=>el.scrollHeight>el.clientHeight+1);noteOverflowRef.current=overflow;setNoteOverflow(overflow)},[notes,zoom,dimensions.width,dimensions.height,margins,pageCount])
  function updatePage(){const editor=viewRef.current?.dom,scroll=scroller.current;if(!editor||!scroll)return;const viewport=scroll.getBoundingClientRect(),layout=measurePageLayout(editor,sheet.current?.querySelector('.minuta-page-frame'),zoom,vertical),offset=vertical?viewport.top-layout.rect.top:viewport.left-layout.rect.left;setActivePage(Math.max(1,Math.min(pageCount,1+Math.floor((offset+layout.step*.3)/layout.step))))}
  function jumpPage(n){const scroll=scroller.current,editor=viewRef.current?.dom;if(!scroll||!editor)return;const target=Math.max(1,Math.min(pageCount,n));const layout=measurePageLayout(editor,sheet.current?.querySelector('.minuta-page-frame'),zoom,vertical),viewport=scroll.getBoundingClientRect();if(vertical)scroll.scrollTop+=layout.rect.top-viewport.top-16+(target-1)*layout.step;else scroll.scrollLeft+=layout.rect.left-viewport.left-32+(target-1)*layout.step;setActivePage(target)}
  const change=(kind,value)=>run(['left','right','top','bottom'].includes(kind)?setMargin(kind,value):setParagraphProperty({indent:'leftMm',first:'firstMm',rightIndent:'rightMm'}[kind],value))
  return <main className="minuta-editor-screen">
    <header className="minuta-editor-brand"><img src={import.meta.env.BASE_URL+'logo-branca.svg'} alt=""/><strong>Central Inteligente de Processos</strong><span>Editor de minutas</span></header>
    <section className="minuta-editor-top">
      <button type="button" className="minuta-back" onClick={back} disabled={busy}><ArrowLeft size={20}/> <span>Minutas</span></button>
      <div className="minuta-editor-identity"><h1>{loaded.prazo.item||'Minuta'}</h1><small>{loaded.prazo.processo??loaded.prazo.numeroProcesso} {loaded.prazo.vencimento?'· '+formatDateLabel(loaded.prazo.vencimento):''}</small></div>
      <div className="minuta-editor-save"><span role="status" className={error?'minuta-save-error':dirty?'minuta-save-dirty':''}>{status}</span>{!readOnly&&<><button className="secondary-button" type="button" disabled={busy} onClick={()=>persist(false)}><Save size={17}/> Salvar rascunho</button><button className="primary-button" type="button" disabled={busy||words===0} onClick={()=>persist(true)}><CheckCircle2 size={17}/> Concluir minuta</button></>}{readOnly&&<span>Somente leitura</span>}</div>
    </section>
    {!readOnly&&pending.length>0&&<div className="minuta-pending-fields"><span>{pending.length} campo(s) pendente(s)</span><button type="button" className="secondary-button" onClick={()=>{setFieldValues({});setFieldDialog(true)}}>Preencher campos pendentes</button></div>}
    {fieldDialog&&!readOnly&&<section className="minuta-pending-dialog" role="dialog" aria-label="Preencher campos pendentes"><strong>Preencha apenas os dados confirmados</strong>{pending.map(k=><label key={k}>{VARIABLES[k]||k}<input aria-label={VARIABLES[k]||k} value={fieldValues[k]||''} maxLength={500} onChange={e=>setFieldValues(v=>({...v,[k]:e.target.value}))}/></label>)}<div className="petition-filter"><button type="button" className="primary-button" disabled={disabled} onClick={()=>{try{const doc=viewRef.current.state.doc;const resolved=resolveEntry({kind:'model',payload:{documento:documentPayload(doc)}},fieldValues);if(run(replaceModel(resolved.doc)))setFieldDialog(false)}catch(e){setError(e.message)}}}>Aplicar campos</button><button type="button" className="secondary-button" onClick={()=>setFieldDialog(false)}>Cancelar</button></div></section>}
    {loaded.initialWarning&&<div className="minuta-editor-initial-warning" role="status">{loaded.initialWarning}</div>}
    {error&&<div className="minuta-editor-error" role="alert">{error} {dirty?'Suas alterações continuam nesta tela.':''}</div>}
    <section className="minuta-editor-controls"><div className="minuta-editor-tabs" role="group" aria-label="Abas do editor">{["Texto","Inserir","Página","Arquivo","Modelos"].map(name=><button type="button" key={name} aria-pressed={tab===name} onMouseDown={e=>e.preventDefault()} onClick={()=>setTab(name)}>{name}</button>)}</div><div hidden={tab!=="Texto"} className="minuta-toolbar" role="toolbar" aria-label="Formatação de texto">
      <div className="minuta-tool-group">{tool(Undo2,'Desfazer',undo,null,toolbar?.undo)}{tool(Redo2,'Refazer',redo,null,toolbar?.redo)}</div>
      <div className="minuta-tool-group"><select title="Fonte" aria-label="Fonte" value={toolbar?.font||'Arial'} disabled={disabled||!toolbar} onChange={e=>run(setFormattingMark(schema.marks.font,{family:e.target.value}))}>{FONTS.map(x=><option key={x}>{x}</option>)}</select><select title="Tamanho da fonte" aria-label="Tamanho da fonte" value={toolbar?.size||12} disabled={disabled||!toolbar} onChange={e=>run(setFormattingMark(schema.marks.size,{pt:Number(e.target.value)}))}>{SIZES.map(x=><option key={x} value={x}>{x}</option>)}</select></div>
      <div className="minuta-tool-group">{tool(Bold,'Negrito',toggleMark(schema.marks.strong),toolbar?.bold)}{tool(Italic,'Itálico',toggleMark(schema.marks.em),toolbar?.italic)}{tool(Underline,'Sublinhado',toggleMark(schema.marks.underline),toolbar?.underline)}</div>
      <div className="minuta-tool-group">{tool(AlignLeft,'Alinhar à esquerda',alignParagraph('left'),toolbar?.align==='left')}{tool(AlignCenter,'Centralizar',alignParagraph('center'),toolbar?.align==='center')}{tool(AlignRight,'Alinhar à direita',alignParagraph('right'),toolbar?.align==='right')}{tool(AlignJustify,'Justificar',alignParagraph('justify'),toolbar?.align==='justify')}</div>
      <div className="minuta-tool-group">{tool(List,'Lista com marcadores',toggleList(schema.nodes.bullet_list),toolbar?.list==='bullet_list')}{tool(ListOrdered,'Lista numerada',toggleList(schema.nodes.ordered_list),toolbar?.list==='ordered_list')}{tool(IndentDecrease,'Diminuir recuo',changeIndent(-1),null,toolbar?.outdent)}{tool(IndentIncrease,'Aumentar recuo',changeIndent(1),null,toolbar?.indent)}</div>
      <ParagraphTools disabled={disabled||!toolbar} paragraph={paragraph} margins={margins} run={run} />
      {tab==='Texto'&&<MinutaQuickTools user={user} getDoc={()=>viewRef.current.state.doc} run={run} disabled={disabled||!toolbar} readOnly={readOnly} jurisOpen={showJuris} onToggleJuris={toggleJuris} canReadAutos={canReadAutos} autosOpen={showAutos} onToggleAutos={toggleAutos}/>}
    </div>{tab==="Inserir"&&<InsertTools disabled={disabled||!toolbar} toolbar={toolbar} run={run}/>}{tab==="Arquivo"&&<MinutaFileTools disabled={busy||!toolbar} readOnly={readOnly} getDoc={()=>viewRef.current.state.doc} replaceDoc={document=>run((state,dispatch)=>{const tr=state.tr.replaceWith(0,state.doc.content.size,document.content).setDocAttribute("margins",document.attrs.margins).setDocAttribute("page",document.attrs.page);tr.setSelection(Selection.atStart(tr.doc));dispatch(closeHistory(tr).scrollIntoView());return true})} sheet={sheet} zoom={zoom} page={page} name={loaded.prazo.processo??loaded.prazo.numeroProcesso??"minuta"}/>}{tab==="Modelos"&&<MinutaLibraryTools user={user} loaded={loaded} getDoc={()=>viewRef.current.state.doc} run={run} disabled={disabled||!toolbar} readOnly={readOnly}/>}{tab==="Página"&&<PageTools page={page} run={run} disabled={disabled||!toolbar} canBreak={toolbar?.canBreak} canRemoveBreak={toolbar?.canRemoveBreak}/>}</section>
    {noteOverflow&&<div className="minuta-editor-error" role="alert">Há notas além do espaço reservado de uma página. Distribua-as com quebras manuais ou ajuste as margens. O rascunho permanece salvável.</div>}
    <div ref={split.host} className={"minuta-editor-workspace"+(showAutos?" minuta-editor-workspace--autos minuta-editor-workspace--"+split.side:"")+(split.dragging?" minuta-editor-workspace--dragging":"")} style={showAutos?{'--minuta-editor-share':split.ratio+'%'}:undefined}><div className="minuta-editor-scroll" ref={scroller} onScroll={updatePage}><div ref={sheet} className={"minuta-sheet-layout minuta-paged-layout"+(vertical?" minuta-vertical-pages":"")} style={{'--margin-top':margins.top+'mm','--margin-right':margins.right+'mm','--margin-bottom':margins.bottom+'mm','--margin-left':margins.left+'mm','--page-width':dimensions.width+'mm','--page-height':dimensions.height+'mm','--page-gap':PAGE_GAP+'px','--notes-reserve':toolbar?.hasNotes?'42mm':'0mm','--spread-width':'calc('+dimensions.width*pageCount+'mm + '+PAGE_GAP*(pageCount-1)+'px)','--stack-height':'calc('+dimensions.height*pageCount+'mm + '+PAGE_GAP*(pageCount-1)+'px)',zoom:zoom/100}}><MinutaRulers dimensions={dimensions} margins={margins} paragraph={paragraph} disabled={disabled||!toolbar} change={change}/><PageFrames count={pageCount} page={page} notes={notes} vertical={vertical} margins={margins} dimensions={dimensions}/><div className="minuta-paper" ref={mount}/></div></div>
    {showAutos&&<MinutaAutosPane split={split} onClose={()=>setAutosOpen(false)}><AutosPage embedded processNumber={numero}/></MinutaAutosPane>}
    {showJuris&&<aside id="minuta-juris-sidebar" className="minuta-juris-sidebar" aria-label="Pesquisa de jurisprudência" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setJurisOpen(false)}}}>
      <header className="minuta-juris-sidebar__header"><div><Scale size={18} aria-hidden="true"/><strong>Jurisprudência</strong></div><button type="button" aria-label="Fechar pesquisa de jurisprudência" title="Fechar pesquisa" onClick={()=>setJurisOpen(false)}><X size={19} aria-hidden="true"/></button></header>
      <div className="minuta-juris-sidebar__scroll"><JurisprudenciaPesquisa key={user?.uid+':'+user?.sectorId+':'+user?.profileMode} user={user} disabled={disabled||!toolbar} onInsert={text=>!disabled&&!!toolbar&&run(insertJurisprudence(text))}/></div>
    </aside>}
    </div>
    <footer className="minuta-editor-footer"><span>{words} {words===1?'palavra':'palavras'}</span><PageNavigation count={pageCount} active={activePage} jump={jumpPage} zoom={zoom} setZoom={setZoom}/><span>Português (Brasil)</span></footer>
  </main>
}
