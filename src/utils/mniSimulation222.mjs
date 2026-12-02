// Fixed test fixtures only. No endpoint, real data, credential or network transport.
import {configuration,authorize,SCENARIOS,ERRORS} from './mniSimulation.mjs'
import {OPS,SOAP,SERVICE,TYPES,request222,response222} from './mniContract222.mjs'
import {COURTS} from './judicialVault.mjs'
const fail=code=>Object.assign(Error(ERRORS[code]),{code})
export function parse222(xml,op,Parser=globalThis.DOMParser){
 if(!OPS.includes(op)||typeof xml!=='string'||xml.length>65536||/<!|<\?/.test(xml)||!Parser)throw fail('malformed')
 let doc;try{doc=new Parser().parseFromString(xml,'application/xml')}catch{throw fail('malformed')}
 const root=doc.documentElement,children=el=>Array.from(el.children)
 const match=(el,ns,name)=>el?.namespaceURI===ns&&el.localName===name
 const clean=el=>Array.from(el.childNodes).every(n=>n.nodeType===1||(n.nodeType===3&&!n.textContent.trim()))
 if(!match(root,SOAP,'Envelope')||doc.getElementsByTagName('parsererror').length||!clean(root)||children(root).length!==1)throw fail('malformed')
 const body=children(root)[0]
 if(!match(body,SOAP,'Body')||!clean(body)||children(body).length!==1)throw fail('malformed')
 const r=children(body)[0]
 if(match(r,SOAP,'Fault'))throw fail('fault')
 if(!match(r,SERVICE,op+'Resposta')||!clean(r))throw fail('malformed')
 const nodes=children(r)
 const value=(i,name)=>{const e=nodes[i];if(!match(e,TYPES,name)||e.children.length||e.attributes.length)throw fail('malformed');return e.textContent}
 const status=value(0,'sucesso')
 if(!['true','false'].includes(status))throw fail('malformed')
 const ok=status==='true'
 if(value(1,'mensagem')!==(ok?'SIMULADO':'RECUSADO'))throw fail('malformed')
 const delivery=op===OPS[3]
 if(nodes.length!==(delivery?(ok?5:4):2))throw fail('malformed')
 if(delivery&&(value(2,'protocoloRecebimento')!=='SIMULADO-SEM-VALOR'||value(3,'dataOperacao')!=='20000101000000'||ok&&value(4,'recibo')!=='RklDVElDSU8='))throw fail('malformed')
 if(!ok)throw fail('refused')
 return {ok:true,simulated:true,receipt:delivery?'SIMULADO-SEM-VALOR':null}
}
export function simulate222(profile,op,config,scenario='success',Parser=globalThis.DOMParser){
 let code='success',result=null
 try{
  authorize(profile,op)
  const expected=configuration(config?.court,config?.degree)
  if(Object.keys(expected).some(k=>config[k]!==expected[k])||!SCENARIOS.includes(scenario))throw fail('blocked')
  const request=request222(op)
  if(!request.includes(SERVICE))throw fail('contract')
  if(scenario==='timeout')throw fail('timeout')
  const xml=scenario==='malformed'?'<invalid>':scenario==='fault'?'<s:Envelope xmlns:s="'+SOAP+'"><s:Body><s:Fault><faultcode>s:Server</faultcode><faultstring>SIMULADO</faultstring></s:Fault></s:Body></s:Envelope>':response222(op,scenario==='success')
  result=parse222(xml,op,Parser)
 }catch(e){code=Object.hasOwn(ERRORS,e?.code)?e.code:'internal'}
 return {result,code,event:{at:new Date().toISOString(),operation:OPS.includes(op)?op:'unknown',court:COURTS.includes(config?.court)?config.court:'unknown',degree:['1','2'].includes(config?.degree)?config.degree:'unknown',status:code,mode:'simulation'}}
}
