import {exportCsv, parseCsv, validateActivity} from './productivity.mjs'
const header = ['Data', 'Categoria', 'Processo', 'Parte', 'Atividade']
const columns = r => [r.data,r.categoria,r.processo,r.parte,r.atividade]
const xml = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[<>&'"]/g,
  char=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'})[char])
export function makeSheetXml(rows) {
  return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+
    [header,...rows.map(columns)].map((r,index)=>'<row r="'+(index+1)+'">'+
      r.map((v,i)=>'<c r="'+String.fromCharCode(65+i)+(index+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>').join('')+
    '</sheetData></worksheet>'
}
export async function workbookBytes(rows, zipModule) {
  const {zipSync,strToU8}=zipModule ?? await import('fflate')
  const manifest='<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
  const rel=(type,target)=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/'+type+'" Target="'+target+'"/></Relationships>'
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml':manifest,
    '_rels/.rels':rel('officeDocument','xl/workbook.xml'),
    'xl/_rels/workbook.xml.rels':rel('worksheet','worksheets/sheet1.xml'),
    'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Produtividade" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/worksheets/sheet1.xml':makeSheetXml(rows)
  }).map(([k,v])=>[k,strToU8(v)])))
}
export function spreadsheetDate(value,date1904=false) {
 const src=String(value??'').trim(), br=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(src)
 if(br)return br[3]+'-'+br[2]+'-'+br[1]
 if(!/^\d{1,7}$/.test(src))return src
 const serial=Number(src)
 if(serial<0||serial>2_957_000||!date1904&&serial===60)throw Error('Data inválida na planilha.')
 const origin=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,31)
 const offset=!date1904&&serial>60?serial-1:serial
 return new Date(origin+offset*86_400_000).toISOString().slice(0,10)
}
export async function parseProductivityFile(file) {
  if (!file || file.size > 1_000_000) throw Error('Escolha um arquivo de até 1 MB.')
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text())
  if (!/\.xlsx$/i.test(file.name)) throw Error('Formato aceito: CSV ou XLSX.')
  const {unzipSync,strFromU8}=await import('fflate')
  const tab='xl/worksheets/sheet1.xml',strings='xl/sharedStrings.xml',book='xl/workbook.xml'
  const zip=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:f=>([tab,strings,book].includes(f.name))&&f.originalSize<=1_000_000})
  const dom=bytes=>{
    if (!bytes) throw Error('Planilha principal não encontrada.')
    const source=strFromU8(bytes)
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error('Planilha inválida.')
    const out=new DOMParser().parseFromString(source,'application/xml')
    if (out.querySelector('parsererror')) throw Error('Planilha inválida.')
    return out
  }
  const date1904=Boolean(zip[book]&&['true','1'].includes(dom(zip[book]).getElementsByTagNameNS('*','workbookPr')[0]?.getAttribute('date1904')))
  const shared=zip[strings]?[...dom(zip[strings]).getElementsByTagNameNS('*','si')].map(node=>[...node.getElementsByTagNameNS('*','t')].map(n=>n.textContent).join('')):[]
  const rows=[...dom(zip[tab]).getElementsByTagNameNS('*','row')]
  if (rows.length>251) throw Error('Limite de 250 linhas por arquivo.')
  const values=rows.map(row=>{
    const result=['','','','','']
    for (const cell of row.getElementsByTagNameNS('*','c')) {
      const match=/^([A-E])\d+$/.exec(cell.getAttribute('r')||'')
      if (!match || cell.getElementsByTagNameNS('*','f').length) throw Error('Use cinco colunas e apenas valores, sem fórmulas.')
      const pos=match[1].charCodeAt(0)-65, raw=cell.getElementsByTagNameNS('*','v')[0]?.textContent??''
      result[pos]=cell.getAttribute('t')==='s'?shared[Number(raw)]??'':cell.getAttribute('t')==='inlineStr'?[...cell.getElementsByTagNameNS('*','t')].map(n=>n.textContent).join(''):raw
    }
    return result
  })
  if (values.shift()?.join(';')!==header.join(';')) throw Error('Cabeçalho incompatível.')
  return values.filter(r=>r.some(Boolean)).map(r=>validateActivity({data:spreadsheetDate(r[0],date1904),categoria:r[1],processo:r[2],parte:r[3],atividade:r[4]}))
}
export async function makeReportPdf(month, summary, pdfModule) {
  const {PDFDocument,StandardFonts,rgb} = pdfModule ?? await import('pdf-lib')
  const doc=await PDFDocument.create(), regular=await doc.embedFont(StandardFonts.Helvetica), bold=await doc.embedFont(StandardFonts.HelveticaBold)
  const color=rgb(22/255,50/255,79/255)
  const safe=value=>Array.from(String(value)).map(char=>{try{regular.encodeText(char);return char}catch{return '?'}}).join('')
  let y,page
  const startPage=()=>{
    page=doc.addPage([595.28,841.89]);y=788
    line('Central Inteligente de Processos',14,bold);line('Produtividade do gabinete · '+month,12,bold);y-=10
  }
  function line(value,size=11,font=regular) { page.drawText(safe(value),{x:48,y,size,font,color,maxWidth:495});y-=18 }
  startPage()
  line('Judiciais: '+summary.judicial+'   Extrajudiciais: '+summary.extrajudicial+'   Total: '+summary.total,12,bold);y-=12
  for(const [label,count] of summary.activities) {
    const source=safe(label), lines=[]
    let rest=source
    while(rest) {
      let end=rest.length
      while(end>1&&regular.widthOfTextAtSize(rest.slice(0,end),11)>460)end--
      lines.push(rest.slice(0,end));rest=rest.slice(end)
    }
    for(let i=0;i<lines.length;i++){if(y<80) startPage();line(lines[i]+(i===lines.length-1?' · '+count:''))}
  }
  return doc.save()
}
export {exportCsv}
