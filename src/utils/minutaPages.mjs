
export const DEFAULT_PAGE=Object.freeze({orientation:'portrait',header:'',footer:'',numbering:false})
export const PAGE_GAP=24
export const ZOOM_LEVELS=[50,60,75,90,100,110,125,150,175,200]
export const pageDimensions=orientation=>orientation==='landscape'?{width:297,height:210}:{width:210,height:297}
const text=v=>typeof v==='string'&&v.length<=80&&!/[\r\n\u0000-\u001f]/.test(v)
export function isPageSettings(v){
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===4&&['portrait','landscape'].includes(v.orientation)&&text(v.header)&&text(v.footer)&&typeof v.numbering==='boolean'
}
// CSS multicol overflow is measured in the actual browser layout, not by words or an estimated line count.
export function pageCountFromOverflow(scrollWidth,clientWidth,gap=PAGE_GAP){
 if(!Number.isFinite(scrollWidth)||!Number.isFinite(clientWidth)||clientWidth<=0)return 1
 return Math.max(1,1+Math.round(Math.max(0,scrollWidth-clientWidth)/(clientWidth+gap)))
}
