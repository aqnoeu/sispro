import {useEffect,useState} from 'react'
import {mniPollGrantOperation} from '../../services/local/database.js'

const states={pendingConsent:'Aguardando autorização do titular',active:'Autorização concedida',inactive:'Autorização inativa'}
const empty={owner:'',distributor:'',recipient:''}

export function MniPollAuthorization({user}){
 const [degree,setDegree]=useState('1')
 return <section aria-label="Autorização da busca automática" style={{display:'grid',gap:10,maxWidth:540}}>
  <h3>Autorização da busca automática</h3>
  <p>A direção indica uma conta por grau do TJES. Só o titular dessa conta pode autorizar o uso. A autorização não liga o agendador nem dá ciência de intimações.</p>
  <label className="form-field">Grau da busca automática<select value={degree} onChange={e=>setDegree(e.target.value)}><option value="1">1º grau</option><option value="2">2º grau</option></select></label>
  <Grant key={degree} user={user} degree={degree}/>
 </section>
}

function Grant({user,degree}){
 const [data,setData]=useState(null),[form,setForm]=useState(empty),[error,setError]=useState(''),
  [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0)
 useEffect(()=>{
  let live=true
  Promise.all(['status','options'].map(action=>mniPollGrantOperation(user,action,{degree})))
   .then(([status,options])=>{if(live)setData({status,options})})
   .catch(()=>{if(live)setError('Não foi possível consultar a autorização deste grau.')})
  return()=>{live=false}
 },[user,degree,refresh])
 const status=data?.status,options=data?.options
 const holder=options?.holders.find(row=>row.id===form.owner)
 async function apply(action,event){
  event?.preventDefault()
  if(busy||!data)return
  if(action==='revoke'&&!globalThis.confirm('Revogar a autorização da busca automática neste grau? A conexão pessoal será mantida.'))return
  setBusy(true);setError('');setNotice('')
  try{
   const input=action==='nominate'?{...form,degree,revision:holder?.revision}:{degree,grant:status?.grant,revision:status?.revision}
   const result=await mniPollGrantOperation(user,action,input)
   if(!(action==='nominate'?result?.pendingConsent:action==='consent'?result?.consented:result?.revoked))throw Error()
   setForm(empty);setNotice(action==='nominate'?'Indicação salva. Falta o titular autorizar.':action==='consent'?'Autorização registrada. Nenhuma consulta foi feita.':'Autorização revogada.')
  }catch{setError('Não foi possível concluir. Confira os dados e o estado atualizado antes de tentar novamente.')}
  finally{setData(null);setRefresh(n=>n+1);setBusy(false)}
 }
 const field=e=>setForm({...form,[e.target.name]:e.target.value})
 return <>
  {error&&<p role="alert">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!data&&!error&&<p role="status">Consultando autorização…</p>}
  {data&&!status&&<p>Nenhuma indicação disponível para este perfil neste grau.</p>}
  {status&&<>
   <p role="status">{states[status.state]||'Estado indisponível'}</p>
   <p>Conta: {status.holderName||'Titular'} · Fila de: {status.distributorName||'Distribuidor'} · Destinatário no tribunal: {status.recipient}</p>
   {status.lastResult&&<p>Última tentativa: {status.lastResult==='ok'?'concluída':'nova tentativa pendente'}</p>}
   {status.role==='holder'&&status.state==='pendingConsent'&&<button type="button" className="primary-button" disabled={busy} onClick={()=>apply('consent')}>Autorizar busca de avisos</button>}
   <button type="button" className="secondary-button" disabled={busy} onClick={()=>apply('revoke')}>{status.state==='pendingConsent'?'Cancelar indicação':'Revogar autorização'}</button>
  </>}
  {!status&&options&&(options.holders.length>0&&options.distributors.length>0?
   <form onSubmit={e=>apply('nominate',e)} style={{display:'grid',gap:10}}>
    <label className="form-field">Titular da credencial<select required disabled={busy} name="owner" value={form.owner} onChange={field}><option value="">Selecione</option>{options.holders.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label className="form-field">Distribuidor dos avisos<select required disabled={busy} name="distributor" value={form.distributor} onChange={field}><option value="">Selecione</option>{options.distributors.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    <label className="form-field">CNPJ do destinatário autorizado no PJe<input required disabled={busy} name="recipient" value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value.toUpperCase().replace(/[.\/\-\s]/g,'')})} maxLength={18} pattern="[0-9A-Z]{14}"/></label>
    <button className="primary-button" disabled={busy||!holder}>Indicar conta</button>
   </form>:<p>É preciso ter uma conexão pessoal verificada neste grau e um distribuidor ativo.</p>)}
 </>
}
