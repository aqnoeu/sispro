// Deno packaging shares the tested transport; providers and secret references stay server-side.
import {createEndpoint} from '../../../server/productivity/endpoint.mjs'
const env={
 PRODUCTIVITY_DRIVE_ENABLED:Deno.env.get('PRODUCTIVITY_DRIVE_ENABLED'),
 PRODUCTIVITY_ORIGIN:Deno.env.get('PRODUCTIVITY_ORIGIN'),
 PRODUCTIVITY_SUPABASE_URL:Deno.env.get('SUPABASE_URL'),
 PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY:Deno.env.get('PRODUCTIVITY_SUPABASE_PUBLISHABLE_KEY')||Deno.env.get('SUPABASE_ANON_KEY'),
 SUPABASE_SERVICE_ROLE_KEY:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
 SISPRO_DRIVE_OAUTH_CLIENT_ID:Deno.env.get('SISPRO_DRIVE_OAUTH_CLIENT_ID'),
 SISPRO_DRIVE_OAUTH_CLIENT_SECRET:Deno.env.get('SISPRO_DRIVE_OAUTH_CLIENT_SECRET'),
}
const serve=createEndpoint({env})
Deno.serve(async req=>{
 let body=''
 if(req.method==='POST'&&env.PRODUCTIVITY_DRIVE_ENABLED==='approved'){
  const reader=req.body?.getReader(),chunks:Uint8Array[]=[];let n=0
  try{
   if(reader)for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>180000){await reader.cancel();return Response.json({error:'Dados acima do limite.'},{status:413,headers:{'Cache-Control':'no-store'}})}chunks.push(value)}
  }finally{reader?.releaseLock()}
  const merged=new Uint8Array(n);let p=0;for(const c of chunks){merged.set(c,p);p+=c.length}
  body=new TextDecoder().decode(merged)
 }
 let status=500,reply:Response|undefined
 const headers=new Headers()
 const response={setHeader:(k:string,v:string)=>headers.set(k,v),status(n:number){status=n;return this},json(b:unknown){reply=Response.json(b,{status,headers});return reply}}
 await serve({method:req.method,headers:Object.fromEntries(req.headers),body},response)
 return reply??Response.json({error:'Drive institucional indisponível.'},{status:503,headers:{'Cache-Control':'no-store'}})
})
