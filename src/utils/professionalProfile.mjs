export const BRAZIL_UFS=Object.freeze('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '))
export function normalizeProfessional(value={}){
 const field=(key,max)=>{const v=value[key]??'';if(typeof v!=='string'||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw Error('Dados profissionais inválidos.');return v.trim()}
 const name=field('name',160),position=field('position',120),oab=field('oab',20),uf=field('uf',2).toUpperCase()
 if((oab||uf)&&(!/^\d{1,12}[A-Za-z]?$/.test(oab)||!BRAZIL_UFS.includes(uf)))throw Error('Informe número e UF da OAB.')
 if(value.autoSignature===true&&!name)throw Error('Informe o nome para usar a assinatura automática.')
 return {name,position,oab,uf,autoSignature:value.autoSignature===true}
}
export function signatureLines(value){
 const p=normalizeProfessional(value)
 return p.autoSignature&&p.name?[p.name,p.position,p.oab?'OAB/'+p.uf+' '+p.oab:''].filter(Boolean):[]
}
