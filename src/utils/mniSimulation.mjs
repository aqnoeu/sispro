// Etapa 4: intentionally non-interoperable test namespace. No network transport.
import {COURTS,judicialOperationsEnabled} from './judicialVault.mjs'
export const SOAP='http://schemas.xmlsoap.org/soap/envelope/'
export const NS='urn:sispro:mni:simulado:2.2.2'
export const OPERATIONS=Object.freeze(['consultarAvisosPendentes','consultarTeorComunicacao','consultarProcesso','entregarManifestacaoProcessual'])
export const SCENARIOS=Object.freeze(['success','refused','fault','timeout','malformed'])
export const ERRORS=Object.freeze({blocked:'Operações reais bloqueadas.',permission:'Autorização individual de protocolo não concedida.',context:'Contexto profissional indisponível ou alterado.',contract:'Contrato simulado inválido.',refused:'Operação simulada recusada.',fault:'Falha SOAP simulada.',timeout:'Tempo limite simulado.',malformed:'Resposta SOAP simulada inválida.',internal:'Falha interna da simulação.'})
const fail=code=>Object.assign(Error(ERRORS[code]||ERRORS.internal),{code})
const checkOperation=op=>{if(!OPERATIONS.includes(op))throw fail('contract')}
export function configuration(court,degree){
 if(!COURTS.includes(court)||!['1','2'].includes(degree))throw fail('contract')
 return Object.freeze({court,degree,version:'2.2.2',mode:'simulation',endpoint:'urn:sispro:mni:simulado:'+court+':'+degree,officialValidated:false,operationsEnabled:false})
}
export function authorize(profile,op){
 checkOperation(op)
 if(judicialOperationsEnabled()||profile?.operationsEnabled!==false)throw fail('blocked')
 if(typeof profile.contextKey!=='string'||!profile.contextKey||profile.contextKey.length>512)throw fail('context')
 if(op==='entregarManifestacaoProcessual'&&profile.canProtocol!==true)throw fail('permission')
}
const escapeXML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))
const tag=(name,value)=>'<m:'+name+'>'+escapeXML(value)+'</m:'+name+'>'
const envelope=body=>'<s:Envelope xmlns:s="'+SOAP+'" xmlns:m="'+NS+'"><s:Body>'+body+'</s:Body></s:Envelope>'
const payload=(name,children)=>'<m:'+name+'>'+children+'</m:'+name+'>'
export function requestXML(op,config){
 checkOperation(op)
 const expected=configuration(config?.court,config?.degree)
 if(config?.endpoint!==expected.endpoint||config?.mode!=='simulation'||config?.operationsEnabled!==false||config?.officialValidated!==false||config?.version!==expected.version)throw fail('blocked')
 // Fixed fictional identifiers only; no caller-controlled process/document/secret.
 let fields=tag('idConsultante','FIXTURE-ONLY')+tag('senhaConsultante','FIXTURE-NOT-A-CREDENTIAL')
 if(op==='consultarTeorComunicacao')fields+=tag('idComunicacao','SIMULADO-001')
 if(op==='consultarProcesso'||op==='entregarManifestacaoProcessual')fields+=tag('numeroProcesso','SIMULADO-001')
 if(op==='entregarManifestacaoProcessual')fields+=tag('documento','RklDVElDSU8=')
 return envelope(payload(op,fields))
}
export function responseXML(op,scenario='success'){
 checkOperation(op)
 if(!SCENARIOS.includes(scenario))throw fail('contract')
 if(scenario==='timeout')throw fail('timeout')
 if(scenario==='malformed')return '<invalid>'
 if(scenario==='fault')return envelope('<s:Fault><faultcode>s:Server</faultcode><faultstring>SIMULADO</faultstring></s:Fault>')
 const ok=scenario==='success'
 return envelope(payload(op+'Resposta',tag('sucesso',ok?'true':'false')+(ok&&op==='entregarManifestacaoProcessual'?tag('protocolo','SIMULADO-SEM-VALOR'):'')))
}
export function parseResponse(xml,op,Parser=globalThis.DOMParser){
 checkOperation(op)
 if(typeof xml!=='string'||xml.length>65536||/<!|<\?/.test(xml)||!Parser)throw fail('malformed')
 let doc;try{doc=new Parser().parseFromString(xml,'application/xml')}catch{throw fail('malformed')}
 const root=doc.documentElement
 const match=(el,ns,name)=>el?.namespaceURI===ns&&el.localName===name
 const children=el=>Array.from(el.children)
 const noMixed=el=>Array.from(el.childNodes).every(n=>n.nodeType===1||(n.nodeType===3&&!n.textContent.trim()))
 if(!match(root,SOAP,'Envelope')||doc.getElementsByTagName('parsererror').length||!noMixed(root)||children(root).length!==1)throw fail('malformed')
 const body=children(root)[0]
 if(!match(body,SOAP,'Body')||!noMixed(body)||children(body).length!==1)throw fail('malformed')
 const result=children(body)[0]
 if(match(result,SOAP,'Fault'))throw fail('fault')
 if(!match(result,NS,op+'Resposta')||!noMixed(result))throw fail('malformed')
 const nodes=children(result),success=nodes[0]
 if(!match(success,NS,'sucesso')||success.children.length||!['true','false'].includes(success.textContent))throw fail('malformed')
 const ok=success.textContent==='true',receipt=ok&&op==='entregarManifestacaoProcessual'
 if(nodes.length!==(receipt?2:1)||receipt&&(!match(nodes[1],NS,'protocolo')||nodes[1].children.length||nodes[1].textContent!=='SIMULADO-SEM-VALOR'))throw fail('malformed')
 if(!ok)throw fail('refused')
 return {ok:true,simulated:true,receipt:receipt?'SIMULADO-SEM-VALOR':null}
}
export function simulate(profile,op,config,scenario='success',Parser=globalThis.DOMParser){
 let code='success',result=null
 try{
  authorize(profile,op)
  const request=requestXML(op,config)
  // The fixture transport is in-process; no fetch, URL, real credential or real process argument.
  if(!request.includes(NS))throw fail('contract')
  result=parseResponse(responseXML(op,scenario),op,Parser)
 }catch(e){code=Object.hasOwn(ERRORS,e?.code)?e.code:'internal'}
 // Only bounded fixed metadata; never raw XML, exception strings, name, identity or process data.
 return {result,code,event:{at:new Date().toISOString(),operation:OPERATIONS.includes(op)?op:'unknown',court:COURTS.includes(config?.court)?config.court:'unknown',degree:['1','2'].includes(config?.degree)?config.degree:'unknown',status:code,mode:'simulation'}}
}
export function appendAudit(history,event){return [...history.slice(-19),event]}
