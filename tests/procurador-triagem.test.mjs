import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rankProcuradores} from '../src/features/comunicacoes/procurador-triagem.mjs'
const panel=[
 {id:'ana',nome:'Ana Luar Teste',oab:'OAB/ES n.º 001.234',institutionId:'pgm'},
 {id:'bruno',nome:'Bruno Pedra Clara',oab:'6789',uf:'ES',institutionId:'pgm'},
 {id:'mg',nome:'Dora Vale Verde',oab:'1234',uf:'MG',institutionId:'pgm'},
 {id:'fora',nome:'Fora de Escopo',oab:'3333',uf:'ES',institutionId:'fora'},
 {id:'off',nome:'Fora de Exercício',oab:'5555',uf:'ES',institutionId:'pgm',ativo:false},
]
const ana={nome:'ANA LUAR TESTE',oab:'1234',uf:'ES',origem:'texto'}
const bruno={nome:'Bruno Pedra Clara',oab:'6789',uf:'ES',origem:'texto'}
const doc=(id,...assinaturas)=>({id,pagina:22,assinaturas})
const run=(documents,procuradores=panel)=>rankProcuradores({institutionId:'pgm',documents,procuradores})
test('conta uma vez por ID e distingue UF (4, 3, 1), sem expor instituições alheias',()=>{
 const docs=[doc('1000',ana,ana),doc('1000',ana),doc('1001',ana),doc('1002',ana),doc('1003',ana),
 doc('1004',bruno),doc('1005',bruno),doc('1006',bruno),doc('1007',{oab:'1234',uf:'MG'}),
 doc('1008',{oab:'3333',uf:'ES'}),doc('1009',{oab:'5555',uf:'ES'})]
 const res=run(docs)
 assert.deepEqual(res.procuradores.map(p=>[p.id,p.total]),[['ana',4],['bruno',3],['mg',1]])
 assert.equal(res.sugestao.id,'ana')
 assert.equal(res.procuradores[0].ocorrencias.length,4)
})
test('homônimo, cadastro conflitante, divergência de nome, OAB sem UF e amostras não geram sugestão',()=>{
 const res=run([doc('1000',{nome:ana.nome}),doc(null,ana),doc('1001',{...ana,nome:bruno.nome}),doc('1002',{oab:'6789',uf:'ES'})],[...panel,{...panel[1],id:'clone'}])
 assert.equal(res.sugestao,null)
 assert.equal(res.procuradores.length,0)
 assert.deepEqual(res.pendencias.map(x=>x.motivo),['nome_sem_oab_confirmada','peca_sem_id','nome_divergente','oab_ambigua'])
})
test('empate não sugere; ato explicitamente não municipal não conta; OCR exige nome com OAB',()=>{
 assert.equal(run([doc('1000',ana),doc('1001',bruno)]).sugestao,null)
 const res=run([{...doc('1002',ana),atuacaoMunicipal:false},doc('1003',{...ana,nome:'',origem:'ocr'}),doc('1004',{...bruno,origem:'ocr'})])
 assert.deepEqual(res.procuradores.map(p=>p.id),['bruno'])
 assert.equal(res.pendencias[0].motivo,'ocr_sem_nome')
})
test('nome eletrônico exato corrobora uma atuação quando a OAB da mesma pessoa já foi confirmada no PDF',()=>{
 const foot={nome:'Ana Luar Teste',origem:'assinatura-eletronica'}
 assert.equal(run([doc('1010',foot)]).sugestao,null)
 const res=run([doc('1010',foot),doc('1011',ana),doc('1011',foot)])
 assert.equal(res.sugestao.total,2)
 assert.equal(res.procuradores[0].ocorrencias.find(x=>x.documentoId==='1010').vinculo,'nome-corroborado')
 assert.equal(res.pendencias.length,0)
})
