// Institutional monthly registry: no configuration map and no mutable pointers in PostgreSQL.
import {createDriveBookStore,fault,googleId,monthOk,uuid} from './drive-store.mjs'
const monthRegistry='1900-01'
const readEmpty=()=>({revision:'0',rows:[],closed:false})
export function createInstitutionRegistry({connection,institutionId,fetcher,accessToken,beforeWrite=async()=>{}}){
 if(!uuid(institutionId)||!googleId(connection?.folderId)||!googleId(connection.registryGenesisId)||
    !/^[a-f0-9]{64}$/.test(connection.integrityKey??'')||typeof accessToken!=='function')throw fault(503)
 const scope={institutionId,cabinetId:institutionId,month:monthRegistry}
 let promised
 const sharedToken=()=>promised??=(async()=>accessToken())()
 const ledger=genesisId=>({folderId:connection.folderId,genesisId})
 const options={institutionId,fetcher,accessToken:sharedToken,beforeWrite}
 const registry=createDriveBookStore({...options,rowLimit:1500,config:{integrityKey:connection.integrityKey,ledgers:{
  [institutionId]:{[monthRegistry]:ledger(connection.registryGenesisId)}
 }}})
 function mapping(snapshot,cabinetId,month){
  const seen=new Set()
  for(const row of snapshot.rows){
   const key=[row?.cabinetId,row?.month].join(':')
   if(!uuid(row?.cabinetId)||!monthOk(row.month)||row.month===monthRegistry||!googleId(row.genesisId)||seen.has(key))throw fault(503)
   seen.add(key)
  }
  return snapshot.rows.find(x=>x.cabinetId===cabinetId&&x.month===month)
 }
 function validate(s){
  if(s?.institutionId!==institutionId||!uuid(s.cabinetId)||!monthOk(s.month)||s.month===monthRegistry)throw fault(403)
 }
 async function resolve(s,allocate){
  validate(s)
  for(let attempts=0;attempts<3;attempts++){
   const index=await registry.head(scope)
   if(index.closed)throw fault(503)
   const present=mapping(index,s.cabinetId,s.month)
   if(present)return present.genesisId
   if(!allocate)return null
   if(index.rows.length>=1500)throw fault(503,'O índice institucional atingiu o limite.')
   const genesisId=await registry.generate()
   try{
    await registry.save(scope,index,[...index.rows,{cabinetId:s.cabinetId,month:s.month,genesisId}],false)
    return genesisId
   }catch(e){if(e?.status!==409)throw e}
  }
  throw fault(409,'Outro gabinete está preparando esta competência. Reabra a planilha.')
 }
 const optionsFor=(s,id)=>({...options,config:{integrityKey:connection.integrityKey,ledgers:{[s.cabinetId]:{[s.month]:ledger(id)}}}})
 return Object.freeze({
  async head(s){
   const id=await resolve(s,false)
   return id?createDriveBookStore(optionsFor(s,id)).head(s):readEmpty()
  },
  async save(s,before,rows,closed){
   const id=await resolve(s,true), book=createDriveBookStore(optionsFor(s,id)), latest=await book.head(s)
   if(latest.revision!==before.revision||latest.closed)throw fault(409,'Outra pessoa atualizou esta competência.')
   return book.save(s,latest,rows,closed)
  }
 })
}
