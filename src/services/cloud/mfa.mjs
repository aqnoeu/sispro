// MFA transport: never persist an incomplete session, recovery secret, OTP or refresh token.
const fail=message=>Object.assign(new Error(message),{status:403})
const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
export async function readMfaStatus(client,token){
 const x=await client.request('/rest/v1/rpc/sispro_mfa_status',{token,method:'POST',body:{}})
 if(typeof x?.required!=='boolean'||typeof x?.aal2!=='boolean')throw fail('Não foi possível verificar a política de segurança.')
 return x
}
// Treat the provider QR only as a local, inert image, never as HTML or a remote URL.
function qrImage(value){
 if(typeof value!=='string'||value.length>1000000)return null
 if(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return value
 if(!value.trimStart().startsWith('<')&&!value.startsWith('data:image/svg+xml;utf-8,'))return null
 const start=value.search(/<svg[\s>]/i), end=value.lastIndexOf('</svg>')
 if(start<0||end<start)return null
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(value.slice(start,end+6))
}
export async function prepareMfa(client,s){
 if(!s||s.expires<=Date.now())throw fail('Sessão expirada.')
 const user=await client.request('/auth/v1/user',{token:s.token})
 if(user?.id!==s.uid||user.is_anonymous)throw fail('Identidade não autorizada.')
 const factors=Array.isArray(user.factors)?user.factors:[]
 let available=factors.filter(f=>f.status==='verified'&&f.factor_type==='totp'&&validId(f.id)).map((f,i)=>({id:f.id,name:'Autenticador '+(i+1)}))
 let secret=null,qr=null
 if(!available.length){
  if(factors.some(f=>f.status==='verified'))throw fail('A conta possui outro tipo de verificação. Solicite suporte.')
  // Only unverified TOTP factors belonging to the current user can be removed.
  for(const f of factors.filter(f=>f.status==='unverified'&&f.factor_type==='totp'&&validId(f.id)))await client.request('/auth/v1/factors/'+f.id,{token:s.token,method:'DELETE'})
  const f=await client.request('/auth/v1/factors',{token:s.token,method:'POST',body:{factor_type:'totp',friendly_name:'Central Inteligente de Processos',issuer:'Central Inteligente de Processos'}})
  if(!validId(f?.id)||typeof f?.totp?.secret!=='string'||!/^[A-Z2-7]+=*$/i.test(f.totp.secret))throw fail('Não foi possível cadastrar o autenticador.')
  available=[{id:f.id,name:'Novo autenticador'}];secret=f.totp.secret;qr=qrImage(f.totp.qr_code)
 }
 client.pendingMfa={token:s.token,uid:s.uid,expires:s.expires,view:{factors:available,secret,qr}}
 return client.pendingMfa.view
}
export async function discardMfa(client){
 const p=client.pendingMfa;client.pendingMfa=null
 if(p)await client.request('/auth/v1/logout?scope=local',{token:p.token,method:'POST'}).catch(()=>{})
}
export async function verifyMfa(client,code,factorId){
 const p=client.pendingMfa
 if(!p||p.expires<=Date.now()){await discardMfa(client);throw fail('Sessão expirada. Entre novamente.')}
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||!p.view.factors.some(f=>f.id===factorId))throw fail('Informe o código de seis dígitos.')
 const path='/auth/v1/factors/'+factorId
 const challenge=await client.request(path+'/challenge',{token:p.token,method:'POST',body:{}})
 if(!validId(challenge?.id)||client.pendingMfa!==p)throw fail('Verificação indisponível.')
 const result=await client.request(path+'/verify',{token:p.token,method:'POST',body:{challenge_id:challenge.id,code}})
 if(client.pendingMfa!==p)throw fail('Verificação cancelada.')
 if(!result?.access_token||!Number.isFinite(result.expires_in)||result.expires_in<=0)throw fail('Sessão de verificação inválida.')
 const token=result.access_token
 try{
  const status=await readMfaStatus(client,token)
  const user=await client.request('/auth/v1/user',{token})
  if(!status.aal2||user?.id!==p.uid||user.is_anonymous||client.pendingMfa!==p)throw fail('Verificação não confirmada.')
  const verified=await client.authorizeSession({token,uid:p.uid,expires:Date.now()+result.expires_in*1000},user)
  client.pendingMfa=null;return verified
 }catch(e){client.pendingMfa=null;client.session=null;client.clearSavedSession();await client.request('/auth/v1/logout?scope=local',{token,method:'POST'}).catch(()=>{});throw e}
}
