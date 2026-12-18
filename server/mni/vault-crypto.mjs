import { createCipheriv,createDecipheriv,randomBytes } from 'node:crypto'
import { isInstitutionId } from './lanes.mjs'

function context(scope){
 if(!scope||!isInstitutionId(scope.institution)||!isInstitutionId(scope.owner)||
    (scope.cabinet!==null&&!isInstitutionId(scope.cabinet))||
    scope.court!=='TJES'||!['1','2'].includes(scope.degree)||
    scope.operation!=='consultarAvisosPendentes')throw Error('Invalid MNI scope')
 return JSON.stringify(['sispro:mni:vault:1',scope.institution.toLowerCase(),scope.cabinet?.toLowerCase()||null,
   scope.owner.toLowerCase(),scope.court,scope.degree,scope.operation])
}
function keyBytes(key){
 if(typeof key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(key))throw Error('Invalid vault key')
 const keyBuffer=Buffer.from(key,'base64url')
 if(keyBuffer.length!==32||keyBuffer.toString('base64url')!==key)throw Error('Invalid vault key')
 return keyBuffer
}
function validate(input){
 if(typeof input?.login!=='string'||!input.login.trim()||input.login.length>256||
    typeof input.password!=='string'||!input.password||input.password.length>512)throw Error('Invalid MNI credential')
 return {login:input.login.trim(),password:input.password}
}
export function sealMniCredential(scope,input,key){
 const nonce=randomBytes(12)
 const aes=createCipheriv('aes-256-gcm',keyBytes(key),nonce,{authTagLength:16})
 aes.setAAD(Buffer.from(context(scope)))
 const encrypted=Buffer.concat([aes.update(JSON.stringify(validate(input)),'utf8'),aes.final()])
 return ['v1',nonce.toString('base64url'),aes.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')
}
export function openMniCredential(scope,record,key){
 try{
  if(typeof record!=='string'||record.length>8192)throw Error()
  const [version,nonce,tag,cipher,...rest]=record.split('.')
  if(version!=='v1'||!nonce||!tag||!cipher||rest.length||![nonce,tag,cipher].every(x=>/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,'base64url').toString('base64url')===x))throw Error()
  const iv=Buffer.from(nonce,'base64url')
  if(iv.length!==12)throw Error()
  const aes=createDecipheriv('aes-256-gcm',keyBytes(key),iv,{authTagLength:16})
  aes.setAAD(Buffer.from(context(scope)))
  aes.setAuthTag(Buffer.from(tag,'base64url'))
  return validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat([aes.update(Buffer.from(cipher,'base64url')),aes.final()]))))
 }catch{throw Error('MNI credential could not be opened')}
}

