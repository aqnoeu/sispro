import {useId} from 'react'
import {ChevronDown,ChevronUp} from 'lucide-react'
export function TribunalRow({degree,purpose,status,connected,open,disabled,onToggle,children}){
 const id=useId()
 return <article className="tribunal-row" aria-label={`${purpose} · TJES · ${degree}º grau`}>
  <div className="tribunal-row-summary">
   <strong>TJES <span>· {degree}º grau</span></strong>
   <span role="status" className={connected?'tribunal-state tribunal-state--ok':'tribunal-state'}>{status}</span>
   <button className="secondary-button tribunal-configure" type="button" disabled={disabled} aria-expanded={open} aria-controls={id} onClick={onToggle}>
    {open?'Fechar':'Configurar'} {open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}
   </button>
  </div>
  <div id={id} hidden={!open}>{open&&children}</div>
 </article>
}
