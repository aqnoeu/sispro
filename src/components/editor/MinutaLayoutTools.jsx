
import {useState} from 'react'
import {Eraser,SlidersHorizontal,Ruler} from 'lucide-react'
import {PAGE,LINE_SPACING,SPACING_PT,TAB_MM,leftMm,rulerPosition,rulerValue} from '../../utils/minutaLayout.mjs'
import {setMargin,setParagraphProperty,clearFormatting} from '../../utils/minutaDocument.mjs'
const labels={normal:'Normal',title:'Título',heading1:'Título 1',heading2:'Título 2',quote:'Citação'}
const marginNames={top:'Superior',bottom:'Inferior',left:'Esquerda',right:'Direita'}
const limits={left:[10,50],right:[10,50],top:[10,50],bottom:[10,50],indent:[0,50],first:[0,30],rightIndent:[0,40]}
const names={left:'Margem esquerda',right:'Margem direita',top:'Margem superior',bottom:'Margem inferior',indent:'Recuo esquerdo',first:'Recuo de primeira linha',rightIndent:'Recuo direito'}
const display=value=>Number(value.toFixed(2)).toLocaleString('pt-BR')
function Marker({kind,value,margins,paragraph,disabled,change,vertical,dimensions=PAGE}){
 const [preview,setPreview]=useState(null)
 const [min,max]=limits[kind]
 const length=vertical?dimensions.height:dimensions.width
 const position=rulerPosition(kind,preview??value,margins,paragraph,dimensions)
 const normalized=event=>{
  const rect=event.currentTarget.parentElement.getBoundingClientRect()
  const mm=vertical?(event.clientY-rect.top)/rect.height*length:(event.clientX-rect.left)/rect.width*length
  return rulerValue(kind,mm,margins,paragraph,dimensions)
 }
 function keyboard(event){
  const direction=['ArrowRight','ArrowUp'].includes(event.key)?1:['ArrowLeft','ArrowDown'].includes(event.key)?-1:0
  if(!direction&&!['Home','End'].includes(event.key))return
  event.preventDefault()
  change(kind,event.key==='Home'?min:event.key==='End'?max:Math.min(max,Math.max(min,Math.round((value+direction*(event.shiftKey?5:.5))*2)/2)))
 }
 return <button type="button" role="slider" aria-label={names[kind]} aria-valuemin={min/10} aria-valuemax={max/10} aria-valuenow={(preview??value)/10} aria-valuetext={display((preview??value)/10)+' cm'} aria-orientation={vertical?'vertical':'horizontal'} title={names[kind]+': '+display((preview??value)/10)+' cm'} disabled={disabled} className={'minuta-ruler-marker minuta-ruler-marker--'+kind} style={{[vertical?'top':'left']:(100*position/length)+'%'}}
 onKeyDown={keyboard} onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);setPreview(value)}} onPointerMove={event=>{if(event.currentTarget.hasPointerCapture(event.pointerId))setPreview(normalized(event))}} onPointerUp={event=>{if(!event.currentTarget.hasPointerCapture(event.pointerId))return;const next=normalized(event);event.currentTarget.releasePointerCapture(event.pointerId);setPreview(null);change(kind,next)}} onPointerCancel={()=>setPreview(null)} onLostPointerCapture={()=>setPreview(null)}><span/></button>
}
function Scale({vertical=false,margins,paragraph,disabled,change,dimensions=PAGE}){
 const length=vertical?dimensions.height:dimensions.width
 const start=vertical?margins.top:margins.left,end=vertical?margins.bottom:margins.right
 const controls=vertical?['top','bottom']:['left','right','indent','first','rightIndent']
 const values={...margins,indent:leftMm(paragraph),first:paragraph.firstMm,rightIndent:paragraph.rightMm}
 return <div className={'minuta-ruler '+(vertical?'minuta-ruler-v':'minuta-ruler-h')} role="group" aria-label={vertical?'Régua vertical (cm)':'Régua horizontal (cm)'}>
  <div className="minuta-ruler-active" style={vertical?{top:start/length*100+'%',bottom:end/length*100+'%'}:{left:start/length*100+'%',right:end/length*100+'%'}}/>
  {Array.from({length:Math.floor(length/2)+1},(_,i)=>i*2).map(mm=><div aria-hidden="true" className={'minuta-ruler-tick'+(mm%10===0?' major':'')} key={mm} style={{[vertical?'top':'left']:mm/length*100+'%'}}>{mm%10===0&&<small>{mm/10}</small>}</div>)}
  {controls.map(kind=><Marker key={kind} kind={kind} value={values[kind]} margins={margins} paragraph={paragraph} disabled={disabled} change={change} vertical={vertical} dimensions={dimensions}/>)}
 </div>
}
export function MinutaRulers(props){return <><Scale {...props}/><Scale {...props} vertical/></>}
function Numeric({label,value,min,max,step=.1,disabled,onApply}){
 const [draft,setDraft]=useState(null)
 function commit(){if(draft===null)return;const n=Number(draft);setDraft(null);if(draft.trim()!==''&&Number.isFinite(n)&&n>=min&&n<=max)onApply(n)}
 return <label className="minuta-number-field">{label}<input aria-label={label} type="number" min={min} max={max} step={step} disabled={disabled} value={draft??value} onChange={e=>setDraft(e.target.value)} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape'){e.preventDefault();setDraft(null)}}}/></label>
}
export function ParagraphTools({disabled,paragraph,margins,run}){
 const [panel,setPanel]=useState(null)
 const property=(k,v)=>run(setParagraphProperty(k,v))
 const toggle=key=>setPanel(old=>old===key?null:key)
 return <div className="minuta-tool-group minuta-layout-tools">
  <select aria-label="Estilo de texto" title="Estilo de texto" disabled={disabled} value={paragraph.style} onChange={e=>property('style',e.target.value)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
  <select aria-label="Espaçamento entre linhas" title="Espaçamento entre linhas" disabled={disabled} value={paragraph.line} onChange={e=>property('line',Number(e.target.value))}>{LINE_SPACING.map(v=><option key={v} value={v}>{display(v)}×</option>)}</select>
  <button type="button" title="Parágrafo" aria-label="Configurações de parágrafo" aria-expanded={panel==='paragraph'} disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>toggle('paragraph')}><SlidersHorizontal size={18}/></button>
  <button type="button" title="Margens da página" aria-label="Configurar margens" aria-expanded={panel==='margins'} disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>toggle('margins')}><Ruler size={18}/></button>
  <button type="button" title="Limpar formatação" aria-label="Limpar formatação" disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>run(clearFormatting)}><Eraser size={18}/></button>
  {panel&&!disabled&&<section className="minuta-layout-panel" role="group" aria-label={panel==='margins'?'Margens da página':'Parágrafo e tabulação'}>
   <header><strong>{panel==='margins'?'Margens (cm)':'Parágrafo'}</strong><button type="button" aria-label="Fechar configurações de formatação" onClick={()=>setPanel(null)}>×</button></header>
   {panel==='margins'?<div className="minuta-layout-grid">{Object.entries(marginNames).map(([k,v])=><Numeric key={k} label={'Margem '+v.toLowerCase()+' (cm)'} value={margins[k]/10} min={1} max={5} onApply={n=>run(setMargin(k,n*10))}/>)}</div>:<div className="minuta-layout-grid">
    <Numeric label="Recuo esquerdo (cm)" value={leftMm(paragraph)/10} min={0} max={5} onApply={n=>property('leftMm',n*10)}/>
    <Numeric label="Recuo direito (cm)" value={paragraph.rightMm/10} min={0} max={4} onApply={n=>property('rightMm',n*10)}/>
    <Numeric label="Primeira linha (cm)" value={paragraph.firstMm/10} min={0} max={3} onApply={n=>property('firstMm',n*10)}/>
    {['before','after'].map((k,i)=><label key={k}>{i?'Depois':'Antes'} (pt)<select aria-label={i?'Espaçamento depois':'Espaçamento antes'} value={paragraph[k]??'auto'} onChange={e=>property(k,e.target.value==='auto'?null:Number(e.target.value))}><option value="auto">Padrão</option>{SPACING_PT.map(n=><option key={n} value={n}>{n}</option>)}</select></label>)}
    <label>Tabulação (cm)<select aria-label="Intervalo de tabulação" value={paragraph.tabMm} onChange={e=>property('tabMm',Number(e.target.value))}>{TAB_MM.map(n=><option key={n} value={n}>{display(n/10)}</option>)}</select></label>
    <small>Tab insere uma tabulação no texto; em listas, aumenta o nível. Shift+Tab permite sair da área de texto ou diminuir o nível da lista.</small>
   </div>}
  </section>}
 </div>
}
