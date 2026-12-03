const {test,expect}=require('@playwright/test')
const https=require('node:https'),fs=require('node:fs'),path=require('node:path')
const {PDFDocument}=require('pdf-lib')
const origin='https://127.0.0.1:4175',uid='00000000-0000-4000-8000-000000000001',numero='0000001-00.2026.8.08.0011'
const levels={processos:3,prazos:3,autos:3,agenda:3,jurisprudencia:3}
let server,active=true,upstream=[],data,library,objects
test.use({ignoreHTTPSErrors:true})
test.beforeAll(async()=>{
 const {createGateway,LabSession,LabRateLimit}=await import('../../lab/server/gateway.mjs')
 data={processos:{p:{numero,parte:'Parte fictícia QA',ownerUid:uid,assunto:'Saúde'}},prazos:{b:{processo:numero,item:'Manifestação legada QA',vencimento:'2026-12-11',status:'Planejado',ownerUid:uid,minuta:{texto:'Texto antigo',status:'rascunho'}}}}
 library=[{id:'model',revision:'r1',owner_uid:uid,scope:'personal',kind:'snippet',title:'Modelo original',payload:{text:'Texto modelo'}}]
 const env={LAB_ORIGIN:origin,LAB_AUTH_ENABLED:'approved',LAB_SESSION_KEY:'a'.repeat(64),LAB_SUPABASE_URL:'https://fixture.supabase.co',LAB_SUPABASE_KEY:'sb_publishable_fixture',LAB_WORKSPACE_READ_ENABLED:'approved',LAB_COPY_ENABLED:'approved',LAB_PRIVATE_FILES_ENABLED:'approved',LAB_PRODUCTIVITY_FIXTURE_ENABLED:'approved'}
 const out=(v,s=200)=>new Response(s===204?null:JSON.stringify(v),{status:s})
 const fetcher=async(url,opt)=>{const u=new URL(url),body=opt.body?JSON.parse(opt.body):null;upstream.push({path:u.pathname,method:opt.method,body});if(u.origin!==env.LAB_SUPABASE_URL)throw Error('network forbidden')
 if(u.pathname==='/auth/v1/token')return body.email==='qa@example.invalid'&&body.password==='qa-password'?out({access_token:'fixture-token-private',expires_in:300,user:{id:uid,email:'qa@example.invalid'}}):out({error_code:'invalid_credentials'},400)
 if(u.pathname==='/auth/v1/logout')return out(null,204)
 if(u.pathname==='/auth/v1/user')return out({id:uid,email:'qa@example.invalid',is_anonymous:false})
 if(u.pathname.endsWith('/sispro_profiles'))return out(active?[{user_id:uid,display_name:'QA fictício',role:'user',active:true}]:[])
 if(u.pathname.endsWith('/sispro_read_workspace'))return out({data,revision:1,levels})
 if(u.pathname.endsWith('/sispro_minuta_library')&&body.action_arg==='list')return out({entries:library,context:{uid,key:'fixture:'+uid,name:'QA fictício',role:'Procurador',institution:'Procuradoria fictícia',canWrite:true,canShare:true,canCabinet:true}})
 throw Error('unexpected upstream operation')
 }
 objects=new Map()
 function ns(Cls){return {idFromName:id=>id,get(id){const k=Cls.name+id;if(!objects.has(k)){const values=new Map(),storage={get:async k=>values.get(k),put:async(k,v)=>values.set(k,v),delete:async k=>values.delete(k),deleteAll:async()=>values.clear(),setAlarm:async()=>{},deleteAlarm:async()=>{}};objects.set(k,new Cls({storage},env,fetcher))}return {fetch:(u,o)=>objects.get(k).fetch(new Request(u,o))}}}}
 env.LAB_SESSIONS=ns(LabSession);env.LAB_RATE=ns(LabRateLimit);const gateway=createGateway(env)
 const root=path.resolve('dist'),mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json','.wasm':'application/wasm'}
 server=https.createServer({key:fs.readFileSync('/tmp/lab-fixture-key.pem'),cert:fs.readFileSync('/tmp/lab-fixture-cert.pem')},async(req,res)=>{try{
  const u=new URL(req.url,origin)
  if(u.pathname.startsWith('/api/')){const parts=[];let n=0;for await(const p of req){n+=p.length;if(n>6*1024*1024)throw Error('too large');parts.push(p)}const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==='string')headers.set(k,v);headers.set('CF-Connecting-IP','192.0.2.1');const request=new Request(origin+req.url,{method:req.method,headers,body:req.method==='GET'||req.method==='HEAD'?undefined:Buffer.concat(parts)});const reply=await gateway(request);res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));return}
  const target=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(target).pipe(res)
 }catch{res.writeHead(500);res.end()}})
 await new Promise((resolve,reject)=>server.listen(4175,'127.0.0.1',resolve).on('error',reject))
})
test.afterAll(async()=>{if(server)await new Promise(resolve=>server.close(resolve))})
const login=async page=>{await page.goto(origin);await expect(page).toHaveTitle('Lab');await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid');await page.getByLabel('Senha',{exact:true}).fill('qa-password');await page.getByRole('button',{name:'Entrar',exact:true}).click();await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible()}
const api=(page,op,body={},header=true)=>page.evaluate(async({op,body,header})=>{const r=await fetch('/api/lab/'+op,{method:'POST',headers:{'Content-Type':'application/json',...(header?{'X-Sispro-Lab':'1'}:{})},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}},{op,body,header})
test('compiled Lab: login, editing existing draft, private library and autos import, session and revocation',async({page,context})=>{
 test.setTimeout(90000)
 await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||u.protocol==='blob:'?route.continue():route.abort()})
 await login(page);const cookie=(await context.cookies()).find(c=>c.name==='__Host-sispro-lab');expect(cookie?.httpOnly).toBe(true);expect(cookie?.secure).toBe(true);expect(await page.evaluate(()=>document.cookie)).not.toContain('sispro-lab')
 await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:'Manifestação legada QA'}).getByRole('button',{name:'Continuar',exact:true}).click()
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await expect(editor).toHaveText('Texto antigo');await editor.fill('Texto somente na cópia');await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(data.prazos.b.minuta.texto).toBe('Texto antigo')
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Biblioteca',exact:true}).click();await expect(page.getByText('Modelo original',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Editar',exact:true}).click();await page.getByLabel('Título do item').fill('Modelo na cópia');await page.getByLabel('Conteúdo do item').fill('Novo conteúdo');await page.getByRole('button',{name:'Salvar item',exact:true}).click();await expect(page.getByText('Modelo na cópia',{exact:true})).toBeVisible();expect(library[0].title).toBe('Modelo original')
 await page.reload();await expect(editor).toHaveText('Texto somente na cópia')
 await page.goto(origin+'/#/processos');await page.getByRole('link',{name:'Acessar autos de '+numero}).click();await expect(page.locator('.case-header')).toBeVisible();await page.getByRole('button',{name:'Menu do processo'}).click();await expect(page.getByRole('button',{name:'Importar documentos',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Importar documentos',exact:true}).click()
 const pdf=await PDFDocument.create();pdf.addPage();await page.locator('input[type=file]').setInputFiles({name:'documento-qa.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});await expect(page.locator('.case-event-card').filter({hasText:'documento-qa.pdf'})).toBeVisible({timeout:30000})
 const listing=await api(page,'private-file',{action:'list',processId:'p'});expect(listing.status).toBe(200);expect(listing.body).toHaveLength(1);const fileId=listing.body[0].id
 expect((await api(page,'private-file',{action:'read',processId:'other',fileId,offset:0})).status).toBe(403)
 expect((await api(page,'workspace',{},false)).status).toBe(403)
 expect((await api(page,'drive-read',{action:'files-upload'})).status).toBe(403)
 expect(upstream.some(x=>x.path.includes('write_workspace')||x.body?.action_arg==='save')).toBe(false)
 expect(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).not.toContain('fixture-token-private')
 active=false;expect((await api(page,'private-file',{action:'read',processId:'p',fileId,offset:0})).status).toBe(403);await page.reload();await expect(page.getByRole('heading',{name:'Entrar no sistema'})).toBeVisible()
})

test('Produtividade: registro, XLSX e fechamento em sessão isolada',async({page})=>{
 active=true
 await page.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||u.protocol==='blob:'?route.continue():route.abort()})
 await login(page)
 await page.getByRole('button',{name:'Produtividade',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Produtividade',exact:true})).toBeVisible()
 await page.getByLabel('Competência').fill('2026-12')
 await page.getByRole('button',{name:'Planilha',exact:true}).click()
 await page.getByRole('button',{name:'Novo lançamento'}).click()
 await page.getByLabel('Data',{exact:true}).fill('2026-12-03')
 await page.getByLabel('Atividade',{exact:true}).fill('Manifestação fictícia QA')
 await page.getByRole('button',{name:'Salvar lançamento'}).click()
 await expect(page.getByRole('cell',{name:'Manifestação fictícia QA'})).toBeVisible()
 await page.reload()
 await page.getByLabel('Competência').fill('2026-12')
 await page.getByRole('button',{name:'Planilha',exact:true}).click()
 await expect(page.getByRole('cell',{name:'Manifestação fictícia QA'})).toBeVisible()
 const {workbookBytes}=await import('../../src/utils/productivity-files.mjs')
 const source=[{data:'2026-12-04',categoria:'Extrajudicial',processo:'QA',parte:'Parte fictícia',atividade:'Parecer importado QA'}]
 await page.locator('input[type=file]').setInputFiles({name:'produtividade-qa.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from(await workbookBytes(source))})
 await expect(page.getByRole('heading',{name:'Confirmar importação'})).toBeVisible()
 await page.getByRole('button',{name:'Confirmar',exact:true}).click()
 await expect(page.getByRole('cell',{name:'Parecer importado QA'})).toBeVisible()
 await page.getByRole('button',{name:'Relatórios',exact:true}).click()
 const downloaded=page.waitForEvent('download')
 await page.getByRole('button',{name:'Exportar XLSX'}).click()
 expect((await downloaded).suggestedFilename()).toBe('produtividade-2026-12.xlsx')
 await page.getByRole('button',{name:'Fechar competência'}).click()
 await page.getByRole('button',{name:'Confirmar',exact:true}).click()
 await expect(page.locator('.productivity-status')).toHaveText('Competência fechada')
 await page.getByRole('button',{name:'Planilha',exact:true}).click()
 await expect(page.getByRole('button',{name:'Novo lançamento'})).toHaveCount(0)
 expect(upstream.some(x=>x.path.includes('write_workspace')||x.path.includes('drive'))).toBe(false)
 active=false
 expect((await api(page,'productivity',{action:'list'})).status).toBe(403)
 active=true
})
