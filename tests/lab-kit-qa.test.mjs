import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { extractProcessFields } from '../src/utils/processPdfFields.js'
import { parsePjeIndex } from '../src/utils/pjeIndex.js'
import { groupPjePages, splitProcessPdf } from '../src/utils/splitProcessPdf.js'

const idAlfa = '9999991-34.2026.8.08.9999'
const idBeta = '9999992-19.2026.8.08.9999'
const parts = [
  { id: '990001101', pages: 1, date: '01/12/2026 08:30', title: 'Petição inicial fictícia', type: 'Petição' },
  { id: '990001102', pages: 1, date: '01/12/2026 11:05', title: 'Comunicação A', type: 'Intimação' },
  { id: '990001103', pages: 1, date: '03/12/2026 10:20', title: 'Comunicação B', type: 'Intimação' },
  { id: '990001104', pages: 76, date: '03/12/2026 14:00', title: 'Anexo em imagens', type: 'Anexo' },
]
const cover = [
  'AUTOS FICTÍCIOS | QA SISPRO',
  'Número: ' + idAlfa,
  'Autor: Parte Fictícia Alfa',
  'Assunto: Saúde | cenário sintético',
  'Órgão julgador: Vara Fictícia de Homologação',
  'Documentos',
  'Id. Data da Assinatura Documento Tipo',
  ...parts.map(p => p.id + ' ' + p.date + '\t' + p.title + '\t' + p.type),
].join('\n')
const pageTexts = [cover, ...parts.flatMap(p =>
  Array.from({length:p.pages}, (_, i) => 'Num. ' + p.id + ' - Pág. ' + (i + 1)),
)]

test('Kit Alfa e Beta: extrai cadastro distinto, sem inventar vencimento', () => {
  const alfa = extractProcessFields(cover)
  const beta = extractProcessFields('Número: ' + idBeta + '\nAutor: Parte Fictícia Beta')
  assert.equal(alfa.fields.numero, idAlfa)
  assert.equal(alfa.fields.parte, 'Parte Fictícia Alfa')
  assert.equal(alfa.fields.orgao, 'Vara Fictícia de Homologação')
  assert.equal(beta.fields.numero, idBeta)
  assert.equal(beta.fields.parte, 'Parte Fictícia Beta')
  assert.equal(alfa.fields.prazo, undefined)
  assert.equal(beta.fields.prazo, undefined)
})

test('Kit Alfa: índice vincula duas comunicações distintas e mantém data como assinatura', () => {
  const index = parsePjeIndex(cover, parts.map(p => p.id))
  assert.equal(index.size, 4)
  assert.equal(index.get('990001102').title, 'Comunicação A')
  assert.equal(index.get('990001103').title, 'Comunicação B')
  assert.equal(index.get('990001102').documentType, 'Intimação')
  assert.equal(index.get('990001103').documentType, 'Intimação')
  assert.equal(index.get('990001102').indexDateKind, 'assinatura')
  assert.equal(index.get('990001103').indexDateKind, 'assinatura')
})

test('Kit Alfa: 80 páginas no PDF, capa e quatro peças sem perder nenhuma página', async () => {
  const original = await PDFDocument.create()
  for (const [i, text] of pageTexts.entries()) {
    const page = original.addPage()
    page.drawText((i + 1) + ': ' + text.split('\n')[0], {x:30,y:30,size:10})
  }
  const bytes = await original.save()
  const file = {name:'autos-ficticios-alfa.pdf',arrayBuffer:async()=>bytes.slice().buffer}
  const groups = groupPjePages(pageTexts)
  assert.deepEqual(groups.map(g=>[g.id,g.start,g.end]),[
    ['',1,1],['990001101',2,2],['990001102',3,3],['990001103',4,4],['990001104',5,80],
  ])
  const docs = await splitProcessPdf(file, groups)
  const counts = await Promise.all(docs.map(async d => (await PDFDocument.load(d.bytes)).getPageCount()))
  assert.deepEqual(counts, [1,1,1,1,76])
  assert.equal(counts.reduce((a,b)=>a+b,0), 80)
  await assert.rejects(() => splitProcessPdf(file, groups.slice(1)), /Intervalos de páginas inválidos/)
})
