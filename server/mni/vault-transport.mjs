import { Buffer } from 'node:buffer'
const MAX_XML=1024*1024
export async function boundedMniXml(response){
 if(!response.ok||!response.body||Number(response.headers.get('content-length')||0)>MAX_XML)throw Error()
 const reader=response.body.getReader(),chunks=[];let length=0
 try{for(;;){const {done,value}=await reader.read();if(done)break
  length+=value.length;if(length>MAX_XML)throw Error();chunks.push(value)
 }}catch{await reader.cancel().catch(()=>{});throw Error()}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
}
export function mniEndpointFor(env,institution,degree){
 const entries=JSON.parse(env.MNI_VAULT_ENDPOINTS||'[]')
 if(!Array.isArray(entries)||entries.length>128)throw Error()
 const matching=entries.filter(e=>e?.institution===institution&&e.court==='TJES'&&e.degree===degree)
 if(matching.length!==1||typeof matching[0].endpoint!=='string')throw Error()
 const u=new URL(matching[0].endpoint)
 if(u.protocol!=='https:'||!u.hostname.endsWith('.tjes.jus.br')||u.username||u.password||u.port||u.hash||u.search)throw Error()
 return u.href
}
