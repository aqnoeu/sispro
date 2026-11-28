import {buildSearchURL,searchTJES} from '../electron/tjes.mjs'
const AUTH_ORIGIN='https://ntvxipvivhhjaebnnvcq.supabase.co'
export function createHandler({fetcher=globalThis.fetch,search=searchTJES,key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY,now=Date.now}={}){
 const requests=new Map()
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  const send=(status,payload)=>res.status(status).json(payload)
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(405,{error:'Método não permitido.'})}
  const auth=req.headers.authorization
  if(typeof auth!=='string'||!/^Bearer [A-Za-z0-9_.-]{20,8192}$/.test(auth))return send(401,{error:'Entre novamente no Sispro.'})
  let params=req.body
  try{
   if(typeof params==='string'){if(params.length>2048)throw Error();params=JSON.parse(params)}
   if(!params||typeof params!=='object'||Array.isArray(params)||typeof params.query!=='string'||Object.keys(params).some(k=>!['core','query','page'].includes(k)))throw Error()
   buildSearchURL(params)
  }catch{return send(400,{error:'Parâmetros de pesquisa inválidos.'})}
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||''))return send(503,{error:'Serviço de autenticação não configurado.'})
  let uid
  try{
   const opts={headers:{apikey:key,Authorization:auth,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)}
   const u=await fetcher(AUTH_ORIGIN+'/auth/v1/user',opts)
   if(!u.ok)return send(u.status===401||u.status===403?401:503,{error:'Não foi possível validar a sessão do Sispro.'})
   const user=await u.json()
   if(user.is_anonymous||!/^[-a-f0-9]{36}$/i.test(user.id||''))return send(403,{error:'Conta não autorizada.'})
   uid=user.id
   const p=await fetcher(AUTH_ORIGIN+'/rest/v1/sispro_profiles?select=user_id,active,role&user_id=eq.'+encodeURIComponent(uid),opts)
   if(!p.ok)return send(p.status===401||p.status===403?403:503,{error:'Não foi possível verificar a conta do Sispro.'})
   const profiles=await p.json()
   if(!profiles.some(v=>v.user_id===uid&&v.active===true&&['user','admin'].includes(v.role)))return send(403,{error:'Conta não autorizada.'})
  }catch{return send(503,{error:'Não foi possível verificar a sessão do Sispro.'})}
  const t=now()
  for(const [id,entry] of requests)if(t-entry.start>=60000)requests.delete(id)
  if(requests.size>=5000&&!requests.has(uid))return send(429,{error:'Serviço ocupado. Tente novamente em instantes.'})
  const entry=requests.get(uid)||{start:t,count:0,active:false}
  if(entry.active||entry.count>=8)return send(429,{error:'Limite de consultas atingido. Tente novamente em instantes.'})
  entry.active=true;entry.count++;requests.set(uid,entry)
  try{
   const result=await search(params)
   if(Buffer.byteLength(JSON.stringify(result),'utf8')>3500000)return send(502,{error:'Resposta muito extensa do tribunal. Refine os termos da pesquisa.'})
   return send(200,result)
  }catch(e){
   const http=/HTTP (\d{3})/.exec(e?.message||'')?.[1]
   if(http==='403'||http==='401'||http==='429')return send(502,{error:'O TJES recusou a consulta (HTTP '+http+'). Utilize o portal oficial.'})
   return send(502,{error:http?'O TJES retornou HTTP '+http+'.':'O servidor Sispro não recebeu uma resposta válida do TJES. Consulte o portal oficial.'})
  }finally{entry.active=false}
 }
}
