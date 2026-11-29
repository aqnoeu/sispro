
import {validIdentity} from './documentIdentity.mjs'
export const DEFAULT_PAGE=Object.freeze({orientation:'portrait',header:'',footer:'',numbering:false})
export const PAGE_GAP=24
export const ZOOM_LEVELS=[50,60,75,90,100,110,125,150,175,200]
export const pageDimensions=(orientation,paper='a4')=>{const width=paper==='letter'?215.9:210,height=paper==='letter'?279.4:297;return orientation==='landscape'?{width:height,height:width}:{width,height}}
const text=v=>typeof v==='string'&&v.length<=80&&!/[\r\n\u0000-\u001f]/.test(v)
export function isPageSettings(v){
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['orientation','header','footer','numbering','paper','identity'].includes(k))&&(v.paper===undefined||['a4','letter'].includes(v.paper))&&['portrait','landscape'].includes(v.orientation)&&text(v.header)&&text(v.footer)&&typeof v.numbering==='boolean'&&(v.identity===undefined||validIdentity(v.identity))
}
// CSS multicol overflow is measured in the actual browser layout, not by words or an estimated line count.
export function pageCountFromOverflow(scrollWidth,clientWidth,gap=PAGE_GAP){
 if(!Number.isFinite(scrollWidth)||!Number.isFinite(clientWidth)||clientWidth<=0)return 1
 return Math.max(1,1+Math.round(Math.max(0,scrollWidth-clientWidth)/(clientWidth+gap)))
}

// Wrapped multicol columns preserve a single editable document. Older engines keep the tested horizontal layout.
export const supportsVerticalPages=()=>typeof CSS!=='undefined'&&CSS.supports('column-wrap','wrap')&&CSS.supports('column-height','100px')
export function pageCountFromHeight(height,pageHeight,gap=PAGE_GAP){
 if(!Number.isFinite(height)||!Number.isFinite(pageHeight)||pageHeight<=0)return 1
 return Math.max(1,Math.ceil((height+gap-1)/(pageHeight+gap)))
}
export function measurePageLayout(editor,firstFrame,zoom,vertical){
 const rect=editor.getBoundingClientRect(),scale=zoom/100,gap=PAGE_GAP*scale
 const frame=firstFrame?.getBoundingClientRect()
 const width=frame?.width||rect.width,height=frame?.height||rect.height
 const step=(vertical?height:width)+gap
 const count=vertical?pageCountFromHeight(rect.height,height,gap):pageCountFromOverflow(editor.scrollWidth,editor.clientWidth)
 const pageIndex=r=>Math.max(0,Math.min(count-1,Math.floor(((vertical?r.top-rect.top:r.left-rect.left)+scale)/step)))
 return {rect,scale,gap,width,height,step,count,vertical,pageIndex}
}
