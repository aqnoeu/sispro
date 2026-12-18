import {useEffect,useState,useRef} from 'react'
import {UserRound} from 'lucide-react'
import {professionalOperation} from '../../services/local/database.js'
import {BRAZIL_UFS,normalizeProfessional,signatureLines} from '../../utils/professionalProfile.mjs'
const empty={name:'',position:'',oab:'',uf:'',autoSignature:false}
const fields=[['name','Nome para assinatura',160],['position','Cargo profissional',120],['oab','Número OAB',20]]
export function ProfessionalProfile({user}){
 const [state,setState]=useState(null),[form,setForm]=useState(empty),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const alive=useRef(true)
 useEffect(()=>{let active=true;alive.current=true;professionalOperation(user,'read').then(r=>{if(active){setState(r);setForm({...empty,...r.profile})}}).catch(()=>{if(active)setError('Perfil profissional indisponível. Nenhuma alteração foi efetuada.')});return()=>{active=false;alive.current=false}},[user])
 async function save(e){e.preventDefault();setBusy(true);setError('');setNotice('');try{const profile=normalizeProfessional(form),r=await professionalOperation(user,'save',{contextKey:state.contextKey,revision:state.revision,profile});if(alive.current){setState(r);setForm({...empty,...r.profile});setNotice('Perfil salvo. A assinatura será aplicada somente às novas minutas.')}}catch(e){if(alive.current)setError(e.message)}finally{if(alive.current)setBusy(false)}}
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
  </>:!error&&<p role="status">Carregando perfil profissional…</p>}
 </section>
}
