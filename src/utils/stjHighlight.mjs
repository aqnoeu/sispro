// Formatting for display only; never change the original citation.
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
export function stjParagraphs(value){
 return String(value??'').trim().split(/\r?\n\s*\r?\n|\r?\n(?=[ \t]*(?:\d+[.)]|[IVXLCDM]+\s*[-–.])\s)/u).map(p=>p.replace(/\s+/g,' ').trim()).filter(Boolean)
}
export function highlightSTJ(value,query){
 const original=String(value??'')
 const terms=[...fold(String(query??'')).matchAll(/"([^"]+)"|([^\s"]+)/g)].map(m=>m[1]||m[2]).filter(Boolean)
 let normalized='',positions=[]
 for(const m of original.matchAll(/\P{M}\p{M}*|\p{M}+/gu)){
  const start=m.index,end=start+m[0].length
  const piece=m[0].normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  if(!piece)continue
  if(/^\s+$/u.test(piece)){
   if(normalized.endsWith(' ')){positions[positions.length-1].end=end;continue}
   normalized+=' ';positions.push({start,end});continue
  }
  normalized+=piece
  for(let i=0;i<piece.length;i++)positions.push({start,end})
 }
 const ranges=[]
 for(const term of terms){
  for(let i=normalized.indexOf(term);i!==-1;i=normalized.indexOf(term,i+1)){
   ranges.push({start:positions[i].start,end:positions[i+term.length-1].end})
  }
 }
 ranges.sort((a,b)=>a.start-b.start||a.end-b.end)
 const merged=[]
 for(const range of ranges){
  const previous=merged.at(-1)
  if(previous&&range.start<=previous.end)previous.end=Math.max(previous.end,range.end)
  else merged.push({...range})
 }
 const parts=[]
 let cursor=0
 for(const range of merged){
  if(range.start>cursor)parts.push({text:original.slice(cursor,range.start),match:false})
  parts.push({text:original.slice(range.start,range.end),match:true});cursor=range.end
 }
 if(cursor<original.length)parts.push({text:original.slice(cursor),match:false})
 return parts
}
