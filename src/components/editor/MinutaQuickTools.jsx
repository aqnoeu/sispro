import {useRef,useState} from 'react'
import {Paintbrush,Scale,FolderOpen} from 'lucide-react'
import {canAccess} from '../../utils/mechanicAccess.js'
import {callLibrary} from '../../services/local/minutaLibraryStore'
import {effectiveRules,applyPetitionRules} from '../../utils/petitionRules.mjs'
export function MinutaQuickTools({user,getDoc,run,disabled,readOnly,jurisOpen,onToggleJuris,canReadAutos,autosOpen,onToggleAutos}){
 const [manual,setManual]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const lock=useRef(false)
 async function task(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e.message||'Não foi possível aplicar o padrão.')}finally{lock.current=false;setBusy(false)}}
 async function reviewRules(){await task(async()=>{const fresh=await callLibrary(user,'list');const effective=effectiveRules(fresh.entries);setManual({...effective,key:fresh.context.key,original:getDoc(),revisions:JSON.stringify(fresh.entries.filter(e=>e.payload?.petition?.general).map(e=>[e.id,e.revision]).sort())})})}
 async function applyManual(){await task(async()=>{const latest=await callLibrary(user,'list');if(latest.context.key!==manual.key||!getDoc().eq(manual.original)||JSON.stringify(latest.entries.filter(e=>e.payload?.petition?.general).map(e=>[e.id,e.revision]).sort())!==manual.revisions)throw Error('Documento ou regras alterados. Revise novamente.');if(!run(applyPetitionRules(effectiveRules(latest.entries).rules)))throw Error('Não foi possível aplicar as regras.');setManual(null)})}

 return <div className="minuta-tool-group minuta-quick-tools">
 <button type="button" title="Aplicar padrão geral" aria-label="Aplicar padrão geral" aria-expanded={!!manual} disabled={disabled||readOnly||busy} onMouseDown={e=>e.preventDefault()} onClick={reviewRules}><Paintbrush size={18} strokeWidth={1.8} aria-hidden="true"/></button>
 {canAccess(user,'jurisprudencia',1)&&<button type="button" title="Pesquisar jurisprudência" aria-label="Pesquisar jurisprudência" aria-expanded={jurisOpen} aria-pressed={jurisOpen} aria-controls={jurisOpen?'minuta-juris-sidebar':undefined} onMouseDown={e=>e.preventDefault()} onClick={onToggleJuris}><Scale size={18} strokeWidth={1.8} aria-hidden="true"/></button>}
 {canReadAutos&&<button type="button" title="Abrir autos ao lado" aria-label="Abrir autos ao lado" aria-expanded={autosOpen} aria-pressed={autosOpen} aria-controls={autosOpen?'minuta-autos-pane':undefined} onMouseDown={e=>e.preventDefault()} onClick={onToggleAutos}><FolderOpen size={18} strokeWidth={1.8} aria-hidden="true"/></button>}
  {manual&&<section className="minuta-layout-panel minuta-insert-panel" role="dialog" aria-label="Confirmar formatação"><strong>Aplicar regras gerais à minuta?</strong><p>O texto jurídico não será reescrito. Títulos classificados podem passar para caixa alta e linhas vazias podem ser adicionadas. É possível desfazer.</p><p>{Object.values(manual.rules).filter(r=>r.enabled).length} regras habilitadas.</p>{manual.guidance.map((g,i)=><p key={i}>{g.text}</p>)}<button className="primary-button minuta-insert-apply" type="button" disabled={busy||disabled||readOnly} onClick={applyManual}>Confirmar formatação</button><button type="button" onClick={()=>setManual(null)}>Cancelar formatação</button></section>}
 {error&&<span role="alert" className="minuta-quick-error">{error}</span>}
 </div>
}
