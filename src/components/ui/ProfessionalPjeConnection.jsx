import {useEffect,useRef,useState} from 'react'
import {mniConnectionOperation} from '../../services/local/database.js'

export function ProfessionalPjeConnection({user}){
 const [degree,setDegree]=useState('1'),[state,setState]=useState(null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const login=useRef(null),password=useRef(null),alive=useRef(true)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 useEffect(()=>{
  let active=true
  mniConnectionOperation(user,'status',{degree}).then(result=>{if(active)setState(result)})
   .catch(()=>{if(active)setError('A conexão ao PJe não está disponível para este perfil.')})
  return()=>{active=false}
 },[user,degree])
 function clear(){if(login.current)login.current.value='';if(password.current)password.current.value=''}
 async function apply(action,e){
  e?.preventDefault()
  if(busy||!state)return
  if(action==='revoke'&&!globalThis.confirm('Revogar esta conexão no Sispro? A senha no PJe não será alterada.'))return
  const input={degree,revision:state.revision}
  if(action==='connect'){input.login=login.current.value;input.password=password.current.value}
  clear();setError('');setNotice('');setBusy(true)
  try{
   const result=await mniConnectionOperation(user,action,input)
   if(!alive.current)return
   setState(result)
   setNotice(action==='revoke'?'Conexão revogada no Sispro.':'Conexão verificada. Nenhuma ciência foi solicitada.')
  }catch(e){if(alive.current)setError(e.message)}finally{
   delete input.login;delete input.password
   if(alive.current)setBusy(false)
  }
 }
 return <section aria-label="Conectar ao PJe" style={{display:'grid',gap:10,maxWidth:540}}>
  <h3>Conectar ao PJe</h3>
  <p>O Sispro verifica sua conta consultando só a lista de avisos do TJES. Não importa avisos, não abre os autos e não dá ciência nesta verificação.</p>
  <label className="form-field">Grau do PJe<select value={degree} disabled={busy} onChange={e=>{
   clear();setState(null);setNotice('');setError('');setDegree(e.target.value)
  }}><option value="1">1º grau</option><option value="2">2º grau</option></select></label>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!state&&!error&&<p role="status">Consultando estado da conexão…</p>}
  {state&&<>
   <p role="status">{state.connected?'Conectado · última verificação em '+new Date(state.verifiedAt).toLocaleString('pt-BR'):'Não conectado'}</p>
   <form onSubmit={e=>apply('connect',e)} autoComplete="off" style={{display:'grid',gap:10}}>
    <label className="form-field">Usuário do PJe<input ref={login} autoComplete="off" required maxLength={256} disabled={busy}/></label>
    <label className="form-field">Senha do PJe<input ref={password} type="password" autoComplete="off" required maxLength={512} disabled={busy}/></label>
    <button className="primary-button" disabled={busy}>{state.connected?'Atualizar conexão':'Conectar ao PJe'}</button>
    {state.connected&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>apply('revoke')}>Revogar conexão</button>}
   </form>
  </>}
 </section>
}
