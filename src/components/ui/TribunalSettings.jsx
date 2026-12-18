import {useEffect,useRef,useState} from 'react'
import {Mail,FileText} from 'lucide-react'
import {professionalOperation} from '../../services/local/database.js'
import {COURTS,hasCredential,removeCredential,sealCredential} from '../../utils/judicialVault.mjs'
import {ProfessionalPjeConnection} from './ProfessionalPjeConnection.jsx'
import {MniPollAuthorization} from './MniPollAuthorization.jsx'
import {TribunalRow} from './TribunalRow.jsx'

const degrees=['1','2']
const isReal=user=>user.isCloud&&user.profileMode==='standard'&&!user.isDemo
// The existing unqualified court records are kept intact. These new records
// are strictly local, separate from the server-side communications vault.
const petitionScope=(contextKey,degree)=>JSON.stringify(['peticionamento',contextKey,degree])

export function TribunalSettings({user}){
 const real=isReal(user),enabled=Boolean(real&&import.meta.env.VITE_MNI_VAULT_ENABLED==='approved')
 const [state,setState]=useState(null),[error,setError]=useState('')
 useEffect(()=>{
  if(!real)return
  let active=true
  professionalOperation(user,'read').then(r=>{if(active)setState(r)}).catch(()=>{if(active)setError('Não foi possível consultar os dados profissionais.')})
  return()=>{active=false}
 },[user,real])
 return <section className="panel-card tribunal-settings">
  <header><h3>Conexões com os tribunais</h3><p>Gerencie separadamente suas credenciais de comunicações e peticionamento.</p></header>
  {!real&&<p className="appearance-note">Credenciais judiciais e certificados indisponíveis neste ambiente de teste ou local. Entre com uma conta institucional para configurar.</p>}
  {real&&!enabled&&<p className="appearance-note">A conexão de comunicações ainda não está habilitada neste ambiente.</p>}
  {error&&<p role="alert">{error}</p>}
  <section aria-label="Comunicações" className="tribunal-group">
   <h4><Mail size={18}/> Comunicações</h4>
   {degrees.map(degree=><ProfessionalPjeConnection key={degree} user={user} degree={degree} enabled={enabled&&Boolean(state)}/>)}
  </section>
  <section aria-label="Peticionamento" className="tribunal-group">
   <h4><FileText size={18}/> Peticionamento</h4>
   {degrees.map(degree=><PetitionCredential key={state?.contextKey+':'+degree} user={user} state={state} degree={degree} enabled={Boolean(real&&state)}/>)}
   <p className="tribunal-note">Cadastro preparatório no cofre local. Envio de peças e assinatura digital ainda não habilitados.</p>
  </section>
  {state&&real&&<details className="tribunal-extra"><summary>Cofre local anterior e certificado digital</summary>
   <LegacyVault key={state.contextKey} user={user} state={state}/>
  </details>}
  {state&&real&&enabled&&import.meta.env.VITE_MNI_POLL_AUTH_ENABLED==='approved'&&<div className="tribunal-extra"><MniPollAuthorization key={state.contextKey} user={user}/></div>}
 </section>
}

function useLocalVault(scope,court){
 const [stored,setStored]=useState(false),[error,setError]=useState('')
 useEffect(()=>{
  try{setStored(Boolean(scope&&hasCredential(globalThis.localStorage,scope,court)));setError('')}
  catch{setError('Armazenamento seguro indisponível neste dispositivo.')}
 },[scope,court])
 return {stored,setStored,error,setError}
}

function PetitionCredential({user,state,degree,enabled}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false)
 const scope=state?petitionScope(state.contextKey,degree):null
 const vault=useLocalVault(scope,'TJES')
 return <TribunalRow degree={degree} purpose="Peticionamento" status={!enabled?'Indisponível':vault.error?'Estado indisponível':vault.stored?'Salvo no dispositivo':'Não configurado'} open={open} disabled={!enabled||busy} onToggle={()=>setOpen(v=>!v)}>
  <div className="tribunal-form"><p>Credencial exclusiva deste grau, criptografada neste dispositivo. Não testa conexão nem permite protocolar.</p>
   {enabled&&<LocalCredentialForm user={user} state={state} scope={scope} court="TJES" vault={vault} busy={busy} setBusy={setBusy}/>}
  </div>
 </TribunalRow>
}

