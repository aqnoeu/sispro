// Web same-origin proxy; production OAuth/Vault secrets stay in the existing Supabase project.
export default async function productivityProxy(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const origin=process.env.PRODUCTIVITY_ORIGIN||'https://sispro-eight.vercel.app'
 try{
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Método não autorizado.'})}
  if(process.env.PRODUCTIVITY_DRIVE_ENABLED!=='approved'||req.headers.origin!==origin||
     req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))
   return res.status(403).json({error:'Produtividade indisponível.'})
  const url=process.env.PRODUCTIVITY_SUPABASE_URL||process.env.VITE_SUPABASE_URL
  const key=process.env.PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY||process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url||'')||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key||''))throw Error()
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return res.status(415).json({error:'Dados inválidos.'})
  const token=req.headers.authorization
  if(typeof token!=='string'||token.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return res.status(401).json({error:'Sessão não autorizada.'})
  const body=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString('utf8'):JSON.stringify(req.body)
  if(!body||Buffer.byteLength(body)>180000)return res.status(413).json({error:'Dados inválidos ou acima do limite.'})
  const up=await fetch(url+'/functions/v1/sispro-drive-institucional',{method:'POST',headers:{Authorization:token,apikey:key,Origin:origin,'Content-Type':'application/json'},
   body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(28000)})
  const payload=await up.json()
  const code=[200,400,401,403,405,409,413,415,429,503].includes(up.status)?up.status:503
  if(code!==up.status)throw Error()
  return res.status(code).json(payload)
 }catch{return res.status(503).json({error:'O Drive institucional não está disponível.'})}
}
