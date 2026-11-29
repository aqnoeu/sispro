
import {useState} from 'react'
import {DEFAULT_OPENINGS,DEFAULT_BEFORE,GENERIC_OPENING,normalizePiece} from '../../utils/petitionOpening.mjs'
export function PetitionOpeningControls({value={},upstream={},onChange}){
 const [name,setName]=useState('Contestação'),[newName,setNewName]=useState('')
 const pieces={...DEFAULT_OPENINGS,...upstream.pieces,...value.pieces},key=normalizePiece(name),own=value.pieces?.[key],selected=pieces[key]||{...GENERIC_OPENING,label:name}
 function scalar(k,v){const next={...value};if(v.trim())next[k]=v;else delete next[k];onChange(next)}
 function patch(k,v){onChange({...value,pieces:{...value.pieces,[key]:{...selected,...own,label:name,[k]:v}}})}
 function inherit(){const next={...value.pieces};delete next[key];onChange({...value,pieces:next})}
 function add(){const label=newName.trim(),k=normalizePiece(label);if(!k||['__proto__','constructor','prototype'].includes(k))return;setName(Object.hasOwn(pieces,k)?pieces[k].label:label);setNewName('');if(!Object.hasOwn(pieces,k))onChange({...value,pieces:{...value.pieces,[k]:{...GENERIC_OPENING,label}}})}
 return <div className="petition-opening-settings">
 <p>As aberturas próprias substituem as herdadas por tipo de peça. As referências do CPC são sugestões para o procedimento civil comum: confira o rito aplicável. Nenhum dado do processo é inferido a partir da comarca.</p>
 <div className="petition-form-grid">
 <label>Ente representado<input aria-label="Ente representado" maxLength={500} value={value.entity||''} placeholder={upstream.entity||'Herdar ou preencher na minuta'} onChange={e=>scalar('entity',e.target.value)}/></label>
 <label>Representação judicial<input aria-label="Representação judicial" maxLength={500} value={value.representation||''} placeholder={upstream.representation||'Automática conforme o ente'} onChange={e=>scalar('representation',e.target.value)}/></label>
 </div>
 <label>Endereçamento personalizado (opcional)<input aria-label="Endereçamento personalizado" maxLength={500} value={value.address||''} placeholder={upstream.address||'Automático conforme órgão judicial'} onChange={e=>scalar('address',e.target.value)}/></label>
 <div className="petition-form-grid"><label>Tipo de peça<select aria-label="Tipo de peça da abertura" value={name} onChange={e=>setName(e.target.value)}>{Object.values(pieces).map(t=><option key={normalizePiece(t.label)} value={t.label}>{t.label}</option>)}</select></label>
 <label>Novo tipo de peça<input aria-label="Novo tipo de peça" maxLength={120} value={newName} onChange={e=>setNewName(e.target.value)}/></label><button type="button" className="secondary-button" disabled={!newName.trim()} onClick={add}>Adicionar tipo</button></div>
 <small>{own?'Estrutura própria neste nível':'Estrutura herdada ou padrão do sistema'}</small>
 <label>Fundamento legal<input aria-label="Fundamento legal padrão" maxLength={500} value={selected.basis} onChange={e=>patch('basis',e.target.value)}/></label>
 <label>Texto anterior ao título<textarea aria-label="Texto anterior ao título" rows={4} maxLength={1800} value={selected.before||DEFAULT_BEFORE} onChange={e=>patch('before',e.target.value)}/></label>
 <div className="petition-opening-title">{name.toLocaleUpperCase('pt-BR')}</div>
 <label>Texto posterior ao título<textarea aria-label="Texto posterior ao título" rows={4} maxLength={1800} value={selected.after} onChange={e=>patch('after',e.target.value)}/></label>
 <small>Variáveis disponíveis: {'{{ente_representado}}, {{representacao}}, {{fundamento}}, {{parte}}, {{processo}}, {{id_decisao}}, {{id_documento}}, {{orgao}}, {{enderecamento}}, {{peca}}'}. O fundamento inclui a expressão “com fundamento no”.</small>
 <button type="button" className="secondary-button" disabled={!own} onClick={inherit}>Restaurar abertura herdada</button>
 </div>
}
