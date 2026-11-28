
export const PAGE={width:210,height:297}
export const DEFAULT_MARGINS=Object.freeze({top:25,right:25,bottom:25,left:25})
export const PARAGRAPH_STYLES=['normal','title','heading1','heading2','quote']
export const LINE_SPACING=[1,1.15,1.5,2,2.5,3]
export const SPACING_PT=[0,3,6,8,12,18,24,36]
export const TAB_MM=[5,10,12.5,15,20,25]
export const isNumberBetween=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
export const isMargin=v=>isNumberBetween(v,10,50)
export const isMargins=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===4&&Object.keys(DEFAULT_MARGINS).every(k=>Object.hasOwn(v,k)&&isMargin(v[k]))
export const isLeft=v=>v===null||isNumberBetween(v,0,50.8)
export const isRight=v=>isNumberBetween(v,0,40)
export const isFirst=v=>isNumberBetween(v,0,30)
export const isSpace=v=>v===null||isNumberBetween(v,0,36)
export const isLine=v=>LINE_SPACING.includes(v)
export const isTab=v=>TAB_MM.includes(v)
export const isStyle=v=>PARAGRAPH_STYLES.includes(v)
export const leftMm=a=>a.leftMm??a.indent*6.35
export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
export function rulerValue(kind,position,margins,paragraph,page=PAGE){
 const width=page.width,height=page.height
 const round=v=>Math.round(v*2)/2
 switch(kind){
  case 'left':return round(clamp(position,10,50))
  case 'right':return round(clamp(width-position,10,50))
  case 'top':return round(clamp(position,10,50))
  case 'bottom':return round(clamp(height-position,10,50))
  case 'indent':return round(clamp(position-margins.left,0,50))
  case 'first':return round(clamp(position-margins.left-leftMm(paragraph),0,30))
  case 'rightIndent':return round(clamp(width-margins.right-position,0,40))
  default:throw Error('Controle de régua inválido.')
 }
}
export function rulerPosition(kind,value,margins,paragraph,page=PAGE){
 switch(kind){
  case 'left':case 'top':return value
  case 'right':return page.width-value
  case 'bottom':return page.height-value
  case 'indent':return margins.left+value
  case 'first':return margins.left+leftMm(paragraph)+value
  case 'rightIndent':return page.width-margins.right-value
  default:throw Error('Controle de régua inválido.')
 }
}
