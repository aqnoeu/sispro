import { useState } from 'react'
import { useAuth } from '../../contexts/useAuth'
import { readSimulation, simulationDate } from './tribunal-simulado.mjs'
import { communicationsFixture } from './fixture'
import { ComunicacoesPage } from './ComunicacoesPage'

export function TribunalSimuladoFixture(){
 const {currentUser}=useAuth()
 const [file,setFile]=useState(null),[entries,setEntries]=useState([]),[dates,setDates]=useState({}),[error,setError]=useState(''),[status,setStatus]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false)
 const session=currentUser.communicationSession
 async function inspect(e){
  e.preventDefault();if(!file||busy)return
  setBusy(true);setError('');setStatus('');setEntries([]);setDates({})
  try{
   if(file.size>4*1024*1024)throw Error('O arquivo excede o limite de 4 MB do piloto.')
   const input=readSimulation(await file.text())
   setEntries(input);if(!input.length)setStatus('O arquivo não contém intimações pendentes.')
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }
 async function enqueue(){
  if(!entries.length||busy)return
  setBusy(true);setError('');setStatus('')
  try{
   const rows=entries.map(x=>({...x,due:simulationDate(dates[x.reference]||'')}))
   const {added}=await communicationsFixture.importSimulation(session,rows)
   setStatus(added ? added+' comunicação(ões) de teste adicionada(s) à fila.' : 'Essas intimações já estão na fila de teste.')
   setRevision(i=>i+1)
  }catch(e){setError(e.message)}
  finally{setBusy(false)}
 }
 return <>
  {currentUser.communicationRole==='distributor'&&<section className="panel-card comm-form" aria-label="Importação do Tribunal Simulado (somente teste)">
   <h2>Tribunal Simulado · teste local</h2>
   <p>Carregue o JSON de intimações fictícias. O simulador não fornece vencimento. Você pode informar uma data de teste por intimação; o Sispro não calcula nem registra ciência.</p>
   <form onSubmit={inspect}><label>Arquivo JSON do Tribunal Simulado<input type="file" accept=".json,application/json" onChange={e=>{setFile(e.currentTarget.files[0]||null);setEntries([]);setDates({});setError('');setStatus('')}}/></label> <button type="submit" className="secondary-button" disabled={!file||busy}>Conferir arquivo</button></form>
   {!!entries.length&&<><ul>{entries.map((row,i)=><li key={row.reference}><strong>{row.process}</strong> · {row.subject}<label>Vencimento de teste ({i+1})<input type="date" value={dates[row.reference]||''} onChange={e=>setDates(prev=>({...prev,[row.reference]:e.target.value}))}/></label></li>)}</ul><button type="button" className="primary-button" onClick={enqueue} disabled={busy}>Adicionar à fila de teste</button></>}
   {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
  </section>}
  <ComunicacoesPage key={revision}/>
 </>
}
