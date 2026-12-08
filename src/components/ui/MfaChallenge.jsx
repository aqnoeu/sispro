import {useState} from 'react'
import {useAuth} from '../../contexts/useAuth'
export function MfaChallenge({view}){
 const {finishMfa,cancelMfa}=useAuth()
 const [factor,setFactor]=useState(view.factors[0].id),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await finishMfa(code,factor)}catch(err){setError(err.message)}finally{setCode('');setBusy(false)}}
 return <form className="auth-form" onSubmit={submit}>
 {view.secret?<div className="form-field"><strong>Configure seu autenticador</strong><p>Adicione uma conta por chave de configuração no aplicativo autenticador (TOTP, baseada em tempo). Não compartilhe esta chave.</p><code style={{overflowWrap:'anywhere',userSelect:'all'}}>{view.secret}</code></div>:<p>Abra seu aplicativo autenticador e informe o código atual.</p>}
 {view.factors.length>1&&<label className="form-field">Autenticador<select disabled={busy} value={factor} onChange={e=>setFactor(e.target.value)}>{view.factors.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
 <label className="form-field">Código de seis dígitos<input type="text" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} disabled={busy} onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/></label>
 <button className="primary-button auth-form__submit" disabled={busy||code.length!==6}>{busy?'Verificando…':'Verificar'}</button>
 <button type="button" className="secondary-button" disabled={busy} onClick={()=>void cancelMfa()}>Cancelar e entrar novamente</button>
 {error&&<p className="form-feedback form-feedback--error" role="alert">{error}</p>}
 </form>
}
