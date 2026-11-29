
import {Fragment} from 'prosemirror-model'
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate'
import {minutaSchema as schema,DEFAULT_PARAGRAPH,FONTS,SIZES,documentPayload} from './minutaDocument.mjs'
import {DEFAULT_MARGINS,LINE_SPACING,TAB_MM,leftMm,clamp} from './minutaLayout.mjs'
import {DEFAULT_PAGE,pageDimensions} from './minutaPages.mjs'
import {identityGeometry,identityVisible} from './documentIdentity.mjs'
import {safeLink,safeImage,encodeLocalImage} from './minutaInsert.mjs'
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships',P='http://schemas.openxmlformats.org/package/2006/relationships'
const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const ns=' xmlns:w="'+W+'" xmlns:r="'+R+'"'
const esc=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
const tw=mm=>Math.round(mm*1440/25.4),mm=twips=>Math.round(Number(twips)*25.4/1440*100)/100
const w=(tag,val)=>'<w:'+tag+' w:val="'+esc(val)+'"/>'
const styles={normal:'Normal',title:'Title',heading1:'Heading1',heading2:'Heading2',quote:'Quote'}
const styleSizes={normal:12,title:18,heading1:15,heading2:13,quote:12}
const textRun=s=>'<w:r><w:t xml:space="preserve">'+esc(s)+'</w:t></w:r>'
const relXml=rels=>XML+'<Relationships xmlns="'+P+'">'+rels.map(x=>'<Relationship Id="'+x.id+'" Type="'+R+'/'+x.type+'" Target="'+esc(x.target)+'"'+(x.external?' TargetMode="External"':'')+'/>').join('')+'</Relationships>'
const fileXml=(tag,body)=>XML+'<w:'+tag+ns+'>'+body+'</w:'+tag+'>'
export function exportDocx(doc){
 documentPayload(doc)
 const files={},rels=[],numbering=[],notes=[]
 let id=0,media=0,num=0
 const rel=(type,target,external=false)=>{const key='rId'+(++id);rels.push({id:key,type,target,external});return key}
 const put=(name,s)=>{files[name]=typeof s==='string'?strToU8(s):s}
 function drawing(n,rid,cx,cy,alt){
  return '<w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+n+'" name="Imagem '+n+'" descr="'+esc(alt)+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="Imagem '+n+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+rid+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
 }
 function run(node,style){
  if(node.type.name==='hard_break')return '<w:r><w:br/></w:r>'
  if(node.type.name==='footnote'){const n=notes.push(node.attrs.text);return '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="'+n+'"/></w:r>'}
  if(node.type.name==='citation')return '<w:r><w:rPr>'+w('rStyle','MinutaCitation')+'</w:rPr><w:t xml:space="preserve">'+esc(node.attrs.text)+'</w:t></w:r>'
  if(node.type.name==='image'){
   const a=node.attrs;if(!safeImage(a.src))throw Error('Imagem inválida.')
   const n=++media,path='media/image'+n+'.jpg',rid=rel('image',path)
   put('word/'+path,Uint8Array.from(atob(a.src.split(',')[1]),x=>x.charCodeAt(0)))
   const factor=Math.min(1,208/a.height,500/a.width),cx=Math.round(a.width*factor*9525),cy=Math.round(a.height*factor*9525)
   return drawing(n,rid,cx,cy,a.alt)
  }
  if(!node.isText)return ''
  const marks=Object.fromEntries(node.marks.map(m=>[m.type.name,m.attrs]))
  const font=marks.font?.family||'Arial',size=marks.size?.pt||styleSizes[style]||12
  const props='<w:rFonts w:ascii="'+esc(font)+'" w:hAnsi="'+esc(font)+'"/>'+(marks.strong||['title','heading1','heading2'].includes(style)?'<w:b/>':'')+(marks.em||style==='quote'?'<w:i/>':'')+(marks.link?w('color','006B9A'):'')+w('sz',size*2)+(marks.underline||marks.link?w('u','single'):'')
  const body=node.text.split(/(\t|\n)/).map(s=>s==='\t'?'<w:tab/>':s==='\n'?'<w:br/>':s?'<w:t xml:space="preserve">'+esc(s)+'</w:t>':'').join('')
  const result='<w:r><w:rPr>'+props+'</w:rPr>'+body+'</w:r>'
  return marks.link&&safeLink(marks.link.href)?'<w:hyperlink r:id="'+rel('hyperlink',marks.link.href,true)+'">'+result+'</w:hyperlink>':result
 }
 function para(node,list=null){
  const a=node.attrs,align=a.align==='justify'?'both':a.align
  const pp=w('pStyle',styles[a.style]||'Normal')+(a.pageBreakBefore?'<w:pageBreakBefore/>':'')+(list?'<w:numPr>'+w('ilvl',list.depth)+w('numId',list.id)+'</w:numPr>':'')+(a.legalBox?'<w:shd w:val="clear" w:fill="F2F2F2"/>':'')+'<w:tabs><w:tab w:val="left" w:pos="'+tw(a.tabMm)+'"/></w:tabs><w:spacing w:before="'+Math.round((a.before??0)*20)+'" w:after="'+Math.round((a.after??7.2)*20)+'" w:line="'+Math.round(a.line*240)+'" w:lineRule="auto"/><w:ind w:left="'+tw(leftMm(a))+'" w:right="'+tw(a.rightMm)+'" w:firstLine="'+tw(a.firstMm)+'"/>'+w('jc',align)
  let body='';node.forEach(n=>{body+=run(n,a.style)})
  return '<w:p><w:pPr>'+pp+'</w:pPr>'+body+'</w:p>'
 }
 function block(node,depth=0){
  if(node.type.name==='paragraph')return para(node)
  if(node.type.name==='bullet_list'||node.type.name==='ordered_list'){
   const id=++num,ordered=node.type.name==='ordered_list';numbering.push({id,ordered,start:node.attrs.order||1})
   let out='';node.forEach(item=>{item.forEach((n,_off,i)=>{out+=n.type.name==='paragraph'?para(n,i===0?{id,depth:Math.min(depth,8)}:null):block(n,depth+1)})});return out
  }
  if(node.type.name==='table'){
   const cols=Array.from({length:node.firstChild.childCount},(_,i)=>node.firstChild.child(i).attrs.colspan||1).reduce((a,b)=>a+b,0),width=tw((pageDimensions(doc.attrs.page.orientation,doc.attrs.page.paper).width-doc.attrs.margins.left-doc.attrs.margins.right)/cols);const grid='<w:tblGrid>'+Array.from({length:cols},()=>'<w:gridCol w:w="'+width+'"/>').join('')+'</w:tblGrid>'
   let rows='';node.forEach(row=>{let cells='';row.forEach(cell=>{let body='';cell.forEach(n=>body+=para(n));cells+='<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>'+(cell.attrs.colspan>1?w('gridSpan',cell.attrs.colspan):'')+'</w:tcPr>'+body+'</w:tc>'});rows+='<w:tr>'+(row.firstChild?.type.name==='table_header'?'<w:trPr><w:tblHeader/></w:trPr>':'')+cells+'</w:tr>'})
   const borders=['top','left','bottom','right','insideH','insideV'].map(x=>'<w:'+x+' w:val="single" w:sz="4" w:color="8496A3"/>').join('')
   return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>'+borders+'</w:tblBorders></w:tblPr>'+grid+rows+'</w:tbl>'
  }
  throw Error('Elemento não suportado na exportação: '+node.type.name)
 }
 let body='';doc.forEach(n=>body+=block(n))
 const p=doc.attrs.page,m=doc.attrs.margins,dim=pageDimensions(p.orientation,p.paper)
 rel('styles','styles.xml');rel('settings','settings.xml')
 put('word/styles.xml',fileXml('styles',Object.entries(styles).map(([key,name])=>'<w:style w:type="paragraph" w:styleId="'+name+'"'+(key==='normal'?' w:default="1"':'')+'><w:name w:val="'+name+'"/></w:style>').join('')+'<w:style w:type="character" w:styleId="MinutaCitation"><w:name w:val="MinutaCitation"/></w:style>'))
 put('word/settings.xml',fileXml('settings',w('defaultTabStop',tw(12.5))))
 if(numbering.length){rel('numbering','numbering.xml');put('word/numbering.xml',fileXml('numbering',numbering.map(n=>'<w:abstractNum w:abstractNumId="'+n.id+'">'+w('multiLevelType','multilevel')+Array.from({length:9},(_,i)=>'<w:lvl w:ilvl="'+i+'">'+w('start',n.start)+w('numFmt',n.ordered?'decimal':'bullet')+w('lvlText',n.ordered?'%'+(i+1)+'.':'•')+w('lvlJc','left')+'</w:lvl>').join('')+'</w:abstractNum>').join('')+numbering.map(n=>'<w:num w:numId="'+n.id+'">'+w('abstractNumId',n.id)+'</w:num>').join('')))}
 if(notes.length){rel('footnotes','footnotes.xml');put('word/footnotes.xml',fileXml('footnotes','<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'+notes.map((n,i)=>'<w:footnote w:id="'+(i+1)+'"><w:p><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>'+textRun(' '+n)+'</w:p></w:footnote>').join('')))}
 let refs=''
 const geometry={header:identityGeometry('header',p,m,dim),footer:identityGeometry('footer',p,m,dim)}
 const firstOnly=Object.values(geometry).some(g=>g?.pages==='first')
 const mediaPaths={}
 function runningPart(slot,index,type){
  const g=geometry[slot],show=identityVisible(g,index),hasText=!!(p[slot]||(slot==='footer'&&p.numbering))
  // Empty parts on subsequent pages are explicit so first-page-only artwork cannot leak.
  if(!show&&!hasText&&!firstOnly)return
  const name=slot+(type==='first'?2:1),part=name+'.xml',localRels=[]
  refs+='<w:'+slot+'Reference w:type="'+type+'" r:id="'+rel(slot,part)+'"/>'
  const para=(runs,align='left',gap=0)=>'<w:p><w:pPr><w:spacing w:before="'+gap+'" w:after="0" w:line="240" w:lineRule="auto"/>'+w('jc',align)+'</w:pPr>'+runs+'</w:p>'
  let image='',text=''
  if(show){
   let item=mediaPaths[slot]
   if(!item){const n=++media,path='media/image'+n+'.jpg';put('word/'+path,Uint8Array.from(atob(g.src.split(',')[1]),x=>x.charCodeAt(0)));item=mediaPaths[slot]={n,path}}
   localRels.push({id:'rId1',type:'image',target:item.path})
   image=para(drawing(item.n,'rId1',Math.round(g.width*36000),Math.round(g.height*36000),slot==='header'?'Cabeçalho':'Rodapé'),g.align)
  }
  if(hasText){const fields=slot==='footer'&&p.numbering?'<w:fldSimple w:instr="PAGE">'+textRun('1')+'</w:fldSimple>'+textRun(' / ')+'<w:fldSimple w:instr="NUMPAGES">'+textRun('1')+'</w:fldSimple>':''
   const plain='<w:r><w:rPr>'+w('sz',17)+'</w:rPr><w:t xml:space="preserve">'+esc(p[slot])+'</w:t></w:r>'
   const runs=plain+(fields?textRun('  ')+fields:'');text=para(runs,slot==='footer'&&p.numbering?'right':'left',show&&slot==='header'?tw(1):0)
  }
  put('word/'+part,fileXml(slot==='header'?'hdr':'ftr',(slot==='header'?image+text:text+image)||'<w:p/>'))
  if(localRels.length)put('word/_rels/'+part+'.rels',relXml(localRels))
 }
 for(const slot of ['header','footer']){runningPart(slot,firstOnly?1:0,'default');if(firstOnly)runningPart(slot,0,'first')}
 body+='<w:sectPr>'+refs+'<w:pgSz w:w="'+tw(dim.width)+'" w:h="'+tw(dim.height)+'" w:orient="'+p.orientation+'"/><w:pgMar '+Object.entries(m).map(([k,v])=>'w:'+k+'="'+tw(v)+'"').join(' ')+' w:header="'+(geometry.header?tw(geometry.header.offset):240)+'" w:footer="'+(geometry.footer?tw(geometry.footer.offset):240)+'" w:gutter="0"/>'+(firstOnly?'<w:titlePg/>':'')+'</w:sectPr>'
 put('word/document.xml',fileXml('document','<w:body>'+body+'</w:body>'));put('word/_rels/document.xml.rels',relXml(rels));put('_rels/.rels',relXml([{id:'rId1',type:'officeDocument',target:'word/document.xml'}]))
 const ct={'document':'document.main','styles':'styles','settings':'settings','numbering':'numbering','footnotes':'footnotes','header1':'header','footer1':'footer','header2':'header','footer2':'footer'}
 put('[Content_Types].xml',XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/>'+Object.entries(ct).filter(([k])=>files['word/'+k+'.xml']).map(([k,v])=>'<Override PartName="/word/'+k+'.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+v+'+xml"/>').join('')+'</Types>')
 return zipSync(files,{level:6})
}
const kids=(n,name)=>Array.from(n?.children||[]).filter(x=>x.localName===name)
const child=(n,name)=>kids(n,name)[0]
const desc=(n,name)=>Array.from(n?.getElementsByTagNameNS('*',name)||[])
const attr=(n,name)=>n?.getAttributeNS(W,name)||n?.getAttribute('w:'+name)||n?.getAttribute(name)||''
const val=n=>attr(n,'val')
const rid=(n,name='id')=>n?.getAttributeNS(R,name)||n?.getAttribute('r:'+name)||''
const on=n=>!!n&&!['0','false','off'].includes(val(n))
const near=(a,v)=>a.reduce((best,n)=>Math.abs(n-v)<Math.abs(best-v)?n:best,a[0])
const contentText=n=>desc(n,'t').map(x=>x.textContent).join('')
export function unpackDocx(bytes){
 if(bytes.byteLength>12*1024*1024)throw Error('DOCX acima de 12 MB.')
 let total=0,count=0
 const entries=unzipSync(new Uint8Array(bytes),{filter:f=>{if(++count>2000)throw Error('DOCX com partes demais.');if(f.originalSize>24*1024*1024||(total+=f.originalSize)>48*1024*1024)throw Error('DOCX descompactado acima do limite.');if(/(^|\/)\.\.(\/|$)|\\|^\//.test(f.name))throw Error('Caminho de pacote inválido.');return /^word\/|^\[Content_Types\]\.xml$/.test(f.name)}})
 if(!entries['word/document.xml']||!entries['[Content_Types].xml'])throw Error('Não é um DOCX Word válido.')
 if(Object.keys(entries).some(k=>/vbaProject|activeX|embeddings\//i.test(k)))throw Error('DOCX com macros ou objetos incorporados não é suportado.')
 return entries
}
export async function importDocx(bytes){
 const files=unpackDocx(bytes),warn=new Set(),xml=path=>{
  if(!files[path])return null
  const s=strFromU8(files[path]);if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('XML com entidades externas não permitido.')
  const d=new DOMParser().parseFromString(s,'application/xml');if(d.getElementsByTagName('parsererror').length)throw Error('XML do DOCX inválido.');return d
 }
 const main=xml('word/document.xml'),root=child(main.documentElement,'body');if(!root)throw Error('Corpo do DOCX ausente.')
 const rels=new Map(desc(xml('word/_rels/document.xml.rels'),'Relationship').map(n=>[n.getAttribute('Id'),{target:n.getAttribute('Target'),external:n.getAttribute('TargetMode')==='External'}]))
 const parts=xml('word/footnotes.xml'),footnotes=new Map(desc(parts,'footnote').map(n=>[attr(n,'id'),contentText(n).trim()]))
 const nums=xml('word/numbering.xml'),abstract=new Map(desc(nums,'abstractNum').map(n=>[attr(n,'abstractNumId'),n])),numMap=new Map(desc(nums,'num').map(n=>[attr(n,'numId'),abstract.get(val(child(n,'abstractNumId')))]))
 const styleMap=new Map(desc(xml('word/styles.xml'),'style').map(n=>[attr(n,'styleId'),n]))
 const page={...DEFAULT_PAGE},margins={...DEFAULT_MARGINS},sect=child(root,'sectPr')
 const size=child(sect,'pgSz');if(size){page.orientation=Number(attr(size,'w'))>Number(attr(size,'h'))?'landscape':'portrait';const letter=pageDimensions(page.orientation,'letter');if(Math.abs(mm(attr(size,'w'))-letter.width)<2&&Math.abs(mm(attr(size,'h'))-letter.height)<2)page.paper='letter';const dim=pageDimensions(page.orientation,page.paper);if(Math.abs(mm(attr(size,'w'))-dim.width)>2||Math.abs(mm(attr(size,'h'))-dim.height)>2)warn.add('Tamanho de papel adaptado para A4.')}
 for(const k of Object.keys(margins)){const raw=attr(child(sect,'pgMar'),k);if(raw){const v=mm(raw);margins[k]=clamp(v,10,50);if(v!==margins[k])warn.add('Margens adaptadas aos limites do editor.')}}
 function targetPart(ref){const r=rels.get(rid(ref));return r&&!r.external&&/^(?:\/word\/)?[A-Za-z0-9_.-]+\.xml$/.test(r.target)?(r.target.startsWith('/')?r.target.slice(1):'word/'+r.target):null}
 for(const [key,tag] of [['header','headerReference'],['footer','footerReference']]){
  const ref=kids(sect,tag).find(n=>attr(n,'type')==='default')||child(sect,tag),path=targetPart(ref)
  if(path){const d=xml(path);if(desc(d,'drawing').length||desc(sect,'titlePg').length)warn.add('Imagens de cabeçalho/rodapé e configuração de primeira página não são importadas; configure a identidade documental.');const nodes=desc(d,'t').filter(n=>!Array.from((function*(a){while(a){yield a;a=a.parentElement}})(n)).some(a=>a.localName==='fldSimple'));let s=nodes.map(n=>n.textContent).join('').trim();if(key==='footer'){page.numbering=desc(d,'fldSimple').some(n=>/\bPAGE\b/i.test(attr(n,'instr')))||desc(d,'instrText').some(n=>/\bPAGE\b/i.test(n.textContent));if(page.numbering)s=s.replace(/\s*\/\s*$/,'').trim()}if(s.length>80)warn.add('Cabeçalho/rodapé limitado a 80 caracteres.');page[key]=s.replace(/[\u0000-\u001f]/g,' ').slice(0,80)}
 }
 async function readRun(n,link){
  const rp=child(n,'rPr'),marks=[]
  if(on(child(rp,'b')))marks.push(schema.marks.strong.create())
  if(on(child(rp,'i')))marks.push(schema.marks.em.create())
  if(child(rp,'u')&&val(child(rp,'u'))!=='none')marks.push(schema.marks.underline.create())
  const family=attr(child(rp,'rFonts'),'ascii')||attr(child(rp,'rFonts'),'hAnsi');if(family){if(FONTS.includes(family))marks.push(schema.marks.font.create({family}));else warn.add('Fontes não disponíveis substituídas pela fonte padrão.')}
  const s=Number(val(child(rp,'sz')))/2;if(s>0){marks.push(schema.marks.size.create({pt:near(SIZES,s)}));if(!SIZES.includes(s))warn.add('Tamanhos de fonte aproximados.')}
  if(link)marks.push(schema.marks.link.create({href:link}))
  const out=[]
  if(val(child(rp,'rStyle'))==='MinutaCitation'){const text=contentText(n).trim();if(text)out.push(schema.nodes.citation.create({text:text.slice(0,500)}));return out}
  for(const x of Array.from(n.children)){
   if(x.localName==='t'&&x.textContent)out.push(schema.text(x.textContent,marks))
   else if(x.localName==='tab')out.push(schema.text('\t',marks))
   else if(x.localName==='br'||x.localName==='cr'){if(attr(x,'type')==='page')out.push('PAGE');else out.push(schema.nodes.hard_break.create())}
   else if(x.localName==='footnoteReference'){const text=footnotes.get(attr(x,'id'));if(text){if(text.length>220)warn.add('Notas longas foram limitadas a 220 caracteres.');out.push(schema.nodes.footnote.create({text:text.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,220)}))}else warn.add('Referência de nota sem conteúdo.')}
   else if(x.localName==='drawing'){
    const b=desc(x,'blip')[0],r=rels.get(rid(b,'embed')),path=r&&!r.external&&/^media\/[A-Za-z0-9_.-]+$/.test(r.target)?'word/'+r.target:null
    if(!path||!files[path]){warn.add('Imagem externa ou indisponível não importada.');continue}
    const ext=path.split('.').pop().toLowerCase(),type={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}[ext]
    try{if(!type)throw Error();let data;const file=new File([files[path]],path,{type});if(type==='image/jpeg'){const raw='data:image/jpeg;base64,'+btoa(Array.from(files[path],b=>String.fromCharCode(b)).join(''));if(safeImage(raw)){const bitmap=await createImageBitmap(file);try{if(bitmap.width<=1600&&bitmap.height<=1600)data={src:raw,width:bitmap.width,height:bitmap.height}}finally{bitmap.close()}}}if(!data)data=await encodeLocalImage(file);const alt=(desc(x,'docPr')[0]?.getAttribute('descr')||'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,160);out.push(schema.nodes.image.create({...data,alt}))}catch{warn.add('Imagem não compatível ou grande demais não importada.')}
   }
  }
  return out
 }
 async function paragraph(n){
  if(desc(n,'pict').length||desc(n,'object').length||desc(n,'math').length||desc(n,'instrText').length)warn.add('Figuras VML, fórmulas e campos complexos não são integralmente importados.')
  const pp=child(n,'pPr'),styleId=val(child(pp,'pStyle')),st=styleMap.get(styleId),sp=child(st,'pPr'),get=name=>child(pp,name)||child(sp,name)
  const a={...DEFAULT_PARAGRAPH},style=Object.keys(styles).find(k=>styles[k].toLowerCase()===styleId.toLowerCase())
  if(style)a.style=style;else if(styleId)warn.add('Estilos personalizados convertidos para Normal.')
  const align=val(get('jc'));if(['left','right','center','both'].includes(align))a.align=align==='both'?'justify':align
  const ind=get('ind');if(ind){for(const [k,from,max] of [['leftMm','left',50.8],['rightMm','right',40],['firstMm','firstLine',30]])if(attr(ind,from))a[k]=clamp(mm(attr(ind,from)),0,max);if(attr(ind,'hanging'))warn.add('Recuo suspenso não suportado.')}
  const spacing=get('spacing');if(spacing){if(attr(spacing,'before'))a.before=clamp(Number(attr(spacing,'before'))/20,0,36);if(attr(spacing,'after'))a.after=clamp(Number(attr(spacing,'after'))/20,0,36);if(attr(spacing,'line')){a.line=near(LINE_SPACING,Number(attr(spacing,'line'))/240);if(attr(spacing,'lineRule')&&attr(spacing,'lineRule')!=='auto')warn.add('Espaçamento fixo convertido para proporcional.')}}
  const tab=child(get('tabs'),'tab');if(tab&&attr(tab,'pos'))a.tabMm=near(TAB_MM,mm(attr(tab,'pos')))
  a.pageBreakBefore=on(get('pageBreakBefore'));a.legalBox=attr(get('shd'),'fill').toUpperCase()==='F2F2F2'
  let groups=[[]];for(const x of Array.from(n.children)){let inline=[]
   if(x.localName==='r')inline=await readRun(x)
   else if(x.localName==='hyperlink'){const r=rels.get(rid(x)),link=r?.external&&safeLink(r.target)?r.target:null;if(!link)warn.add('Hyperlink não HTTP(S) convertido para texto.');for(const run of kids(x,'r'))inline.push(...await readRun(run,link))}
   else if(['ins','del','sdt','smartTag','fldSimple'].includes(x.localName)){warn.add('Revisões, campos ou controles avançados simplificados.');if(x.localName!=='del')for(const run of desc(x,'r'))inline.push(...await readRun(run))}
   for(const y of inline){if(y==='PAGE')groups.push([]);else groups.at(-1).push(y)}
  }
  const numPr=get('numPr'),numId=val(child(numPr,'numId')),level=Number(val(child(numPr,'ilvl')))||0
  return groups.map((g,i)=>({node:schema.nodes.paragraph.create({...a,pageBreakBefore:i>0||a.pageBreakBefore},g),numId:i===0?numId:'',level}))
 }
 const blocks=[]
 function listKind(id,level){const l=kids(numMap.get(id),'lvl').find(n=>Number(attr(n,'ilvl'))===level);return {ordered:val(child(l,'numFmt'))!=='bullet',order:Math.max(1,Math.min(1000000,Number(val(child(l,'start')))||1))}}
 // Group adjacent numbered paragraphs; nested levels become nested lists.
 let pending=[]
 function flush(){if(!pending.length)return;let index=0
  function group(level){const initial=pending[index],kind=listKind(initial.numId,level),items=[];const id=initial.numId
   while(index<pending.length){const x=pending[index];if(x.level<level||x.level===level&&x.numId!==id)break;if(x.level>level){if(!items.length){warn.add('Estrutura de lista irregular simplificada.');items.push(schema.nodes.list_item.create(null,[x.node]));index++}else{const nested=group(x.level),last=items.pop();items.push(last.copy(last.content.append(Fragment.from(nested))))}continue}items.push(schema.nodes.list_item.create(null,[x.node]));index++}
   return (kind.ordered?schema.nodes.ordered_list:schema.nodes.bullet_list).create(kind.ordered?{order:kind.order}:null,items)
  }
  while(index<pending.length)blocks.push(group(pending[index].level));pending=[]
 }
 for(const x of Array.from(root.children)){
  if(x.localName==='p'){for(const para of await paragraph(x)){if(para.numId&&para.numId!=='0')pending.push(para);else{flush();blocks.push(para.node)}}}
  else if(x.localName==='tbl'){flush();const rows=[];let width=null
   for(const tr of kids(x,'tr')){const cells=[],header=!!child(child(tr,'trPr'),'tblHeader');let columns=0
    for(const tc of kids(tr,'tc')){if(kids(tc,'tbl').length)throw Error('Tabela aninhada não suportada; original preservado.');const p=[];for(const n of kids(tc,'p'))p.push(...(await paragraph(n)).map(q=>q.node));const span=Math.max(1,Math.min(8,Number(val(child(child(tc,'tcPr'),'gridSpan')))||1));columns+=span;if(child(child(tc,'tcPr'),'vMerge'))warn.add('Mesclagem vertical de células simplificada.');cells.push((header?schema.nodes.table_header:schema.nodes.table_cell).create({colspan:span,rowspan:1,colwidth:null},p.length?p:[schema.nodes.paragraph.create()]))}
    if(!cells.length||columns>8||width!==null&&columns!==width)throw Error('Tabela irregular ou com mais de 8 colunas; original preservado.');width=columns;rows.push(schema.nodes.table_row.create(null,cells))
   }
   if(rows.length>20)throw Error('Tabela acima de 20 linhas; original preservado.');if(rows.length)blocks.push(schema.nodes.table.create(null,rows))
  }else if(x.localName!=='sectPr')warn.add('Elemento de documento avançado não importado: '+x.localName)
 }
 flush();if(!blocks.length)throw Error('Documento sem conteúdo compatível.')
 if(desc(root,'sectPr').length>1)warn.add('Múltiplas seções foram convertidas para uma única configuração de página.')
 const doc=schema.nodes.doc.create({margins,page},blocks);documentPayload(doc);return {doc,warnings:[...warn]}
}
