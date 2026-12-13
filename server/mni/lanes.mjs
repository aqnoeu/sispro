// Operator-provisioned bindings. Never accept credentials, recipient, or endpoint from a request.
export const isInstitutionId = value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
export function loadMniLanes(env){
 const multiple=env.MNI_222_NOTICE_BINDINGS
 const legacy=env.MNI_222_NOTICE_BINDING
 if(multiple&&legacy)throw Error('Conflicting MNI configuration')
 const rows=multiple?JSON.parse(multiple):legacy?[JSON.parse(legacy)]:[]
 if(!Array.isArray(rows)||rows.length>128)throw Error('Invalid MNI bindings')
 const byInstitution=new Map()
 for(const b of rows){
  if(!b||b.court!=='TJES'||!['1','2'].includes(b.degree)||!isInstitutionId(b.institution)||
     !isInstitutionId(b.distributor)||typeof b.recipient!=='string'||!/^[0-9A-Z]{14}$/.test(b.recipient)||
     typeof b.idConsultante!=='string'||!b.idConsultante||b.idConsultante.length>256||
     typeof b.senhaConsultante!=='string'||!b.senhaConsultante||b.senhaConsultante.length>512||
     typeof b.endpoint!=='string')throw Error('Invalid MNI binding')
  const endpoint=new URL(b.endpoint)
  if(endpoint.protocol!=='https:'||!endpoint.hostname.endsWith('.tjes.jus.br')||
     endpoint.username||endpoint.password||endpoint.port||endpoint.hash||endpoint.search)throw Error('Invalid MNI endpoint')
  const institution=b.institution.toLowerCase()
  const lanes=byInstitution.get(institution)||[]
  if(lanes.some(x=>x.court===b.court&&x.degree===b.degree))throw Error('Duplicate MNI lane')
  lanes.push(Object.freeze({institution,distributor:b.distributor.toLowerCase(),court:b.court,degree:b.degree,
   recipient:b.recipient,idConsultante:b.idConsultante,senhaConsultante:b.senhaConsultante,
   endpoint:endpoint.href,separatedScience:b.separatedScience===true}))
  byInstitution.set(institution,lanes)
 }
 for(const lanes of byInstitution.values())Object.freeze(lanes)
 return byInstitution
}

export async function runInstitutionMniLanes(lanes,run){
 // Never pool lanes across institutions. The result projection excludes binding fields.
 if(!lanes?.length||lanes.some(x=>x.institution!==lanes[0].institution))throw Error('Invalid MNI lane scope')
 if(lanes.length===1)return run(lanes[0])
 const settled=await Promise.allSettled(lanes.map(b=>Promise.resolve().then(()=>run(b))))
 const result={added:0,existing:0,skipped:0,connections:[]}
 for(const [idx,r] of settled.entries()){
  const {court,degree}=lanes[idx]
  result.connections.push({court,degree,status:r.status==='rejected'?'failed':r.value.autos?.partial?'partial':'ok'})
  if(r.status==='rejected')continue
  for(const key of ['added','existing','skipped'])result[key]+=r.value[key]
  if(r.value.autos){
   result.autos??={processed:0,partial:0,files:0}
   for(const key of Object.keys(result.autos))result.autos[key]+=r.value.autos[key]
  }
 }
 if(settled.every(r=>r.status==='rejected'))throw Error('MNI lanes unavailable')
 return result
}
