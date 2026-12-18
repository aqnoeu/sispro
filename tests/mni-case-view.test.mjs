import test from 'node:test'
import assert from 'node:assert/strict'
import {mergeMniCatalog,mniTimeline,formatCase} from '../src/utils/mniCaseView.mjs'
const number='00000018020000000000', id='30000000-0000-4000-8500-000000000001'
test('Processos mantém cadastro existente e projeta o novo sem editar dados do gabinete',()=>{
 const catalog=[{id,number,classCode:'1'}]
 const data={processos:{a:{numero:formatCase(number),parte:'Cadastro original'}}}
 assert.deepEqual(mergeMniCatalog(data,catalog,'uid'),data)
 const empty={processos:{}}
 const result=mergeMniCatalog(empty,catalog,'uid')
 assert.deepEqual(empty,{processos:{}})
 assert.deepEqual(result.processos['mni-case-'+id],{numero:formatCase(number),classeProcessual:'Código CNJ 1',mniCase:true,ownerUid:'uid'})
})
test('autos reúnem peças por hash sem repetir peças idênticas e exibem pendência',()=>{
 const doc={id:'drive:a',name:'MNI.pdf',sha:'X',size:100,at:'20261212120503'}
 const result=mniTimeline({sources:[{degree:'1',state:'ready',documents:{a:doc},movements:{m:{id:'m',code:'60',table:'CNJ',at:doc.at}}},
  {degree:'2',state:'partial',documents:{b:{...doc,id:'drive:b'}}}]})
 assert.equal(result.PDFs.length,1)
 assert.equal(result.moves[0].sortDate,'2026-12-12')
 assert.equal(result.partial,true)
})
