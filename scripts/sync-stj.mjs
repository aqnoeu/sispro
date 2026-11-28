import {readFile,mkdir,writeFile,rename,rm} from 'node:fs/promises'
import {normalizeSTJ,searchSTJ} from '../src/utils/stjSearch.mjs'
const manifest=JSON.parse(await readFile(new URL('../src/data/stj-sources.json',import.meta.url),'utf8'))
const out=new URL('../src/data/stj-generated/',import.meta.url)
const staging=new URL('../src/data/stj-generated-tmp/',import.meta.url)
await rm(staging,{recursive:true,force:true});await mkdir(staging,{recursive:true})
let total=0,health=0
try{
 for(const [key,group] of Object.entries(manifest.groups)){
  const map=new Map()
  for(let i=0;i<manifest.dates.length;i++){
   const date=manifest.dates[i]
   const url='https://dadosabertos.web.stj.jus.br/dataset/'+group.package+'/resource/'+group.resources[i]+'/download/'+date+'.json'
   const response=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(60000)})
   if(!response.ok)throw Error(key+' '+date+' HTTP '+response.status)
   const reader=response.body.getReader();let bytes=0;const chunks=[]
   try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>32*1024*1024){await reader.cancel();throw Error('Arquivo acima de 32 MiB.')}chunks.push(value)}}finally{reader.releaseLock()}
   const data=JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''))
   if(!Array.isArray(data)||!data.length)throw Error('Arquivo oficial sem registros: '+key+' '+date)
   let valid=0
   for(const d of data){if(!d||typeof d.id!=='string'||typeof d.ementa!=='string'||!d.ementa.trim()||typeof d.numeroProcesso!=='string'||!d.numeroProcesso.trim())continue;const row=normalizeSTJ(d,url,date);map.set(row.id,row);valid++}
   if(!valid)throw Error('Nenhum espelho válido: '+key+' '+date)
   console.log('STJ',key,date,'HTTP',response.status,'espelhos',valid,'bytes',bytes)
  }
  const rows=[...map.values()]
  const count=searchSTJ(rows,'saúde').total
  total+=rows.length;health+=count
  await writeFile(new URL(key+'.json',staging),JSON.stringify(rows))
  console.log('STJ índice',key,'únicos',rows.length,'saúde',count)
 }
 if(!total||!health)throw Error('Falha de verificação da pesquisa real.')
 await rm(out,{recursive:true,force:true});await rename(staging,out)
 console.log('STJ total de registros nos grupos',total,'resultados saúde',health)
}catch(error){await rm(staging,{recursive:true,force:true});throw error}
