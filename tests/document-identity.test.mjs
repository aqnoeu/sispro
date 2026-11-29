
import test from 'node:test'
import assert from 'node:assert/strict'
import {effectiveIdentity,identityGeometry,identityVisible,validIdentity} from '../src/utils/documentIdentity.mjs'
import {initialMinuta} from '../src/utils/minutaInitial.mjs'
import {readMinutaDocument,documentPayload,minutaSchema as s} from '../src/utils/minutaDocument.mjs'
import {exportDocx} from '../src/utils/minutaDocx.mjs'
import {unzipSync,strFromU8} from 'fflate'
// Minimal synthetic JPEG prefix for structural tests; actual decodable image tested by browser.
const image={src:'data:image/jpeg;base64,/9j/',width:1000,height:100,widthMm:160,heightMm:20,offsetMm:5,align:'center',pages:'first'}
const model=(scope,identity)=>({kind:'model',scope,payload:{petition:{general:true,rules:{},guidance:'',identity}}})
test('identidade herda por campo, permite ocultar e não altera minutas antigas',()=>{
 const entries=[model('institution',{header:image,footer:{...image,pages:'all'},numbering:true}),model('cabinet',{header:null}),model('personal',{header:image})]
 assert.equal(effectiveIdentity(entries).header,image);assert.equal(effectiveIdentity(entries).footer.pages,'all')
 assert.equal(effectiveIdentity(entries.slice(0,2)).header,null)
 const loaded={canWrite:true,processo:{numero:'QA',orgao:'1ª Vara Cível'},prazo:{item:'Contestação'}}
 const doc=initialMinuta(loaded,{entries});assert.equal(doc.attrs.page.numbering,true);assert.deepEqual(doc.attrs.page.identity.header,image)
 const saved=readMinutaDocument({documento:documentPayload(doc)})
 assert.ok(initialMinuta({...loaded,prazo:{minuta:{documento:documentPayload(saved)}}},{entries:[]}).eq(saved))
})
test('limites de geometria, dados ativos rejeitados e primeira página',()=>{
 assert.equal(validIdentity({header:{...image,src:'data:image/svg+xml,<svg/>'}}),false)
 assert.equal(validIdentity({header:{...image,widthMm:900}}),false)
 assert.equal(validIdentity({header:{...image,src:'data:image/jpeg;base64,/9j/'+'AAAA'.repeat(30000)}}),false)
 const page={identity:{header:image,footer:image},header:'',footer:'',numbering:true}
 const m={top:10,bottom:10,left:30,right:23},dim={width:210,height:297}
 const g=identityGeometry('header',page,m,dim);assert.ok(g.height+g.offset<=m.top);assert.equal(g.width/g.height,10);assert.equal(identityVisible(g,1),false)
 const foot=identityGeometry('footer',page,m,dim);assert.ok(foot.height+foot.offset+foot.reserve<=m.bottom)
})
test('DOCX usa relações de imagem próprias e seção primeira página; números em ambas',()=>{
 const doc=s.nodes.doc.create({page:{orientation:'portrait',header:'',footer:'',numbering:true,identity:{header:image,footer:{...image,pages:'all'}}}},[s.nodes.paragraph.create(null,s.text('QA'))])
 const zip=unzipSync(exportDocx(doc)),xml=k=>strFromU8(zip[k])
 assert.match(xml('word/document.xml'),/w:titlePg/);assert.match(xml('word/header2.xml'),/w:drawing/);assert.doesNotMatch(xml('word/header1.xml'),/w:drawing/)
 assert.match(xml('word/_rels/header2.xml.rels'),/media\/image/);assert.match(xml('word/footer1.xml'),/NUMPAGES/);assert.match(xml('word/footer2.xml'),/NUMPAGES/)
 assert.ok(zip['word/media/image1.jpg'])
})
