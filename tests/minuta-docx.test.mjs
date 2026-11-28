
import test from 'node:test'
import assert from 'node:assert/strict'
import {unzipSync,strFromU8,zipSync,strToU8} from 'fflate'
import {readMinutaDocument,minutaSchema as s} from '../src/utils/minutaDocument.mjs'
import {exportDocx,unpackDocx} from '../src/utils/minutaDocx.mjs'
test('DOCX real ZIP com XML escapado, páginas, nota e links',()=>{
 const doc=s.nodes.doc.create({page:{orientation:'landscape',header:'PGM & teste',footer:'Rodapé',numbering:true}},[s.nodes.paragraph.create({align:'justify',pageBreakBefore:true},[s.text('A < B & C',[s.marks.strong.create(),s.marks.link.create({href:'https://example.org/?a=1&b=2'})]),s.nodes.footnote.create({text:'Nota fictícia'})])])
 const entries=unzipSync(exportDocx(doc));const xml=strFromU8(entries['word/document.xml']);assert.match(xml,/A &lt; B &amp; C/);assert.match(xml,/w:pageBreakBefore/);assert.match(xml,/landscape/);assert.match(strFromU8(entries['word/footnotes.xml']),/Nota fictícia/);assert.match(strFromU8(entries['word/footer1.xml']),/NUMPAGES/);assert.match(strFromU8(entries['word/_rels/document.xml.rels']),/a=1&amp;b=2/)
 assert.ok(unpackDocx(exportDocx(readMinutaDocument({texto:'Teste'})))['word/document.xml'])
})
test('rejeita arquivo não DOCX, caminhos inválidos e objetos ativos',()=>{
 assert.throws(()=>unpackDocx(new Uint8Array([1,2,3])))
 for(const name of ['word/../evil.xml','word/vbaProject.bin'])assert.throws(()=>unpackDocx(zipSync({'[Content_Types].xml':strToU8('x'),'word/document.xml':strToU8('x'),[name]:strToU8('x')})))
})
