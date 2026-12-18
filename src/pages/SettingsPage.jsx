import { useState } from 'react'
import { PanelTop, Tags, Cloud, FileText, Landmark } from 'lucide-react'
import { useAuth } from '../contexts/useAuth'
import { TribunalSettings } from '../components/ui/TribunalSettings.jsx'
import { PetitionSettings } from '../components/editor/PetitionSettings'
import { canAccess,canOpenRoute } from '../utils/mechanicAccess.js'
import { DriveSettings } from '../components/ui/DriveSettings'
import { LabelManager } from '../components/ui/Labels'
import { CATEGORIES } from '../utils/labels'
import { useAppearance } from '../components/layout/AppearanceContext'
import { PageHeader } from '../components/ui/PageHeader'
export function SettingsPage() {
 const {currentUser}=useAuth()
 const [tab,setTab]=useState('navigation')
 const tabs=[['navigation','Barra de tarefas',PanelTop],['labels','Etiquetas',Tags],['drive','Google Drive',Cloud],...(canOpenRoute(currentUser,'/minutas')?[['petition','Estilo das peças',FileText]]:[]),['courts','Tribunais',Landmark]]
 const { appearance, update } = useAppearance()
 return <div className="page-stack"><PageHeader eyebrow="Configurações" title="Configurações" description="Personalize seu ambiente de trabalho e gerencie integrações." />
 <nav className="settings-tabs panel-card" aria-label="Abas de configurações">{tabs.map(([id,name,Icon])=><button key={id} type="button" aria-pressed={tab===id} className={tab===id?'primary-button':'secondary-button'} onClick={()=>setTab(id)}><Icon size={18}/> {name}</button>)}</nav>
 {tab==='navigation'&&
 <section className="panel-card appearance-panel"><h3>Navegação</h3><p>Altere a posição do menu sem reiniciar o sistema.</p>
 <fieldset><legend>Posição do menu</legend><div className="appearance-options">
 <label className="appearance-option"><input type="radio" name="menu" checked={appearance.menu==='side'} onChange={()=>update({menu:'side'})}/><span><strong>Menu lateral</strong><small>Ícones com descrições e opção de expansão.</small></span></label>
 <label className="appearance-option"><input type="radio" name="menu" checked={appearance.menu==='top'} onChange={()=>update({menu:'top'})}/><span><strong>Menu superior</strong><small>Navegação horizontal acima da área de trabalho.</small></span></label></div></fieldset>
 <label className="appearance-switch"><input type="checkbox" checked={!appearance.expanded} disabled={appearance.menu==='top'} onChange={e=>update({expanded:!e.target.checked})}/><span>Menu lateral compacto (somente ícones)</span></label>
 <label className="appearance-switch"><input type="checkbox" checked={appearance.motion} onChange={e=>update({motion:e.target.checked})}/><span>Animações e transições suaves</span></label>
 <p className="appearance-note" role="status">Preferências aplicadas imediatamente e salvas neste dispositivo.</p></section>}{tab==='labels'&&<><section className="panel-card appearance-panel"><h3>Exibição de etiquetas</h3><p>Ocultar uma categoria não altera os registros.</p><label className="appearance-switch"><input type="checkbox" checked disabled/>Andamento das intimações</label>{Object.entries(CATEGORIES).map(([k,v])=><label key={k} className="appearance-switch"><input type="checkbox" checked={appearance.labelVisibility?.[k]!==false} onChange={e=>update({labelVisibility:{...appearance.labelVisibility,[k]:e.target.checked}})}/>{v}</label>)}</section>{canAccess(currentUser,'processos',3)&&<LabelManager/>}</>}{tab==='drive'&&<DriveSettings/>}{tab==='petition'&&canOpenRoute(currentUser,'/minutas')&&<PetitionSettings key={currentUser.uid+':'+currentUser.profileMode} user={currentUser}/>}{tab==='courts'&&<TribunalSettings key={[currentUser.uid,currentUser.profileMode,currentUser.sectorId,currentUser.role].join(':')} user={currentUser}/>}</div>
}
