import {createHash} from 'node:crypto'
import {createFiles} from '../../supabase/functions/sispro-drive-test/files.mjs'
import {createBrokerClient} from '../productivity/drive-token-broker.mjs'

export const makeCaseScope=(institution,id)=>createHash('sha256').update(JSON.stringify(['sispro-mni-autos-v1',institution,id])).digest('hex')
const hashOk=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
export const driveFileOk=s=>typeof s==='string'&&/^drive:[A-Za-z0-9_-]{1,150}$/.test(s)
const serviceError=()=>Error('Drive institucional indisponível.')
export async function openCaseDrive({admin,request,institution,id,number,testDrive,Provider=createFiles}){
 const config=await admin('sispro_drive_broker_config',{})
 if(config?.enabled!==true)throw serviceError()
 const conn=await admin(testDrive===true?'sispro_productivity_legacy_drive':'sispro_institution_drive_read',{target_institution:institution})
 const value=conn?.value
 if(!value||!Number.isSafeInteger(conn.revision))throw serviceError()
 let token
 if(testDrive===true){
   if(!/^[\w-]+\.apps\.googleusercontent\.com$/.test(value.client_id||'')||
      typeof value.refresh_token!=='string'||!value.refresh_token||typeof value.client_secret!=='string'||!value.client_secret)throw serviceError()
   const r=await request('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
      client_id:value.client_id,client_secret:value.client_secret,refresh_token:value.refresh_token,grant_type:'refresh_token'})})
   if(!r.ok)throw serviceError()
   const data=await r.json()
   if(data.token_type?.toLowerCase()!=='bearer'||(data.scope&&!data.scope.split(/\s+/).includes('https://www.googleapis.com/auth/drive.file')))throw serviceError()
   token=data.access_token
 }else{
   if(value.ready!==true||typeof value.refreshToken!=='string'||!value.refreshToken)throw serviceError()
   token=(await createBrokerClient({fetcher:request,read:async()=>config}).exchange({grant_type:'refresh_token',refresh_token:value.refreshToken})).access_token
 }
 if(typeof token!=='string'||!token||token.length>4096)throw serviceError()
 const partition=makeCaseScope(institution,id)
 return Provider({token,userId:partition,processId:id,numero:number,partition,fetcher:request})
}

export function makeCaseStore({job,worker,getDrive}){
 return {
  lookup(){return {documents:new Map(Object.entries(job.documents).filter(([,d])=>hashOk(d?.sha)).map(([id,d])=>[id,d.sha]))}},
  async commit(ref,result){
   const files={},movements={}
   let partial=Boolean(result.missing.length||result.restricted)
   for(const m of result.movements)Object.defineProperty(movements,m.id,{value:m,enumerable:true})
   // Upload deduplicates by SHA within the institution/case partition. On a retry after
   // Drive succeeded but DB did not, the same upload resolves to the same Drive file.
   if(result.documents.length){
    try{
     const drive=await getDrive()
     for(const d of result.documents){
      const name='MNI '+ref.degree+' - '+d.type+' - '+d.id.replace(/:/g,'_')+'.pdf'
      const file=await drive.upload({name,data:d.bytes.toString('base64')})
      if(!driveFileOk(file?.id)||file.hash!==d.sha)throw serviceError()
      Object.defineProperty(files,d.id,{value:{id:file.id,sha:d.sha,name,size:d.bytes.length,at:d.at,type:d.type,parent:d.parent},enumerable:true})
     }
    }catch{partial=true}
   }
   const saved=await worker('commit',{number:job.number,lease:job.lease,claimedAt:job.claimedAt,
    classCode:result.classCode,documents:files,movements,partial,withdrawnDocuments:result.withdrawnDocuments,withdrawnMovements:result.withdrawnMovements})
   if(saved?.saved!==true)throw serviceError()
   return {partial,files:Object.keys(files).length}
  }
 }
}
