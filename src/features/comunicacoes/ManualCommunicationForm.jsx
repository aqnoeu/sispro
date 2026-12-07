import { useState } from 'react'

export const communicationOriginLabel={
 oficio:'Ofício',
 'comunicacao-interna':'Comunicação interna',
 'documento-recebido':'Documento recebido',
}

export function ManualCommunicationForm({institutions,onCancel,onSubmit}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 async function submit(event){
  event.preventDefault()
  if(busy)return
  const form=new FormData(event.currentTarget)
  const entry=Object.fromEntries(['institution','origin','reference','process','type','subject','due','processClass'].map(key=>[key,String(form.get(key)??'').trim()]))
  setBusy(true);setError('')
  try{await onSubmit(entry)}
  catch(e){setError(e.status===409?'Já existe um cadastro com essa referência. Confira os dados informados.':e.message)}
  finally{setBusy(false)}
 }
 return <form className="panel-card comm-form" onSubmit={submit} aria-label="Cadastro manual de comunicação">
  <h2>Cadastro manual</h2>
  <p>Informe o vencimento que consta no documento. O cadastro não cria processo nem realiza ato no tribunal.</p>
  {institutions.length===1?<input type="hidden" name="institution" value={institutions[0].id}/>:<label>Instituição<select aria-label="Instituição" name="institution" required defaultValue=""><option value="">Selecione</option>{institutions.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
  <label>Origem<select aria-label="Origem" name="origin" required defaultValue=""><option value="">Selecione</option>{Object.entries(communicationOriginLabel).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
  <label>Referência do documento<input name="reference" required maxLength={120} placeholder="Ex.: SEMUS · 72/2026" /></label>
  <label>Número do processo<input name="process" required maxLength={25} placeholder="Número exato cadastrado para o procurador" /></label>
  <label>Tipo de comunicação<input name="type" required maxLength={100} placeholder="Ex.: Intimação" /></label>
  <label>Classe processual (opcional)<input name="processClass" maxLength={160} placeholder="Ex.: Execução fiscal" /></label>
  <label>Assunto<input name="subject" required maxLength={300}/></label>
  <label>Vencimento informado<input name="due" type="date" required/></label>
  {error&&<p role="alert">{error}</p>}
  <div className="comm-actions"><button type="button" disabled={busy} className="secondary-button" onClick={onCancel}>Cancelar</button><button type="submit" disabled={busy} className="primary-button">{busy?'Cadastrando…':'Confirmar cadastro'}</button></div>
 </form>
}