function LegacyVault({user,state}){
 const [court,setCourt]=useState('TJES'),[busy,setBusy]=useState(false),[certificate,setCertificate]=useState(''),[notice,setNotice]=useState('')
 const scope=state.contextKey
 const vault=useLocalVault(scope,court)
 useEffect(()=>{try{setCertificate(globalThis.localStorage.getItem('sispro-cert-type:'+scope)||'')}catch{setNotice('Armazenamento indisponível.')}},[scope])
 function chooseCertificate(v){
  if(!['','A1','A3'].includes(v))return
  try{globalThis.localStorage.setItem('sispro-cert-type:'+scope,v);setCertificate(v);setNotice('Preferência de certificado salva. Nenhuma chave importada.')}
  catch{setNotice('Não foi possível salvar a preferência.')}
 }
 return <div className="tribunal-form">
  <p>Credenciais cadastradas anteriormente, sem distinção de grau, permanecem aqui. Não são migradas para o cofre de comunicações ou peticionamento.</p>
  <label className="form-field">Tribunal<select aria-label="Tribunal" disabled={busy} value={court} onChange={e=>setCourt(e.target.value)}>{COURTS.map(c=><option key={c}>{c}</option>)}</select></label>
  <LocalCredentialForm key={court} user={user} state={state} scope={scope} court={court} vault={vault} busy={busy} setBusy={setBusy}/>
  <h4>Certificado digital</h4>
  <label className="form-field">Tipo de certificado previsto<select aria-label="Tipo de certificado previsto" value={certificate} onChange={e=>chooseCertificate(e.target.value)}><option value="">Não selecionado</option><option value="A1">A1 — arquivo</option><option value="A3">A3 — dispositivo ou token</option></select></label>
  <p>Seleção preparatória. Importação de chave, PIN e assinatura criptográfica permanecem indisponíveis.</p>
  <p>Assinatura: {state.canSign?'Concedida (inativa)':'Não concedida'} · Protocolo: {state.canProtocol?'Concedida (inativa)':'Não concedido'}. Operações reais bloqueadas até homologação.</p>
  {notice&&<p role="status">{notice}</p>}
 </div>
}

function LocalCredentialForm({user,state,scope,court,vault,busy,setBusy}){
 const [notice,setNotice]=useState('')
 const login=useRef(null),password=useRef(null),pass=useRef(null),confirm=useRef(null),alive=useRef(true)
 const {stored,setStored,error,setError}=vault
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 function clear(){for(const r of [login,password,pass,confirm])if(r.current)r.current.value=''}
 async function save(e){
  e.preventDefault()
  if(!isReal(user)||busy)return
  setError('');setNotice('');setBusy(true)
  try{
   const secret=pass.current.value
   if(secret!==confirm.current.value)throw Error()
   const current=await professionalOperation(user,'read')
   if(!alive.current||current.contextKey!==state.contextKey)throw Error()
   const sealed=await sealCredential(scope,court,login.current.value,password.current.value,secret)
   clear()
   if(!alive.current)throw Error()
   const verified=await professionalOperation(user,'read')
   if(!alive.current||verified.contextKey!==state.contextKey)throw Error()
   globalThis.localStorage.setItem('sispro-judicial-v1:'+encodeURIComponent(scope)+':'+court,sealed)
   setStored(true);setNotice('Credencial criptografada neste dispositivo. Não foi consultado o tribunal.')
  }catch{if(alive.current)setError('Não foi possível salvar. Confira os campos, a frase secreta e a sessão.')}
  finally{clear();if(alive.current)setBusy(false)}
 }
 function erase(){
  if(!isReal(user)||busy||!globalThis.confirm('Excluir esta credencial criptografada neste dispositivo?'))return
  try{removeCredential(globalThis.localStorage,scope,court);setStored(false);setNotice('Credencial local excluída.')}
  catch{setError('Não foi possível excluir a credencial.')}
 }
 return <>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <p role="status">{stored?'Credencial criptografada cadastrada neste dispositivo.':'Nenhuma credencial cadastrada neste dispositivo.'}</p>
  <p>Use uma frase secreta independente, diferente da senha do CIP e do tribunal. O cofre não sincroniza entre dispositivos nem permite recuperar a frase.</p>
  <form onSubmit={save} autoComplete="off">
   <label className="form-field">Usuário judicial<input ref={login} autoComplete="off" required maxLength={256} disabled={busy}/></label>
   <label className="form-field">Senha judicial<input ref={password} type="password" autoComplete="off" required maxLength={512} disabled={busy}/></label>
   <label className="form-field">Frase secreta do cofre<input ref={pass} type="password" autoComplete="new-password" minLength={14} maxLength={256} required disabled={busy}/></label>
   <label className="form-field">Confirmar frase secreta<input ref={confirm} type="password" autoComplete="new-password" minLength={14} maxLength={256} required disabled={busy}/></label>
   <div className="tribunal-actions"><button className="primary-button" disabled={busy}>{stored?'Substituir credencial':'Salvar credencial criptografada'}</button>
   {stored&&<button className="secondary-button" type="button" onClick={erase} disabled={busy}>Excluir credencial local</button>}</div>
  </form>
 </>
}
