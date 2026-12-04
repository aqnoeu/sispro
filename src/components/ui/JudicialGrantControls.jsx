import {useEffect,useState} from 'react'
import {useAuth} from '../../contexts/useAuth'
export function JudicialGrantControls({member,disabled}){
 const {judicialGrants}=useAuth()
 const [state,setState]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 useEffect(()=>{let active=true;judicialGrants(member,'read').then(r=>{if(active)setState(r)}).catch(()=>{if(active)setError('Autorizações judiciais indisponíveis.')});return()=>{active=false}},[member]) // session checked on every RPC
 async function save(){if(!state||busy||disabled)return;setBusy(true);setError('');setMessage('');try{const r=await judicialGrants(member,'save',{contextKey:state.contextKey,revision:state.revision,canSign:state.canSign,canProtocol:state.canProtocol});setState(r);setMessage('Autorizações preparatórias salvas. Operações judiciais continuam bloqueadas.')}catch{setError('Não foi possível salvar as autorizações. Reabra o cadastro e confira o vínculo.')}finally{setBusy(false)}}
 return <fieldset style={{display:'grid',gap:8,border:'1px solid #DDE6EC',borderRadius:8,padding:12}}><legend>Autorizações judiciais</legend><small>Preparação individual. Não autoriza assinatura ou protocolo real nesta etapa.</small>
 {state?<><label className="ceo-check"><input type="checkbox" checked={state.canSign} disabled={disabled||busy||(!state.eligible&&!state.canSign)} onChange={e=>setState({...state,canSign:e.target.checked})}/> Assinatura</label><label className="ceo-check"><input type="checkbox" checked={state.canProtocol} disabled={disabled||busy||(!state.eligible&&!state.canProtocol)} onChange={e=>setState({...state,canProtocol:e.target.checked})}/> Protocolo</label><button type="button" className="ceo-quiet" onClick={save} disabled={disabled||busy}>Salvar autorizações</button></>:!error&&<small>Consultando autorizações…</small>}
 {message&&<small role="status">{message}</small>}{error&&<small role="alert">{error}</small>}</fieldset>
}
