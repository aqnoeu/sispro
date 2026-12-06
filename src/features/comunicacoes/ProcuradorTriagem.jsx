import { useEffect, useRef, useState } from 'react'

const processDigits=value=>String(value??'').replace(/\D/g,'')

export function ProcuradorTriagem({ row, institution, service, session }) {
 const controller=useRef(null)
 const [state,setState]=useState(null)
 const [file,setFile]=useState(null)
 const [confirmed,setConfirmed]=useState(false)
 useEffect(()=>()=>controller.current?.abort(),[])
 function changeFile(e){
  controller.current?.abort()
  setFile(e.target.files?.[0]??null);setConfirmed(false);setState(null)
 }
 async function analyze(){
  if(!file||(row&&!confirmed))return
  controller.current?.abort()
  const request=new AbortController();controller.current=request
  const update=next=>{if(!request.signal.aborted)setState(next)}
  update({kind:'waiting',message:'Conferindo os procuradores autorizados…'})
  try{
   const registry=await (row?service('triage',{id:row.id,revision:row.revision},session):service('triage-roster',{institution},session))
   if(registry?.institutionId!==(row?.institution??institution)||!Array.isArray(registry.procuradores))throw new Error('Invalid roster')
   if(!registry.procuradores.length){update({kind:'empty',message:'Nenhum procurador elegível tem nome e OAB no cadastro desta instituição.'});return}
   if(request.signal.aborted)return
   const [{extrairAtuacaoProcuradorPdf},{rankProcuradores}]=await Promise.all([import('./procurador-pdf.mjs'),import('./procurador-triagem.mjs')])
   const {documents,diagnostics}=await extrairAtuacaoProcuradorPdf(file,{signal:request.signal,onProgress:(done,total)=>update({kind:'waiting',message:'Lendo páginas: '+done+' / '+total+'…'})})
   if(request.signal.aborted)return
   if(row&&diagnostics?.processNumber&&processDigits(diagnostics.processNumber)!==processDigits(row.process)){
    update({kind:'error',message:'O número de processo identificado no PDF é diferente da comunicação. Nenhum resultado foi utilizado.'});return
   }
   const result=rankProcuradores({institutionId:registry.institutionId,documents,procuradores:registry.procuradores,processo:row?.process})
   update({kind:'result',result,diagnostics})
  }catch{
   update({kind:'error',message:'Não foi possível analisar este PDF ou consultar o cadastro.'+(row?' Você ainda pode encaminhar manualmente.':'')})
  }
 }
 const waiting=state?.kind==='waiting'
 const found=state?.kind==='result'?state.result:null
 const diagnostics=state?.diagnostics
 const partial=diagnostics?.limiteAtingido||diagnostics?.paginasSemTexto>0||diagnostics?.paginasPuladas>0
 return <section className="comm-triage" aria-label="Triagem dos autos">
  <h3>Quem atuou no processo</h3>
  <p>Leia o PDF dos autos neste navegador para conferir as peças assinadas. O arquivo não é enviado nem salvo. {row?'A escolha continua sendo sua.':'Esta análise não distribui comunicações.'}</p>
  <label>PDF dos autos<input type="file" accept="application/pdf,.pdf" onChange={changeFile}/></label>
  {row&&file&&<label className="comm-triage-check"><input type="checkbox" checked={confirmed} disabled={waiting} onChange={e=>{setConfirmed(e.target.checked);setState(null)}}/> Confirmei que o PDF é do processo {row.process}.</label>}
  <div className="comm-actions"><button className="secondary-button" type="button" disabled={!file||(Boolean(row)&&!confirmed)||waiting} onClick={analyze}>Analisar PDF</button>
  {waiting&&<button className="secondary-button" type="button" onClick={()=>{controller.current?.abort();setState(null)}}>Cancelar análise</button>}</div>
  {state?.message&&<p role={state.kind==='error'?'alert':'status'}>{state.message}</p>}
  {found&&<div aria-live="polite">
   {!diagnostics?.processNumber&&<p>O PDF não confirmou o número do processo. {row?'A leitura depende da sua conferência.':'Confira os dados nos autos.'}</p>}
   {partial&&<p>Leitura parcial: nem todas as páginas puderam ser analisadas. Confira a contagem nos autos.</p>}
   {row&&found.sugestao&&!partial?<p><strong>Sugestão para conferência:</strong> {found.sugestao.nome}. Nenhum destinatário foi selecionado.</p>:row?<p>Sem indicação de destinatário. Confira as peças e escolha manualmente.</p>:null}
   <p>{found.pecasAnalisadas} peça(s) analisada(s){found.pendencias?.length>0?' · '+found.pendencias.length+' ocorrência(s) sem confirmação':''}.</p>
   {found.procuradores.length>0&&<ul>{found.procuradores.map(p=><li key={p.id}><details><summary><strong>{p.nome}</strong> · OAB/{p.uf} {p.oab} · {p.total} peça(s)</summary>
    <ul>{p.ocorrencias.map(o=><li key={o.documentoId}>Peça {o.documentoId}{o.pagina?' · página '+o.pagina:''}{o.data?' · '+o.data.split('-').reverse().join('/'):''} · {o.vinculo==='nome-corroborado'?'Nome corroborado':'OAB conferida'}</li>)}</ul>
   </details></li>)}</ul>}
  </div>}
 </section>
}
