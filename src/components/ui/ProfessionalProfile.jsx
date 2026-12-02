import {useEffect,useState,useRef,lazy,Suspense} from 'react'
const MniSimulation=lazy(()=>import('./MniSimulation.jsx').then(m=>({default:m.MniSimulation})))
import {UserRound,LockKeyhole,ShieldCheck,KeyRound} from 'lucide-react'
import {professionalOperation} from '../../services/local/database.js'
import {BRAZIL_UFS,normalizeProfessional,signatureLines} from '../../utils/professionalProfile.mjs'
import {COURTS,hasCredential,sealCredential,removeCredential} from '../../utils/judicialVault.mjs'
const empty={name:'',position:'',oab:'',uf:'',autoSignature:false}
const fields=[['name','Nome para assinatura',160],['position','Cargo profissional',120],['oab','Número OAB',20]]
export function ProfessionalProfile({user}){
 const [state,setState]=useState(null),[form,setForm]=useState(empty),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const [court,setCourt]=useState('TJES'),[stored,setStored]=useState(false),[certificate,setCertificate]=useState(''),[vaultBusy,setVaultBusy]=useState(false)
 const [showMni,setShowMni]=useState(false)
 const login=useRef(null),password=useRef(null),pass=useRef(null),confirm=useRef(null),alive=useRef(true)
 const real=user.isCloud&&user.profileMode==='standard'&&!user.isDemo
 useEffect(()=>{let active=true;alive.current=true;professionalOperation(user,'read').then(r=>{if(active){setState(r);setForm({...empty,...r.profile})}}).catch(()=>{if(active)setError('Perfil profissional indisponível. Nenhuma alteração foi efetuada.')});return()=>{active=false;alive.current=false}},[user])
 useEffect(()=>{if(!state||!real)return;try{setStored(hasCredential(globalThis.localStorage,state.contextKey,court));setCertificate(globalThis.localStorage.getItem('sispro-cert-type:'+state.contextKey)||'')}catch{setError('Armazenamento seguro indisponível neste dispositivo.')}},[state,real,court])
 async function save(e){e.preventDefault();setBusy(true);setError('');setNotice('');try{const profile=normalizeProfessional(form),r=await professionalOperation(user,'save',{contextKey:state.contextKey,revision:state.revision,profile});if(alive.current){setState(r);setForm({...empty,...r.profile});setNotice('Perfil salvo. A assinatura será aplicada somente às novas minutas.')}}catch(e){if(alive.current)setError(e.message)}finally{if(alive.current)setBusy(false)}}
 function clearSecrets(){for(const r of [login,password,pass,confirm])if(r.current)r.current.value=''}
 async function saveCredential(e){e.preventDefault();if(!real||!state||vaultBusy)return;setError('');setNotice('');setVaultBusy(true);try{
  const secret=pass.current.value
  if(secret!==confirm.current.value)throw Error('As frases secretas não coincidem.')
  const current=await professionalOperation(user,'read')
  if(!alive.current||current.contextKey!==state.contextKey)throw Error('Contexto alterado. Reabra o perfil.')
  const sealed=await sealCredential(state.contextKey,court,login.current.value,password.current.value,secret)
  clearSecrets()
  if(!alive.current)throw Error('Sessão encerrada.')
  const verified=await professionalOperation(user,'read')
  if(!alive.current||verified.contextKey!==state.contextKey)throw Error('Contexto alterado.')
  globalThis.localStorage.setItem('sispro-judicial-v1:'+encodeURIComponent(state.contextKey)+':'+court,sealed)
  if(alive.current){setStored(true);setNotice('Credencial criptografada neste dispositivo. Não foi consultado o tribunal.')}
 }catch{if(alive.current)setError('Não foi possível salvar. Confira os campos, a frase secreta e a sessão.')}finally{clearSecrets();if(alive.current)setVaultBusy(false)}}
 function erase(){if(!real||!state||!globalThis.confirm('Excluir a credencial criptografada deste tribunal neste dispositivo?'))return;try{removeCredential(globalThis.localStorage,state.contextKey,court);setStored(false);setNotice('Credencial local excluída.')}catch{setError('Não foi possível excluir a credencial.')}}
 function chooseCertificate(v){if(!state||!real||!['','A1','A3'].includes(v))return;try{globalThis.localStorage.setItem('sispro-cert-type:'+state.contextKey,v);setCertificate(v);setNotice('Preferência de certificado salva. Nenhuma chave importada.')}catch{setError('Não foi possível salvar a preferência.')}}
 let lines=[];try{lines=signatureLines(form)}catch{/* invalid input not previewed */}
 return <section className="panel-card" style={{padding:24,display:'grid',gap:18}}>
  <h3 style={{display:'flex',alignItems:'center',gap:8}}><UserRound size={20}/> Perfil profissional</h3>
  <p>Identificação para as peças. O cargo textual não altera seu cargo institucional nem suas permissões.</p>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {state?<><form onSubmit={save} style={{display:'grid',gap:12,maxWidth:620}}>
   {fields.map(([key,label,max])=><label className="form-field" key={key}>{label}<input value={form[key]} maxLength={max} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}
   <label className="form-field">UF da OAB<select aria-label="UF da OAB" value={form.uf} onChange={e=>setForm({...form,uf:e.target.value})}><option value="">Não informada</option>{BRAZIL_UFS.map(uf=><option key={uf}>{uf}</option>)}</select></label>
   <label className="appearance-switch"><input type="checkbox" checked={form.autoSignature} onChange={e=>setForm({...form,autoSignature:e.target.checked})}/> Inserir assinatura textual nas novas minutas</label>
   {!!lines.length&&<div className="profile-card" style={{textAlign:'center',whiteSpace:'pre-line'}}>{lines.join('\n')}</div>}
   <button className="primary-button" disabled={busy}>Salvar perfil profissional</button>
  </form>
  <hr/>
  <h3 style={{display:'flex',alignItems:'center',gap:8}}><ShieldCheck size={20}/> Autorizações judiciais</h3>
  <p>Assinatura: {state.canSign?'Concedida (inativa)':'Não concedida'} · Protocolo: {state.canProtocol?'Concedida (inativa)':'Não concedido'}. Operações reais bloqueadas até homologação.</p>
  <h3 style={{display:'flex',alignItems:'center',gap:8}}><LockKeyhole size={20}/> Credenciais por tribunal</h3>
  {real?<><p>O cofre é local e criptografado com frase secreta independente. Não sincroniza entre dispositivos; sem recuperação da frase. Não use a senha de acesso ao sistema como frase secreta. Nenhuma credencial será enviada ao tribunal nesta etapa.</p>
   <label className="form-field">Tribunal<select aria-label="Tribunal" disabled={vaultBusy} value={court} onChange={e=>{clearSecrets();setCourt(e.target.value);setNotice('')}}>{COURTS.map(c=><option key={c}>{c}</option>)}</select></label>
   <p role="status">{stored?'Credencial criptografada cadastrada neste dispositivo.':'Nenhuma credencial cadastrada neste dispositivo.'}</p>
   <form onSubmit={saveCredential} autoComplete="off" style={{display:'grid',gap:12,maxWidth:480}}>
    <label className="form-field">Usuário judicial<input ref={login} autoComplete="off" required maxLength={256} disabled={vaultBusy}/></label>
    <label className="form-field">Senha judicial<input ref={password} type="password" autoComplete="off" required maxLength={512} disabled={vaultBusy}/></label>
    <label className="form-field">Frase secreta do cofre<input ref={pass} type="password" autoComplete="new-password" minLength={14} maxLength={256} required disabled={vaultBusy}/></label>
    <label className="form-field">Confirmar frase secreta<input ref={confirm} type="password" autoComplete="new-password" minLength={14} maxLength={256} required disabled={vaultBusy}/></label>
    <button className="primary-button" disabled={vaultBusy}>{stored?'Substituir credencial':'Salvar credencial criptografada'}</button>
    {stored&&<button className="secondary-button" type="button" onClick={erase} disabled={vaultBusy}>Excluir credencial local</button>}
   </form>
   <h3 style={{display:'flex',alignItems:'center',gap:8}}><KeyRound size={20}/> Certificado digital</h3>
   <label className="form-field">Tipo de certificado previsto<select aria-label="Tipo de certificado previsto" value={certificate} onChange={e=>chooseCertificate(e.target.value)}><option value="">Não selecionado</option><option value="A1">A1 — arquivo</option><option value="A3">A3 — dispositivo ou token</option></select></label>
   <p>Seleção preparatória. Importação de chave, PIN e assinatura criptográfica permanecem indisponíveis.</p>
  </>:<p>Credenciais judiciais e certificados indisponíveis neste ambiente de teste ou local.</p>}
   <hr/>
   <button className="secondary-button" type="button" aria-expanded={showMni} onClick={()=>setShowMni(v=>!v)}>{showMni?'Fechar preparação MNI':'Abrir preparação MNI'}</button>
   {showMni&&<Suspense fallback={<p role="status">Carregando preparação MNI…</p>}><MniSimulation key={state.contextKey} user={user} profile={state}/></Suspense>}
  </>:!error&&<p role="status">Carregando perfil profissional…</p>}
 </section>
}
