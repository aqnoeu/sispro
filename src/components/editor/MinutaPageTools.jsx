
import {useState,useEffect} from 'react'
import {ChevronLeft,ChevronRight,FilePlus2,FileMinus2} from 'lucide-react'
import {setPageSetting,insertPageBreak,removePageBreak} from '../../utils/minutaDocument.mjs'
import {ZOOM_LEVELS} from '../../utils/minutaPages.mjs'
function PageText({label,value,disabled,apply}){
 const [draft,setDraft]=useState(value)
 useEffect(()=>setDraft(value),[value])
 function commit(){if(draft!==value)apply(draft)}
 return <label className="minuta-page-text">{label}<input aria-label={label} disabled={disabled} maxLength={80} value={draft} onChange={e=>setDraft(e.target.value.replace(/[\u0000-\u001f]/g,''))} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}}}/></label>
}
export function PageTools({page,run,disabled,canBreak,canRemoveBreak}){
 const apply=(key,value)=>run(setPageSetting(key,value),false)
 return <div className="minuta-toolbar minuta-page-toolbar" role="toolbar" aria-label="Configuração da página">
  <div className="minuta-tool-group"><label>Orientação <select aria-label="Orientação da página" disabled={disabled} value={page.orientation} onChange={e=>apply('orientation',e.target.value)}><option value="portrait">Retrato A4</option><option value="landscape">Paisagem A4</option></select></label></div>
  <div className="minuta-tool-group"><button type="button" className="minuta-page-command" disabled={disabled||!canBreak} title="Inserir quebra no cursor (Ctrl+Enter)" aria-label="Inserir quebra de página" onMouseDown={e=>e.preventDefault()} onClick={()=>run(insertPageBreak)}><FilePlus2 size={17}/> Quebra</button><button type="button" className="minuta-page-command" disabled={disabled||!canRemoveBreak} title="Remover quebra antes do parágrafo atual" aria-label="Remover quebra de página" onMouseDown={e=>e.preventDefault()} onClick={()=>run(removePageBreak)}><FileMinus2 size={17}/></button></div>
  <div className="minuta-tool-group"><PageText label="Cabeçalho" value={page.header} disabled={disabled} apply={v=>apply('header',v)}/><PageText label="Rodapé" value={page.footer} disabled={disabled} apply={v=>apply('footer',v)}/><label className="minuta-page-numbering"><input aria-label="Numeração automática" type="checkbox" checked={page.numbering} disabled={disabled} onChange={e=>apply('numbering',e.target.checked)}/> Numerar páginas</label></div>
 </div>
}
export function PageFrames({count,page}){
 return <div className="minuta-page-frames" aria-hidden="true">{Array.from({length:count},(_,i)=><div className="minuta-page-frame" data-page={i+1} key={i} style={{left:'calc(('+i+') * (var(--page-width) + var(--page-gap)))'}}><div className="minuta-running-header">{page.header}</div><div className="minuta-running-footer"><span>{page.footer}</span>{page.numbering&&<span className="minuta-page-number">{i+1} / {count}</span>}</div></div>)}</div>
}
export function PageNavigation({count,active,jump,zoom,setZoom}){
 return <div className="minuta-page-navigation"><button type="button" aria-label="Página anterior" disabled={active<=1} onClick={()=>jump(active-1)}><ChevronLeft size={16}/></button><span aria-live="polite" data-testid="page-count">Página {active} de {count}</span><button type="button" aria-label="Próxima página" disabled={active>=count} onClick={()=>jump(active+1)}><ChevronRight size={16}/></button><label>Zoom <select aria-label="Zoom do documento" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{ZOOM_LEVELS.map(x=><option key={x} value={x}>{x}%</option>)}</select></label></div>
}
