
export const IDENTITY_IMAGE_LIMIT=110000
export const IDENTITY_SLOTS=['header','footer']
const range=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b
export const identityImageValid=v=>typeof v==='string'&&v.length<=IDENTITY_IMAGE_LIMIT&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(v)&&(v.length-'data:image/jpeg;base64,'.length)%4===0
export function validIdentitySlot(v){
 return v===null||!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===8&&identityImageValid(v.src)&&Number.isInteger(v.width)&&range(v.width,1,1000)&&Number.isInteger(v.height)&&range(v.height,1,1000)&&range(v.widthMm,10,260)&&range(v.heightMm,2,42)&&range(v.offsetMm,2,15)&&['left','center','right'].includes(v.align)&&['all','first'].includes(v.pages)
}
export function validIdentity(v){
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>IDENTITY_SLOTS.includes(k)||k==='numbering')&&IDENTITY_SLOTS.every(k=>!Object.hasOwn(v,k)||validIdentitySlot(v[k]))&&(!Object.hasOwn(v,'numbering')||typeof v.numbering==='boolean')
}
export function validateIdentity(v){if(!validIdentity(v))throw Error('Identidade documental inválida. Confira imagens e dimensões.');return v}
export function effectiveIdentity(entries=[]){
 const result={}
 for(const scope of ['institution','cabinet','personal']){
  const models=entries.filter(e=>e.kind==='model'&&e.scope===scope&&e.payload?.petition?.general===true)
  if(models.length>1)throw Error('Existe mais de um padrão geral neste escopo.')
  const identity=models[0]?.payload?.petition?.identity
  if(identity!==undefined)Object.assign(result,validateIdentity(identity))
 }
 return result
}
// Same physical layout for the editor, preview, PDF and Word. Always fit inside the
// margin, leaving room for legacy running text and page numbering; never distort.
export function identityGeometry(slot,page,margins,dim){
 const image=page.identity?.[slot]
 if(!image)return null
 const margin=slot==='header'?margins.top:margins.bottom
 const hasText=!!(page[slot]||(slot==='footer'&&page.numbering))
 const reserve=hasText?7:0
 const offset=Math.min(image.offsetMm,Math.max(2,margin-reserve-3))
 const maxH=Math.max(.5,margin-offset-reserve-1)
 const maxW=Math.max(.5,dim.width-margins.left-margins.right)
 const factor=Math.min(image.widthMm/image.width,image.heightMm/image.height,maxW/image.width,maxH/image.height)
 const width=image.width*factor,height=image.height*factor
 const left=margins.left+(image.align==='right'?maxW-width:image.align==='center'?(maxW-width)/2:0)
 return {src:image.src,width,height,left,offset,align:image.align,pages:image.pages,reserve,hasText}
}
export function identityVisible(geometry,index){return !!geometry&&(geometry.pages==='all'||index===0)}
