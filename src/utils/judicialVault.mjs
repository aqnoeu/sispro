// Credentials never leave the device. Independent passphrase; no plaintext persistence.
const enc = new TextEncoder(), dec = new TextDecoder()
export const COURTS = Object.freeze(['TJES','TJSP','TJRJ','TJMG','TRF2','TRF1','TRF3','TRF4','TRF5','TRF6','STJ','STF','TST','TRT17'])
const prefix = 'sispro-judicial-v1:'
function scopeKey(scope, court) {
 if(typeof scope!=='string'||!scope||scope.length>512||!COURTS.includes(court)) throw Error('Contexto judicial inválido.')
 return prefix+encodeURIComponent(scope)+':'+court
}
function bytesTo64(b){return btoa(String.fromCharCode(...new Uint8Array(b)))}
function from64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
async function derive(pass,salt){
 if(typeof pass!=='string'||pass.length<14||pass.length>256)throw Error('Use uma frase secreta de 14 a 256 caracteres, diferente da senha judicial.')
 const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function sealCredential(scope,court,login,password,pass){
 const key=scopeKey(scope,court)
 if(typeof login!=='string'||!login.trim()||login.length>256||typeof password!=='string'||!password||password.length>512||pass===password)throw Error('Credencial inválida ou frase secreta igual à senha judicial.')
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(key)},await derive(pass,salt),enc.encode(JSON.stringify({login:login.trim(),password})))
 return JSON.stringify({v:1,salt:bytesTo64(salt),iv:bytesTo64(iv),cipher:bytesTo64(cipher)})
}
export async function unsealCredential(scope,court,record,pass){
 const key=scopeKey(scope,court)
 try{
  if(typeof record!=='string'||record.length>8192)throw Error()
  const x=JSON.parse(record)
  if(x.v!==1)throw Error()
  const salt=from64(x.salt),iv=from64(x.iv)
  if(salt.length!==16||iv.length!==12)throw Error()
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode(key)},await derive(pass,salt),from64(x.cipher))
  const v=JSON.parse(dec.decode(bytes))
  if(typeof v.login!=='string'||typeof v.password!=='string')throw Error()
  return v
 }catch{throw Error('Não foi possível desbloquear a credencial. Confira a frase secreta e o contexto.')}
}
export function hasCredential(storage,scope,court){return storage.getItem(scopeKey(scope,court))!==null}
export async function storeCredential(storage,scope,court,login,password,pass){
 const key=scopeKey(scope,court)
 const record=await sealCredential(scope,court,login,password,pass)
 storage.setItem(key,record)
}
export function removeCredential(storage,scope,court){storage.removeItem(scopeKey(scope,court))}
export const judicialOperationsEnabled=()=>false
