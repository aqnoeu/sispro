
export const DEFAULT_PAGE=Object.freeze({orientation:'portrait',header:'',footer:'',numbering:false})
export const PAGE_GAP=24
export const ZOOM_LEVELS=[50,60,75,90,100,110,125,150,175,200]
export const pageDimensions=(orientation,paper='a4')=>{const width=paper==='letter'?215.9:210,height=paper==='letter'?279.4:297;return orientation==='landscape'?{width:height,height:width}:{width,height}}
const text=v=>typeof v==='string'&&v.length<=80&&!/[\r\n\u0000-\u001f]/.test(v)
export function isPageSettings(v){
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>['orientation','header','footer','numbering','paper'].includes(k))&&(v.paper===undefined||['a4','letter'].includes(v.paper))&&['portrait','landscape'].includes(v.orientation)&&text(v.header)&&text(v.footer)&&typeof v.numbering==='boolean'
}
// CSS multicol overflow is measured in the actual browser layout, not by words or an estimated line count.
export function pageCountFromOverflow(scrollWidth,clientWidth,gap=PAGE_GAP){
 if(!Number.isFinite(scrollWidth)||!Number.isFinite(clientWidth)||clientWidth<=0)return 1
 return Math.max(1,1+Math.round(Math.max(0,scrollWidth-clientWidth)/(clientWidth+gap)))
}
