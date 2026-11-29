
import {PDFDocument} from 'pdf-lib'
import {pageDimensions,measurePageLayout} from './minutaPages.mjs'
export function downloadBytes(bytes,name,type){
 const u=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)
}
export function outputName(value,ext){return (String(value||'minuta').replace(/[^a-zA-Z0-9_.-]+/g,'-').replace(/^[.-]+/,'').slice(0,100)||'minuta')+'.'+ext}
function geometry(sheet,zoom,page){
 const editor=sheet.querySelector('.ProseMirror'),frames=[...sheet.querySelectorAll('.minuta-page-frame')],layout=measurePageLayout(editor,frames[0],zoom,sheet.classList.contains('minuta-vertical-pages'))
 const {count}=layout
 if(count>100)throw Error('Exportação limitada a 100 páginas por documento.')
 if(frames.length!==count)throw Error('A paginação ainda está sendo atualizada. Tente novamente.')
 if(sheet.querySelector('.minuta-page-notes')&&[...sheet.querySelectorAll('.minuta-page-notes')].some(el=>el.scrollHeight>el.clientHeight+1))throw Error('Distribua as notas de rodapé antes de exportar ou imprimir.')
 return {editor,frames,...layout,dim:pageDimensions(page.orientation,page.paper)}
}
// Print uses the actual fragmented DOM, clipped to each physical sheet. Text remains native.
export function preparePrint(sheet,zoom,page){
 const g=geometry(sheet,zoom,page),root=document.createElement('div');root.id='minuta-print-root';root.setAttribute('aria-hidden','true')
 const css=document.createElement('style');css.textContent='@page{size:'+g.dim.width+'mm '+g.dim.height+'mm;margin:0}';root.append(css)
 const vars=['--margin-top','--margin-right','--margin-bottom','--margin-left','--page-width','--page-height','--page-gap','--notes-reserve']
 const style=getComputedStyle(sheet)
 for(const k of vars)root.style.setProperty(k,style.getPropertyValue(k))
 for(let i=0;i<g.count;i++){
  const el=document.createElement('div');el.className='minuta-print-page minuta-paged-layout'+(g.vertical?' minuta-vertical-pages':'');const frame=g.frames[i].cloneNode(true);frame.style.left='0';frame.style.top='0';el.append(frame)
  const body=document.createElement('div');body.className='minuta-print-body minuta-paper';body.style.left=g.vertical?'0':'calc(-'+i+' * (var(--page-width) + var(--page-gap)))';body.style.top=g.vertical?'calc(-'+i+' * (var(--page-height) + var(--page-gap)))':'0'
  const clone=g.editor.cloneNode(true);clone.removeAttribute('contenteditable');clone.querySelectorAll('[contenteditable]').forEach(n=>n.removeAttribute('contenteditable'));clone.querySelectorAll('.ProseMirror-selectednode,.selectedCell').forEach(n=>n.classList.remove('ProseMirror-selectednode','selectedCell'));body.append(clone);el.append(body);root.append(el)
 }
 document.body.append(root);return root
}
export function printMinuta(sheet,zoom,page){
 document.getElementById('minuta-print-root')?.remove()
 const root=preparePrint(sheet,zoom,page)
 function done(){root.remove();window.removeEventListener('afterprint',done)}
 window.addEventListener('afterprint',done,{once:true})
 try{window.print()}catch(e){done();throw e}
}
// Render the actual browser line/column geometry at 192 dpi, without network requests.
// PDF generated this way is raster; native print is available for selectable text.
export async function exportPdf(sheet,zoom,page){
 await document.fonts?.ready
 const g=geometry(sheet,zoom,page),pdf=await PDFDocument.create(),range=document.createRange(),factor=2
 const operations=g.frames.map(()=>[])
 const makeCanvas=()=>{const c=document.createElement('canvas');c.width=Math.round(g.width/g.scale*factor);c.height=Math.round(g.height/g.scale*factor);const ctx=c.getContext('2d');if(!ctx)throw Error('Memória insuficiente para gerar o PDF.');ctx.scale(factor,factor);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width/factor,c.height/factor);return {c,ctx}}
 const xy=(r,i)=>({x:(r.left-g.rect.left-(g.vertical?0:i*g.step))/g.scale,y:(r.top-g.rect.top-(g.vertical?i*g.step:0))/g.scale,w:r.width/g.scale,h:r.height/g.scale})
 const pageOf=r=>g.pageIndex(r)
 function box(r,draw){if(!r.width||!r.height)return;const i=pageOf(r);const q=xy(r,i);operations[i].push(ctx=>draw(ctx,q))}
 function text(s,r,style){if(!s.trim())return;box(r,(ctx,q)=>{
  const size=parseFloat(style.fontSize)||16;ctx.font=style.fontStyle+' '+style.fontWeight+' '+size+'px '+style.fontFamily;ctx.fillStyle=style.color;ctx.textBaseline='alphabetic'
  const metrics=ctx.measureText(s),baseline=q.y+(q.h-size)/2+(metrics.fontBoundingBoxAscent||size*.8)
  ctx.save();ctx.translate(q.x,baseline);if(metrics.width>0)ctx.scale(q.w/metrics.width,1);ctx.fillText(s,0,0);ctx.restore()
  if(style.textDecorationLine.includes('underline')||style.textDecorationLine.includes('line-through')){ctx.strokeStyle=style.color;ctx.lineWidth=Math.max(.6,size/18);ctx.beginPath();const y=style.textDecorationLine.includes('underline')?baseline+size*.1:baseline-size*.3;ctx.moveTo(q.x,y);ctx.lineTo(q.x+q.w,y);ctx.stroke()}
 })}
 function textTree(root){const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n
  while((n=walker.nextNode())){const el=n.parentElement;if(!el||el.closest('sup[data-minuta-note]'))continue;const style=getComputedStyle(el),s=n.data
   for(const match of s.matchAll(/\S+|\s+/gu)){const start=match.index,end=start+match[0].length;range.setStart(n,start);range.setEnd(n,end);const rs=[...range.getClientRects()];if(rs.length===1){text(match[0],rs[0],style);continue}
    let off=start;for(const ch of match[0]){range.setStart(n,off);off+=ch.length;range.setEnd(n,off);const r=range.getBoundingClientRect();text(ch,r,style)}
   }
  }
 }
 for(const el of g.editor.querySelectorAll('p[data-legal-box=true]'))for(const r of el.getClientRects())box(r,(ctx,q)=>{ctx.fillStyle='#F2F2F2';ctx.fillRect(q.x,q.y,q.w,q.h)})
 for(const el of g.editor.querySelectorAll('td,th'))for(const r of el.getClientRects())box(r,(ctx,q)=>{if(el.tagName==='TH'){ctx.fillStyle='#edf2f5';ctx.fillRect(q.x,q.y,q.w,q.h)}ctx.strokeStyle='#8496a3';ctx.lineWidth=.7;ctx.strokeRect(q.x,q.y,q.w,q.h)})
 for(const el of g.editor.querySelectorAll('li')){const r=el.getClientRects()[0];if(!r)continue;const list=el.parentElement,number=(Number(list.getAttribute('start'))||1)+Array.from(list.children).indexOf(el),s=list.tagName==='OL'?number+'.':'•';const st=getComputedStyle(el);box(r,(ctx,q)=>{ctx.fillStyle=st.color;ctx.font=st.fontWeight+' '+st.fontSize+' '+st.fontFamily;ctx.fillText(s,q.x-ctx.measureText(s).width-5,q.y+parseFloat(st.fontSize))})}
 for(const el of g.editor.querySelectorAll('img[data-minuta-image]')){await el.decode();box(el.getBoundingClientRect(),(ctx,q)=>ctx.drawImage(el,q.x,q.y,q.w,q.h))}
 textTree(g.editor)
 for(const el of g.editor.querySelectorAll('sup[data-note-number]'))box(el.getBoundingClientRect(),(ctx,q)=>{ctx.font='10px Arial';ctx.fillStyle='#006b9a';ctx.fillText(el.dataset.noteNumber,q.x,q.y+8)})
 for(const frame of g.frames)for(const el of frame.querySelectorAll('img[data-identity-slot]')){await el.decode();box(el.getBoundingClientRect(),(ctx,q)=>ctx.drawImage(el,q.x,q.y,q.w,q.h))}
 for(const frame of g.frames){for(const el of frame.querySelectorAll('.minuta-running-header,.minuta-running-footer,.minuta-page-notes')){textTree(el);if(el.classList.contains('minuta-page-notes'))box(el.getBoundingClientRect(),(ctx,q)=>{ctx.strokeStyle='#8496a3';ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(q.x+q.w,q.y);ctx.stroke()})}}
 for(const ops of operations){const {c,ctx}=makeCanvas();for(const op of ops)op(ctx);const bytes=await new Promise((resolve,reject)=>c.toBlob(b=>b?b.arrayBuffer().then(resolve,reject):reject(Error('Falha ao renderizar página.')),'image/png'));const image=await pdf.embedPng(bytes);const p=pdf.addPage([g.dim.width*72/25.4,g.dim.height*72/25.4]);p.drawImage(image,{x:0,y:0,width:p.getWidth(),height:p.getHeight()});c.width=1;c.height=1}
 return pdf.save()
}
