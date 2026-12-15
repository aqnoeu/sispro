import {Buffer} from 'node:buffer'
import {BRAZIL_UFS} from '../src/utils/professionalProfile.mjs'

const source='https://comunicaapi.pje.jus.br/api/v1/comunicacao'
const pageSize=20
const day=86400000
const numberShape=/^\d{1,12}[A-Z]?$/
const oabNumber=value=>Number.isSafeInteger(value)&&value>=0?String(value):typeof value==='string'?value.trim().toUpperCase().replace(/^0+(?=\d)/,''):''
const safeText=(s,max)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):''
function dateValue(input){
 if(typeof input!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(input))return NaN
 const time=Date.parse(input+'T00:00:00Z')
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===input?time:NaN
}
function publishedDay(raw){
 if(typeof raw!=='string')return ''
 const formatted=raw.match(/^(\d{2})\/(\d{2})\/(20\d{2})$/)
 return formatted?formatted.slice(1).reverse().join('-'):raw.slice(0,10)
}
async function boundedJson(response,max){
 if(!response.ok||!response.body||!/^application\/json\b/i.test(response.headers.get('content-type')||'')||Number(response.headers.get('content-length')||0)>max)throw Error()
 const reader=response.body.getReader(),chunks=[]
 let length=0
 try{
  for(;;){const {done,value}=await reader.read();if(done)break
   length+=value.byteLength;if(length>max)throw Error()
   chunks.push(value)
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
 }catch{await reader.cancel().catch(()=>{});throw Error()}
}
function project(payload,from,to,number,uf,page){
 if(!Array.isArray(payload?.items)||payload.items.length>pageSize||!Number.isSafeInteger(payload.count)||payload.count<0||
    (typeof payload.status==='string'&&payload.status!=='success')||
    payload.items.length!==Math.min(pageSize,Math.max(0,payload.count-(page-1)*pageSize)))throw Error()
 const rows=[],seen=new Set()
 for(const row of payload.items){
  const published=publishedDay(row?.datadisponibilizacao),date=dateValue(published)
  const hash=row?.hash
  const cnj=typeof row?.numero_processo==='string'?row.numero_processo.replace(/[.\-]/g,''):''
  if(row?.siglaTribunal!=='TJES'||!(date>=from&&date<=to)||!/^\d{20}$/.test(cnj)||
     typeof hash!=='string'||!/^[A-Za-z0-9_-]{12,128}$/.test(hash)||seen.has(hash)||
     !Array.isArray(row.destinatarioadvogados)||!row.destinatarioadvogados.some(r=>
       oabNumber(r?.advogado?.numero_oab)===number&&r?.advogado?.uf_oab===uf))throw Error()
  seen.add(hash)
  const process=cnj.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6')
  rows.push({hash,process,date:published,
   courtUnit:safeText(row.nomeOrgao,160),kind:safeText(row.tipoComunicacao,70),
   link:source+'/'+hash+'/certidao'})
 }
 return {rows,count:payload.count,page,more:payload.count>page*pageSize,limitReached:page===50&&payload.count>page*pageSize}
}
export function makeDjenHandler({env=process.env,request=fetch}={}){
 return async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const error=(code,message)=>res.status(code).json({error:message})
  if(req.method!=='POST'){res.setHeader('Allow','POST');return error(405,'Método não autorizado.')}
  if(env.DJEN_ENABLED!=='approved'||req.headers.origin!==(env.DJEN_ORIGIN||'https://sispro-eight.vercel.app')||
     req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))return error(403,'Consulta ao DJEN indisponível.')
  const token=req.headers.authorization
  if(typeof token!=='string'||token.length>8192||!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(token))return error(401,'Entre no CIP para consultar o DJEN.')
  let body,from,to
  try{
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw Error()
   const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body)
   if(!raw||Buffer.byteLength(raw)>500)throw Error()
   body=JSON.parse(raw)
   if(!body||!['standard','pgm'].includes(body.mode)||Object.keys(body).length!==4||!Number.isSafeInteger(body.page)||body.page<1||body.page>50)throw Error()
   from=dateValue(body.from);to=dateValue(body.to)
   if(!(to>=from&&to-from<31*day))throw Error()
  }catch{return error(400,'Informe um período de até 31 dias.')}
  const db=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(db||'')||!/^sb_publishable_[\w-]+$/.test(key||''))return error(503,'Consulta ao DJEN indisponível.')
  let profile
  try{
   const r=await request(db+'/rest/v1/rpc/sispro_professional_profile',{method:'POST',headers:{Authorization:token,apikey:key,'Content-Type':'application/json'},
    body:JSON.stringify({mode_arg:body.mode,action_arg:'read',entry_arg:{}}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5500)})
   if([401,403].includes(r.status))return error(403,'Seu perfil não tem acesso a esta consulta.')
   profile=(await boundedJson(r,12000)).profile
  }catch{return error(503,'Não foi possível verificar a OAB no perfil.')}
  const number=oabNumber(profile?.oab),uf=profile?.uf
  if(!numberShape.test(number)||!BRAZIL_UFS.includes(uf))return error(422,'Cadastre o número e a UF da sua OAB no Perfil.')
  try{
   const url=new URL(source)
   url.search=new URLSearchParams({siglaTribunal:'TJES',numeroOab:number,ufOab:uf,dataDisponibilizacaoInicio:body.from,
    dataDisponibilizacaoFim:body.to,pagina:String(body.page),itensPorPagina:String(pageSize)}).toString()
   const r=await request(url,{headers:{Accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(9000)})
   if(r.status===429)return error(503,'O DJEN está limitando consultas. Aguarde antes de tentar novamente.')
   const result=project(await boundedJson(r,2*1024*1024),from,to,number,uf,body.page)
   return res.status(200).json({...result,oab:number,uf})
  }catch{return error(502,'Não foi possível confirmar o resultado no DJEN. Consulte o portal oficial.')}
 }
}
