import {useEffect,useRef,useState} from 'react'
import {Network} from 'lucide-react'
import {professionalOperation} from '../../services/local/database.js'
import {COURTS,hasCredential} from '../../utils/judicialVault.mjs'
import {configuration,appendAudit,OPERATIONS,SCENARIOS,ERRORS} from '../../utils/mniSimulation.mjs'
import {simulate222} from '../../utils/mniSimulation222.mjs'
const labels=['Consultar avisos pendentes','Consultar teor de comunicação','Consultar processo','Preparar manifestação']
const scenarioLabels=['Sucesso','Recusa','Falha SOAP','Tempo limite','Resposta inválida']
export function MniSimulation({user,profile}){
 const [court,setCourt]=useState('TJES'),[degree,setDegree]=useState('1'),[op,setOp]=useState(OPERATIONS[0]),[scenario,setScenario]=useState('success')
 const [history,setHistory]=useState([]),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[exists,setExists]=useState(false)
 const mounted=useRef(true)
 const config=configuration(court,degree)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 useEffect(()=>{let v=false;try{if(user.isCloud&&user.profileMode==='standard'&&!user.isDemo)v=hasCredential(globalThis.localStorage,profile.contextKey,court)}catch{/* unavailable */}setExists(v)},[user,profile.contextKey,court])
 async function run(){
  if(busy)return
  setBusy(true);setResult(null)
  try{
   const current=await professionalOperation(user,'read')
   if(!mounted.current)return
   if(current?.contextKey!==profile.contextKey||current?.operationsEnabled!==false){setHistory([]);setResult({code:'context'});return}
   const r=simulate222(current,op,config,scenario)
   setResult(r);setHistory(h=>appendAudit(h,r.event))
  }catch{if(mounted.current){setHistory([]);setResult({code:'context'})}}
  finally{if(mounted.current)setBusy(false)}
 }
 return <div style={{display:'grid',gap:12,maxWidth:680,minWidth:0}}>
  <h3 style={{display:'flex',alignItems:'center',gap:8}}><Network size={20}/> Integração MNI — preparação</h3>
  <p>Referência CNJ 2.2.2. Estruturas WSDL/XSD do pacote recebido verificadas offline em exemplos fictícios. Homologação TJES pendente. Nenhum contato com tribunal, dado real ou credencial judicial será utilizado.</p>
  <label className="form-field">Tribunal MNI<select aria-label="Tribunal MNI" value={court} disabled={busy} onChange={e=>{setCourt(e.target.value);setResult(null)}}>{COURTS.map(c=><option key={c}>{c}</option>)}</select></label>
  <label className="form-field">Grau MNI<select aria-label="Grau MNI" value={degree} disabled={busy} onChange={e=>{setDegree(e.target.value);setResult(null)}}><option value="1">Primeiro grau</option><option value="2">Segundo grau</option></select></label>
  <p>Cofre local: {exists?'credencial cadastrada (não utilizada)':'sem credencial disponível para este tribunal'}. Protocolo: {profile.canProtocol?'autorização preparatória concedida':'não autorizado'}.</p>
  <label className="form-field">Operação MNI<select aria-label="Operação MNI" value={op} disabled={busy} onChange={e=>{setOp(e.target.value);setResult(null)}}>{OPERATIONS.map((o,i)=><option key={o} value={o}>{labels[i]}</option>)}</select></label>
  <label className="form-field">Cenário simulado<select aria-label="Cenário simulado" value={scenario} disabled={busy} onChange={e=>{setScenario(e.target.value);setResult(null)}}>{SCENARIOS.map((s,i)=><option key={s} value={s}>{scenarioLabels[i]}</option>)}</select></label>
  {op===OPERATIONS[3]&&<p>Exemplo estrutural de CDA fictícia exigido pela extensão do XSD recebido; não representa petição comum. Sem assinatura digital, protocolo válido ou encerramento de prazo. A autorização individual é revalidada.</p>}
  <button className="secondary-button" type="button" disabled={busy} onClick={run}>Executar simulação MNI</button>
  {result&&<p role={result.code==='success'?'status':'alert'}>{result.code==='success'?'Simulação concluída. Nenhuma operação judicial real.':ERRORS[result.code]}{result.result?.receipt?' Recibo fictício sem valor jurídico.':''}</p>}
  {!!history.length&&<details><summary>Histórico local da simulação ({history.length})</summary><ol style={{paddingInlineStart:24}}>{history.map((h,i)=><li key={i}>{new Date(h.at).toLocaleTimeString('pt-BR')} · {h.court} · {h.degree}º grau · {labels[OPERATIONS.indexOf(h.operation)]||'Operação'} · {h.status==='success'?'Sucesso simulado':ERRORS[h.status]}</li>)}</ol><button className="secondary-button" type="button" onClick={()=>setHistory([])}>Limpar histórico de simulação</button></details>}
 </div>
}
