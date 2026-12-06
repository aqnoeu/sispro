// Regras de produtividade compartilhadas pelo gabinete.
export const CATEGORIES = ['Judicial', 'Extrajudicial']
export function validateActivity(row) {
  const date=String(row.data||'')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) throw Error('Data inválida.')
  if (!CATEGORIES.includes(row.categoria)) throw Error('Categoria inválida.')
  const atividade=String(row.atividade||'').trim()
  if (!atividade || atividade.length>200) throw Error('Informe a atividade.')
  return {data:date,categoria:row.categoria,atividade,processo:String(row.processo||'').trim().slice(0,100),parte:String(row.parte||'').trim().slice(0,300)}
}
export function activityKey(row) {
  return JSON.stringify([row.data,row.categoria,row.processo,row.parte,row.atividade].map(v=>String(v||'').trim().normalize('NFC').toLocaleLowerCase('pt-BR')))
}
export function summarize(rows, month) {
  const filtered=rows.filter(r=>r.data?.slice(0,7)===month)
  const judicial=filtered.filter(r=>r.categoria==='Judicial').length
  const extrajudicial=filtered.filter(r=>r.categoria==='Extrajudicial').length
  const activities=new Map()
  for(const row of filtered) activities.set(row.atividade,(activities.get(row.atividade)||0)+1)
  return {judicial,extrajudicial,total:judicial+extrajudicial,activities:[...activities.entries()].sort((a,b)=>b[1]-a[1])}
}
export function compareActivities(expected,actual) {
  const counts=new Map()
  for(const row of actual){const key=activityKey(row);counts.set(key,(counts.get(key)||0)+1)}
  const missing=[]
  for(const row of expected){const key=activityKey(row);const n=counts.get(key)||0;if(n)counts.set(key,n-1);else missing.push(row)}
  const extra=[]
  for(const row of actual){const key=activityKey(row);const n=counts.get(key)||0;if(n){extra.push(row);counts.set(key,n-1)}}
  return {missing,extra}
}
export function exportCsv(rows) {
  const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
  return '\uFEFF'+[['Data','Categoria','Processo','Parte','Atividade'],...rows.map(r=>[r.data,r.categoria,r.processo,r.parte,r.atividade])].map(r=>r.map(cell).join(';')).join('\r\n')
}
export function parseCsv(text) {
  const rows=[];let row=[],field='',quoted=false;const src=String(text).replace(/^\uFEFF/,'')
  if(src.length>2000000)throw Error('Arquivo muito grande.')
  for(let i=0;i<src.length;i++){const c=src[i];if(quoted){if(c==='"'&&src[i+1]==='"'){field+='"';i++}else if(c==='"')quoted=false;else field+=c}else if(c==='"'&&!field)quoted=true;else if(c===';'){row.push(field);field=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&src[i+1]==='\n')i++;row.push(field);if(row.some(Boolean))rows.push(row);row=[];field=''}else field+=c}
  if(quoted)throw Error('CSV inválido.')
  row.push(field);if(row.some(Boolean))rows.push(row)
  if(rows.shift()?.join(';')!=='Data;Categoria;Processo;Parte;Atividade')throw Error('Cabeçalho incompatível.')
  if(rows.length>10000)throw Error('Limite de registros excedido.')
  return rows.map(r=>{if(r.length!==5)throw Error('Colunas incompatíveis.');return validateActivity({data:r[0],categoria:r[1],processo:r[2],parte:r[3],atividade:r[4]})})
}
