import test from 'node:test'
import assert from 'node:assert/strict'
import {PDFDocument,StandardFonts} from 'pdf-lib'
import {extrairAtuacaoPaginas,extrairAtuacaoProcuradorPdf} from '../src/features/comunicacoes/procurador-pdf.mjs'
const cnj='0000001-00.2026.8.08.0000'
const sign=['ALICE DA SILVA FICTÍCIA','Procuradora Municipal','OAB/ES nº 12.345']
const doc=(id,n=1)=>'Num. '+id+' - Pág. '+n
const pieces=(...rs)=>rs.join('\n')
const page=(pagina,...rs)=>({pagina,texto:pieces(...rs)})
const indexed=(id,title,documentType,indexDate,indexDateKind)=>[id,{title,documentType,indexDate,indexDateKind}]
const info=options=>({index:new Map(options)})
test('prioriza metadados exatos e exclui inicial, anexos e documentos judiciais',()=>{
 const opts=info([indexed('12345671','Petição Inicial','Petição Inicial'),indexed('12345672','Contestação','Contestação','2026-12-03','juntada'),indexed('12345673','Anexo comprovante','Manifestação'),indexed('12345674','Decisão','Decisão'),indexed('12345675','Petição','Manifestação')])
 const result=extrairAtuacaoPaginas([
  page(1,'Petição Inicial',...sign,doc('12345671')),
  page(2,'MUNICÍPIO DE CIDADE FICTÍCIA, por seu procurador, vem',doc('12345672')),
  page(3,...sign,doc('12345672',2)),
  page(4,...sign,doc('12345673')),page(5,...sign,doc('12345674')),page(6,'Petição Inicial',...sign,doc('12345675'))
 ],opts)
 assert.deepEqual(result,[{id:'12345672',pagina:3,data:'2026-12-03',assinaturas:[
  {nome:'ALICE DA SILVA FICTÍCIA',oab:'12345',uf:'ES',cargo:'Procuradora Municipal',origem:'texto',atuacaoMunicipal:true}
 ]}])
})
test('vincula assinatura eletrônica à mesma pessoa, sem atribuir OAB a outro assinante',()=>{
 const parts=extrairAtuacaoPaginas([page(1,'Manifestação',...sign,
  'Assinado eletronicamente por: ALICE DA SILVA FICTÍCIA - 03/12/2026 09:44:35',
  'Assinado eletronicamente por: BRUNO PESSOA FICTÍCIA - 03/12/2026 09:51:15',doc('12345672'))])
 const signatures=parts[0].assinaturas
 assert.equal(parts[0].data,'2026-12-03')
 assert.equal(signatures.length,2)
 assert.ok(signatures.some(s=>s.nome.startsWith('ALICE')&&s.origem==='assinatura-eletronica'&&s.oab==='12345'&&s.atuacaoMunicipal))
 assert.ok(signatures.some(s=>s.nome.startsWith('BRUNO')&&s.oab===null&&s.atuacaoMunicipal===null))
})
test('datas narrativas e números citados não viram evidência; UF/OAB ausentes não são inferidos',()=>{
 const data=extrairAtuacaoPaginas([page(1,'Manifestação','A petição cita o documento de ID 12345555.',
  'O despacho foi prolatado em 03/12/2026.','À apreciação.', 'ANA MARIA FICTÍCIA','OAB nº 32000','Procuradora Municipal',
  'Assinado digitalmente por: ANA MARIA FICTÍCIA - 31/02/2026 10:44')])
 assert.equal(data[0].id,null);assert.equal(data[0].data,null)
 assert.equal(data[0].assinaturas[0].oab,null);assert.equal(data[0].assinaturas[0].uf,null)
})
test('detecta registro estadual negativo sem presumir prefeitura pelo restante do texto',()=>{
 const data=extrairAtuacaoPaginas([page(8,'Contestação','A Prefeitura constou como interessada em outra demanda.',
  'BRUNO EXEMPLO FICTÍCIO','Procurador do Estado','OAB 20.450/RJ',doc('40000001'))])
 assert.equal(data[0].assinaturas[0].oab,'20450');assert.equal(data[0].assinaturas[0].uf,'RJ');assert.equal(data[0].assinaturas[0].atuacaoMunicipal,false)
})
test('recusa assinantes de documento desconhecido e referências no corpo',()=>{
 assert.deepEqual(extrairAtuacaoPaginas([page(1,'Requerimento sem título reconhecido','A parte menciona Contestação e OAB/ES 3500.',...sign,doc('12345671'))]),[])
})
test('PDF real sintético: capa, páginas puladas, assinatura, página sem texto e progresso',async()=>{
 const pdf=await PDFDocument.create()
 const font=await pdf.embedFont(StandardFonts.Helvetica)
 function add(rs){
  const sheet=pdf.addPage([500,700])
  rs.forEach((line,i)=>sheet.drawText(line,{x:30,y:660-i*20,size:11,font}))
 }
 add(['Poder Judiciário','Número: '+cnj]);add(['Petição Inicial',...sign,doc('12345671')])
 add(['Contestação',...sign,doc('12345672')]);add([])
 const progress=[]
 const result=await extrairAtuacaoProcuradorPdf(await pdf.save(),{
  ...info([indexed('12345671','Petição Inicial','Petição Inicial'),indexed('12345672','Contestação','Contestação','2026-12-03','protocolo')]),
  grupos:[{id:'12345671',start:2,end:2}],onProgress:(n,total)=>progress.push([n,total])
 })
 assert.deepEqual(result.diagnostics,{paginasLidas:3,paginasPuladas:1,paginasSemTexto:1,totalPaginas:4,limiteAtingido:false,ocrDisponivel:false,processNumber:cnj})
 assert.equal(result.documents.length,1);assert.equal(result.documents[0].id,'12345672');assert.equal(result.documents[0].pagina,3)
 assert.deepEqual(progress.at(-1),[4,4])
 const limited=await extrairAtuacaoProcuradorPdf(await pdf.save(),{maxPages:1})
 assert.equal(limited.diagnostics.limiteAtingido,true)
 assert.deepEqual(limited.documents,[])
 const controller=new AbortController();controller.abort()
 await assert.rejects(extrairAtuacaoProcuradorPdf(await pdf.save(),{signal:controller.signal}),{name:'AbortError'})
})
