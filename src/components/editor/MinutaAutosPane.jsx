import {useRef,useState} from 'react'
import {ArrowLeftRight,FolderOpen,X} from 'lucide-react'
const clamp=n=>Math.max(30,Math.min(70,Math.round(n)))
function read(key){try{const p=JSON.parse(localStorage.getItem(key));return {side:p?.side==='left'?'left':'right',ratio:Number.isFinite(p?.ratio)?clamp(p.ratio):50}}catch{return {side:'right',ratio:50}}}
export function useMinutaSplit(user){
 const key='sispro.minuta.autosSplit:'+String(user?.uid||'local')+':'+String(user?.profileMode||'default')
 const [pref,setPref]=useState(()=>read(key)),[dragging,setDragging]=useState(false)
 const host=useRef(null),drag=useRef(null)
 function update(patch){setPref(prev=>{const next={...prev,...patch};try{localStorage.setItem(key,JSON.stringify(next))}catch{/* keep session preference */}return next})}
 function down(e){if(e.button!==0||drag.current)return;e.preventDefault();e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);drag.current=e.pointerId;setDragging(true)}
 function move(e){if(drag.current!==e.pointerId||!host.current)return;const rect=host.current.getBoundingClientRect();if(!rect.width)return;const pct=(e.clientX-rect.left)/rect.width*100;update({ratio:clamp(pref.side==='right'?pct:100-pct)})}
 function end(e){if(drag.current!==e.pointerId)return;drag.current=null;setDragging(false)}
 function keyboard(e){const delta=(pref.side==='right'?1:-1)*2;const target={ArrowLeft:pref.ratio-delta,ArrowRight:pref.ratio+delta,Home:30,End:70}[e.key];if(target==null)return;e.preventDefault();update({ratio:clamp(target)})}
 return {...pref,host,dragging,swap:()=>update({side:pref.side==='right'?'left':'right'}),reset:()=>update({ratio:50}),down,move,end,keyboard}
}
export function MinutaAutosPane({split,onClose,children}){
 return <><div className="minuta-autos-divider" role="separator" aria-label="Ajustar divisão entre minuta e autos" aria-orientation="vertical" aria-valuemin={30} aria-valuemax={70} aria-valuenow={split.ratio} aria-valuetext={split.ratio+'% para a minuta'} tabIndex={0} title="Arraste para ajustar. Clique duas vezes para restaurar." onPointerDown={split.down} onPointerMove={split.move} onPointerUp={split.end} onPointerCancel={split.end} onLostPointerCapture={split.end} onKeyDown={split.keyboard} onDoubleClick={split.reset}/>
 <aside id="minuta-autos-pane" className="minuta-autos-pane" aria-label="Autos ao lado da minuta" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose()}}}>
 <header className="minuta-autos-header"><div><FolderOpen size={18} strokeWidth={1.8}/><strong>Autos do processo</strong></div><button type="button" title="Inverter lados" aria-label="Inverter lados" onClick={split.swap}><ArrowLeftRight size={18} strokeWidth={1.8}/></button><button type="button" title="Fechar autos" aria-label="Fechar autos" onClick={onClose}><X size={18} strokeWidth={1.8}/></button></header>
 {children}</aside></>
}
