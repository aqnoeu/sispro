import {useEffect,useRef,useState} from 'react'
import {mniConnectionOperation} from '../../services/local/database.js'
import {TribunalRow} from './TribunalRow.jsx'

// One independent instance (and revision) per degree. No secret is persisted in the browser.
export function ProfessionalPjeConnection({user,degree,enabled}){
 const [state,setState]=useState(null),[open,setOpen]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const login=useRef(null),password=useRef(null),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 useEffect(()=>{
  if(!enabled)return
  let active=true
  mniConnectionOperation(user,'status',{degree}).then(result=>{if(active)setState(result)})
   .catch(()=>{if(active)setError('Não foi possível consultar o estado da conexão.')})
  return()=>{active=false}
 },[user,degree,enabled])
 function clear(){if(login.current)login.current.value='';if(password.current)password.current.value=''}
 async function apply(action,e){
  e?.preventDefault()
  if(busy||!state||!enabled)return
  if(action==='revoke'&&!globalThis.confirm('Revogar esta conexão no CIP? A senha no PJe não será alterada.'))return
  const input={degree,revision:state.revision}
  if(action==='connect'){input.login=login.current.value;input.password=password.current.value}
  clear();setError('');setNotice('');setBusy(true)
  try{
   const result=await mniConnectionOperation(user,action,input)
   if(!alive.current)return
   setState(result)
   setNotice(action==='revoke'?'Conexão revogada no CIP.':'Conexão verificada. Nenhuma ciência foi solicitada.')
  }catch(e){if(alive.current)setError(e.message)}finally{
   delete input.login;delete input.password
   if(alive.current)setBusy(false)
  }
 }
 const status=!enabled?'Indisponível':!state?(error?'Estado indisponível':'Consultando…'):state.connected?'Conectado':'Não conectado'
 return <TribunalRow degree={degree} purpose="Comunicações" status={status} connected={Boolean(state?.connected)} open={open} disabled={!enabled||busy} onToggle={()=>{clear();setOpen(v=>!v);setNotice('')}}>
  <section aria-label={`Conectar ao PJe · ${degree}º grau`} className="tribunal-form">
   <p>Verifica a lista de avisos. Não importa avisos, não abre os autos e não dá ciência.</p>
   {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
   {!state&&!error&&<p role="status">Consultando estado da conexão…</p>}
   {state&&<>
    {state.connected&&<p role="status">Última verificação em {new Date(state.verifiedAt).toLocaleString('pt-BR')}</p>}
    <form onSubmit={e=>apply('connect',e)} autoComplete="off">
     <label className="form-field">Documento ou ID do consultante<input ref={login} autoComplete="off" required maxLength={256} disabled={busy}/></label>
     <label className="form-field">Senha do tribunal<input ref={password} type="password" autoComplete="off" required maxLength={512} disabled={busy}/></label>
     <div className="tribunal-actions"><button className="primary-button" disabled={busy}>{state.connected?'Atualizar conexão':'Conectar ao PJe'}</button>
     {state.connected&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>apply('revoke')}>Revogar conexão</button>}</div>
    </form>
   </>}
  </section>
 </TribunalRow>
}
