
import {useState,useRef} from 'react'
import {FileUp,FileDown,Printer,FileText} from 'lucide-react'
import {importDocx,exportDocx} from '../../utils/minutaDocx.mjs'
import {downloadBytes,outputName,exportPdf,printMinuta} from '../../utils/minutaOutput.mjs'
export function MinutaFileTools({disabled,readOnly,getDoc,replaceDoc,sheet,zoom,page,name}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[pending,setPending]=useState(null)
 const input=useRef(null),working=useRef(false)
 async function task(fn){if(working.current)return;working.current=true;setBusy(true);setError('');try{await fn()}catch(e){setError(e.message||'Falha na operação de arquivo.')}finally{working.current=false;setBusy(false)}}
 async function read(e){const file=e.target.files?.[0];e.target.value='';if(!file)return;setPending(null);await task(async()=>{if(!/\.docx$/i.test(file.name))throw Error('Selecione um arquivo DOCX.');if(file.size>12*1024*1024)throw Error('DOCX acima de 12 MB.');const original=getDoc();const result=await importDocx(await file.arrayBuffer());setPending({...result,original,name:file.name})})}
 const button=(Icon,label,fn,locked=false)=><button type="button" className="minuta-insert-command" disabled={busy||disabled||locked} onClick={fn}><Icon size={18}/>{label}</button>
 return <div className="minuta-toolbar minuta-insert-toolbar" role="toolbar" aria-label="Arquivos do documento">
  <div className="minuta-tool-group">{button(FileUp,'Importar DOCX',()=>input.current.click(),readOnly)}<input ref={input} type="file" hidden accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" aria-label="Selecionar arquivo DOCX" onChange={read} disabled={readOnly||disabled}/>{button(FileDown,'Exportar DOCX',()=>task(()=>downloadBytes(exportDocx(getDoc()),outputName(name,'docx'),'application/vnd.openxmlformats-officedocument.wordprocessingml.document')))}{button(FileText,'Gerar PDF',()=>task(async()=>downloadBytes(await exportPdf(sheet.current,zoom,page),outputName(name,'pdf'),'application/pdf')))}{button(Printer,'Imprimir / PDF pesquisável',()=>task(()=>printMinuta(sheet.current,zoom,page)))}</div>
  <small className="minuta-file-hint">Processamento local. PDF direto em imagem; impressão usa texto nativo.</small>
  {busy&&<span role="status">Processando arquivo…</span>}{error&&<span role="alert">{error}</span>}
  {pending&&<section className="minuta-layout-panel minuta-insert-panel" role="dialog" aria-label="Confirmar importação DOCX"><strong>{pending.name}</strong><p>Substituir o conteúdo e as configurações da minuta aberta? A alteração só será gravada ao salvar e pode ser desfeita.</p>{pending.warnings.length>0&&<><strong>Adaptações na importação</strong><ul>{pending.warnings.map(x=><li key={x}>{x}</li>)}</ul></>}<button type="button" className="primary-button minuta-insert-apply" disabled={readOnly||disabled} onClick={()=>{if(!getDoc().eq(pending.original)){setPending(null);setError('A minuta mudou durante a importação. Importe novamente.');return}if(replaceDoc(pending.doc))setPending(null);else setError('Não foi possível substituir a minuta.')}}>Confirmar substituição</button><button type="button" className="secondary-button minuta-insert-apply" onClick={()=>setPending(null)}>Cancelar importação</button></section>}
 </div>
}
