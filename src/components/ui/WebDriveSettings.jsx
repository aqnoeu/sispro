import { useEffect,useRef,useState } from 'react'
import { Cloud,Info,Link2,RefreshCw,Unlink } from 'lucide-react'
import { useAuth } from '../../contexts/useAuth'
export function WebDriveSettings(){
 const {currentUser}=useAuth()
 return currentUser?.isCloud&&['standard','pgm'].includes(currentUser.profileMode)
  ? <InstitutionDriveSettings key={currentUser.uid+':'+currentUser.profileMode}/>
  : <section className="panel-card drive-settings"><h3>Google Drive</h3><p>Acesse o perfil da procuradoria para gerenciar a conexão.</p></section>
}
function InstitutionDriveSettings(){
 const {productivityRequest}=useAuth()
 const request=useRef(productivityRequest)
 useEffect(()=>{request.current=productivityRequest},[productivityRequest])
 const [status,setStatus]=useState(null),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const handle=useRef(null)
 function close(){
  const p=handle.current
  if(!p)return
  handle.current=null
  clearTimeout(p.timer);p.channel.close();try{p.popup.close()}catch{/* no-op */}
 }
 useEffect(()=>{
  let live=true
  request.current?.({action:'drive-status'}).then(result=>{if(live)setStatus(result)}).catch(()=>{})
  return()=>{live=false;close()}
 },[])
 async function connect(){
  if(!globalThis.BroadcastChannel){setError('Abra o Sispro em um navegador compatível com a janela de autorização.');return}
  const popup=window.open('about:blank','_blank','popup,width=600,height=720')
  if(!popup){setError('Permita a abertura da janela de autorização.');return}
  popup.opener=null;setBusy(true);setError('');setNotice('')
  try{
   const response=await request.current({action:'drive-start'})
   const url=new URL(response.url)
   if(url.origin!=='https://accounts.google.com'||!/^[a-f0-9]{64}$/.test(response.state))throw Error('Autorização Google inválida.')
   const channel=new BroadcastChannel('sispro-drive-'+response.state)
   const timer=setTimeout(()=>{close();setBusy(false);setError('A autorização expirou.')},600000)
   handle.current={popup,channel,timer}
   channel.onmessage=async e=>{
    if(e.data?.state!==response.state)return
    close()
    try{
     if(!e.data.code||e.data.error)throw Error('O Google não concluiu a autorização.')
     setStatus(await request.current({action:'drive-complete',state:response.state,code:e.data.code}))
     setNotice('Conta institucional autorizada.')
    }catch(err){
     setError(err.message)
     try{setStatus(await request.current({action:'drive-status'}))}catch{/* access revoked */}
    }finally{setBusy(false)}
   }
   popup.location.href=url.href
  }catch(e){close();popup.close();setError(e.message);setBusy(false)}
 }
 async function verify(){
  setBusy(true);setNotice('');setError('')
  try{setStatus(await request.current({action:'drive-check'}));setNotice('Conexão institucional confirmada.')}
  catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function disconnect(){
  if(!window.confirm('Desvincular o Drive desta procuradoria no Sispro? Nenhum arquivo será apagado.'))return
  setBusy(true);setNotice('');setError('')
  try{setStatus(await request.current({action:'drive-disconnect'}));setNotice('O Drive foi desvinculado desta procuradoria. Os arquivos foram preservados.')}
  catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <section className="panel-card drive-settings drive-web">
  <h3 className="process-icon-text"><Cloud size={21}/> Google Drive</h3>
  {!status?<p>O Google Drive institucional é gerenciado pelo Procurador-Geral.</p>:<>
   <p>Autorize a conta Google já usada pela procuradoria. Os autos e lançamentos de Produtividade usam o Drive da própria procuradoria.</p>
   <div className="drive-state"><Info size={18}/>{status.connected?'Conta institucional autorizada: '+status.account:status.recoverable?'Autorização recebida. Verifique a pasta no Drive.':status.configured?'Conta institucional ainda não vinculada':'Cliente OAuth institucional indisponível no servidor'}</div>
   <div className="drive-actions">
    {!status.connected&&!status.recoverable&&status.configured&&<button className="primary-button" type="button" disabled={busy} onClick={connect}><Link2 size={17}/> Conectar conta institucional</button>}
    {(status.connected||status.recoverable)&&<button className="primary-button" type="button" disabled={busy} onClick={verify}><RefreshCw size={17}/> Verificar conexão</button>}
    {(status.connected||status.recoverable)&&<button className="secondary-button" type="button" disabled={busy} onClick={disconnect}><Unlink size={17}/> Desvincular Drive</button>}
    {busy&&handle.current&&<button className="secondary-button" type="button" onClick={()=>{close();setBusy(false)}}>Cancelar autorização</button>}
   </div>
   {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </>}
 </section>
}
