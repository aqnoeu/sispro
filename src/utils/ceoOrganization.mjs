export const institutionalRoles=['Procurador-Geral','Assessor do Procurador-Geral','Procurador','Assessor','Estagiário']
export const internalRoles=['Recursos Humanos','Moderador','Comercial']
export const normalize=s=>String(s||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR')
export const titleName=s=>String(s||'').trim().toLocaleLowerCase('pt-BR').replace(/(^|[\s-])\p{L}/gu,m=>m.toLocaleUpperCase('pt-BR')).replace(/\s+/g,' ')
export const acronymOf=i=>i?.acronym||(/estado|\bpge\b/i.test(i?.name||'')?'PGE':'PGM')
export const cabinetName=(name,role,i)=>role==='Procurador'?'Dr. '+titleName(name):'Gabinete '+acronymOf(i)
export const isLeadership=(name,i)=>normalize(name)===normalize('Gabinete '+acronymOf(i))||normalize(name)===normalize('Gabinete do '+acronymOf(i))||normalize(name)===normalize('Gabinete da '+acronymOf(i))
export const sortCabinets=(rows,i)=>[...rows].sort((a,b)=>Number(isLeadership(b.name,i))-Number(isLeadership(a.name,i))||a.name.localeCompare(b.name,'pt-BR'))
export const filterCabinets=(rows,sector)=>sector==='all'?rows:rows.filter(g=>g.sector_id===sector)
