
import test from 'node:test'
import assert from 'node:assert/strict'
import { dateKey, dayInfo, groupMinutas, minutaStatus } from '../src/utils/minutas.mjs'
const processos=[{numero:'1'},{numero:'2'}]
const prazos=[{documentId:'a',processo:'1',vencimento:'02/12/2026'},{documentId:'b',processo:'1',vencimento:'2026-11-30',minuta:{status:'rascunho'}},{documentId:'c',processo:'2',vencimento:'2026-11-30',minuta:{status:'concluida'}},{documentId:'d',processo:'3',vencimento:'2026-11-30'},{documentId:'e',processo:'2',status:'Protocolado',vencimento:'2026-11-30'},{documentId:'f',processo:'2'}]
test('Agrupa por prazo real em ordem cronológica, preserva múltiplos prazos e oculta processo fora do escopo',()=>{
  const groups=groupMinutas(prazos,processos)
  assert.deepEqual(groups.map(g=>g.key),['2026-11-30','2026-12-02',''])
  assert.deepEqual(groups[0].items.map(i=>i.prazo.documentId),['b','c'])
})
test('Filtro da minuta não muda o prazo e conclusão não equivale a protocolo',()=>{
  assert.equal(minutaStatus(prazos[2]),'Feitas')
  assert.equal(groupMinutas(prazos,processos,'Feitas')[0].items[0].prazo.documentId,'c')
  assert.equal(prazos[2].status,undefined)
  assert.equal(groupMinutas(prazos,processos,'Fazendo')[0].items[0].prazo.documentId,'b')
})
test('Datas inválidas e dias corridos com urgência',()=>{
  assert.equal(dateKey('31/02/2026'),'')
  assert.equal(dateKey('30/11/2026'),'2026-11-30')
  assert.equal(dayInfo('2026-11-30','2026-11-28').hint,'Faltam 2 dias')
  assert.equal(dayInfo('2026-11-28','2026-11-28').hint,'Vence hoje')
  assert.equal(dayInfo('2026-11-27','2026-11-28').hint,'Vencido há 1 dia')
})
