import test from 'node:test'
import assert from 'node:assert/strict'
import {extractProcessFields} from '../src/utils/processPdfFields.js'
test('extracts explicitly labeled data without guessing a deadline',()=>{const result=extractProcessFields('Processo: 0000001-00.2026.8.08.0011\nAutor: Parte fictícia\nAssunto: Saúde\nÓrgão julgador: Vara de Teste\nFase: Conhecimento\nIntimação em 20/11/2026\nPrazo de 15 dias');assert.equal(result.fields.numero,'0000001-00.2026.8.08.0011');assert.equal(result.fields.parte,'Parte fictícia');assert.equal(result.fields.orgao,'Vara de Teste');assert.equal(result.fields.prazo,undefined)})
test('explicit deadline only; impossible and conflicting dates omitted',()=>{assert.equal(extractProcessFields('Vencimento: 30/11/2026').fields.prazo,'30/11/2026');assert.equal(extractProcessFields('Vencimento: 31/02/2026').fields.prazo,undefined);assert.equal(extractProcessFields('Vencimento: 30/11/2026\nPrazo final: 01/12/2026').fields.prazo,undefined)})
test('multiple unlabeled process numbers are not guessed',()=>{assert.equal(extractProcessFields('0000001-00.2026.8.08.0011\n0000002-00.2026.8.08.0011').fields.numero,undefined)})

test('PJe table captures the applicant before the linked lawyer, preserving initials',()=>{
 const text='Partes Procurador/Terceiro vinculado\nA. B. C. (REQUERENTE) ADVOGADA FICTÍCIA (ADVOGADO)\nREPRESENTANTE FICTÍCIO (REPRESENTANTE)\nESTADO FICTÍCIO (REQUERIDO)\nMUNICÍPIO FICTÍCIO (REQUERIDO)'
 assert.equal(extractProcessFields(text).fields.parte,'A. B. C.')
})
test('applicant role on a separate line and multiple applicants are handled conservatively',()=>{
 assert.equal(extractProcessFields('A. B. C.\n(REQUERENTE) ADVOGADA FICTÍCIA (ADVOGADO)').fields.parte,'A. B. C.')
 const r=extractProcessFields('A. B. (REQUERENTE)\nC. D. (REQUERENTE)')
 assert.equal(r.fields.parte,undefined);assert.ok(r.ambiguous.includes('parte'))
 assert.equal(extractProcessFields('ADVOGADA FICTÍCIA (ADVOGADO) (REQUERENTE)').fields.parte,undefined)
})

test('class and case value are extracted only from explicit labels',()=>{
 const r=extractProcessFields('Classe: Procedimento comum\nValor da causa: R$ 15.000,00')
 assert.equal(r.fields.classe,'Procedimento comum')
 assert.equal(r.fields.valorCausa,'R$ 15.000,00')
 assert.equal(extractProcessFields('Pedido: R$ 90,00\nValor da causa: Não informado').fields.valorCausa,undefined)
})
