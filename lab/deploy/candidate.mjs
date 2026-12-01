import {readdir,readFile,writeFile,mkdir,cp,stat,lstat} from 'node:fs/promises'
import {resolve,join,relative} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
export const MAX_ASSET=25*1024*1024, MAX_FILES=20000, MAX_WORKER=3*1024*1024
const hash=b=>createHash('sha256').update(b).digest('hex')
export const validSha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)
export function validateMetadata(m){
 assert.equal(m.main_module,'worker.mjs');assert.equal(m.assets.config.run_worker_first,true);assert.equal(m.assets.config.not_found_handling,'none');assert.ok(!m.assets.jwt);assert.deepEqual(m.migrations.new_sqlite_classes,['LabSession','LabRateLimit'])
 assert.deepEqual(m.bindings.filter(b=>b.type==='durable_object_namespace').map(b=>[b.name,b.class_name]),[['LAB_SESSIONS','LabSession'],['LAB_RATE','LabRateLimit']])
 assert.equal(m.bindings.filter(b=>b.type==='assets'&&b.name==='ASSETS').length,1)
 assert.deepEqual(m.bindings.filter(b=>b.type==='plain_text').map(b=>b.name).sort(),['LAB_AUTH_ENABLED','LAB_WORKSPACE_READ_ENABLED','LAB_COPY_ENABLED','LAB_PRIVATE_FILES_ENABLED','LAB_DRIVE_READ_ENABLED'].sort())
 assert.equal(m.bindings.length,8);assert.ok(m.bindings.filter(b=>b.type==='plain_text').every(b=>b.text==='disabled'))
 assert.equal(m.observability.enabled,false)
}
async function walk(root,dir=root){
 const rows=[]
 for(const e of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
  const p=join(dir,e.name),name=relative(root,p).split('\\').join('/')
  assert.ok(!name.split('/').some(x=>x.startsWith('.')||x==='node_modules'||x==='release')&&!/\.(map|pem|key|pfx|p12|env)$/i.test(name),'Unexpected artifact path: '+name)
  assert.ok(!e.isSymbolicLink(),'Symlink forbidden')
  if(e.isDirectory())rows.push(...await walk(root,p));else{assert.ok(e.isFile());rows.push({name,p})}
 }
 return rows
}
async function list(root,max=MAX_ASSET){
 const rows=await walk(root);assert.ok(rows.length<=MAX_FILES,'Asset count exceeds Free limit')
 return Promise.all(rows.map(async({name,p})=>{const s=await stat(p);assert.ok(s.size<=max,'File exceeds limit: '+name);const b=await readFile(p);if(/\.(?:js|mjs|html|json|css|txt)$/i.test(name))assert.ok(!/sb_secret_[\w-]{16,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|fixture-token-private/.test(b.toString('utf8')),'Unexpected secret pattern in '+name);return {path:name,size:b.length,sha256:hash(b)}}))
}
export function checkPromotion({ref,repository,event,sha,approvedSha,latestLab,mainIsAncestor,ciPassed,hostingAuthorized,environmentProtected}){
 return repository==='aqnoeu/sispro'&&ref==='refs/heads/lab'&&event==='push'&&validSha(sha)&&sha===approvedSha&&sha===latestLab&&mainIsAncestor===true&&ciPassed===true&&hostingAuthorized===true&&environmentProtected===true
}
export async function buildCandidate({dist,worker,metadata,out,sha,tree}){
 assert.ok(validSha(sha)&&validSha(tree));const m=JSON.parse(await readFile(metadata,'utf8'));validateMetadata(m)
 const html=await readFile(join(dist,'index.html'),'utf8');assert.match(html,/<title>Lab<\/title>/);assert.ok(html.includes("connect-src 'self';")&&!html.includes('supabase.co'))
 const assets=await list(dist);assert.ok(assets.length>0);const wb=await readFile(worker);assert.ok(wb.length>0&&wb.length<=MAX_WORKER,'Worker exceeds conservative 3 MiB budget')
 assert.ok(!/sb_secret_[\w-]{16,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(wb.toString()))
 await mkdir(out,{recursive:false});await cp(dist,join(out,'assets'),{recursive:true,errorOnExist:true});await cp(worker,join(out,'worker.mjs'));await cp(metadata,join(out,'cloudflare-metadata.json'))
 const manifest={schema:1,kind:'lab-candidate-not-authorized',repository:'aqnoeu/sispro',sha,tree,assets,worker:{size:wb.length,sha256:hash(wb)},metadataSha256:hash(await readFile(metadata))}
 await writeFile(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');await verifyCandidate(out,sha,tree);return manifest
}
export async function verifyCandidate(out,sha,tree){
 assert.ok(validSha(sha)&&validSha(tree));const m=JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));assert.equal(m.kind,'lab-candidate-not-authorized');assert.equal(m.repository,'aqnoeu/sispro');assert.equal(m.sha,sha);assert.equal(m.tree,tree)
 assert.deepEqual((await readdir(out)).sort(),['assets','cloudflare-metadata.json','manifest.json','worker.mjs'])
 const metadata=await readFile(join(out,'cloudflare-metadata.json'));validateMetadata(JSON.parse(metadata));assert.equal(hash(metadata),m.metadataSha256)
 const worker=await readFile(join(out,'worker.mjs'));assert.ok(worker.length<=MAX_WORKER);assert.deepEqual(m.worker,{size:worker.length,sha256:hash(worker)})
 assert.deepEqual(await list(join(out,'assets')),m.assets);return m
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [op,out]=process.argv.slice(2),sha=process.env.LAB_BUILD_SHA,tree=process.env.LAB_BUILD_TREE
 if(op==='pack'){const m=await buildCandidate({dist:'dist',worker:'.lab-build/worker.mjs',metadata:'lab/deploy/cloudflare-metadata.json',out,sha,tree});console.log('Lab candidate:',m.sha,'assets:',m.assets.length,'bytes:',m.assets.reduce((s,x)=>s+x.size,0),'largest:',Math.max(...m.assets.map(x=>x.size)),'worker bytes:',m.worker.size)}
 else if(op==='verify'){await verifyCandidate(out,sha,tree);console.log('Lab candidate digest verification passed')}
 else throw Error('Unsupported action')
}
