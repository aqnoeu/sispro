import {useEffect,useState} from 'react'
import {useAuth} from '../../contexts/useAuth'
export function MfaPolicyControls({scope,name}){
 const {mfaEnabled,mfaPolicy,beginMfa}=useAuth()
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{if(!mfaEnabled)return;let live=true;setData(null);setError('');mfaPolicy().then(x=>{if(live)setData(x)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[mfaEnabled,scope])
 if(!mfaEnabled)return null
 const required=scope==='administration'?data?.administration:data?.institutions?.[scope]??false
 async function toggle(){if(!data||busy)return;setBusy(true);setError('');try{
  if(!data.aal2){await beginMfa();return}
  if(!globalThis.confirm((required?'Desativar':'Exigir')+' autenticação em duas etapas para '+(name||'a administração geral')+'?'))return
  setData(await mfaPolicy('set',scope,!required))
 }catch(e){setError(e.message)}finally{setBusy(false)}}
 return <section className="ceo-surface" aria-label="Política de autenticação multifator"><h3>Autenticação em duas etapas</h3><p>{name||'Administração geral'} · {data?(required?'Obrigatória':'Não exigida'):'Consultando política…'}</p><p>Defina a exigência para este ambiente. Contas com mais de um vínculo seguem a regra mais restritiva. A alteração da política exige a confirmação do próprio CEO.</p><button type="button" className="secondary-button" disabled={!data||busy} onClick={toggle}>{data?.aal2?(required?'Desativar exigência':'Exigir MFA'):'Confirmar identidade para alterar'}</button>{error&&<p role="alert" className="form-feedback form-feedback--error">{error}</p>}</section>
}
