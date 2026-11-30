const {test,expect}=require('@playwright/test')
const https=require('node:https'),fs=require('node:fs'),path=require('node:path')
const {PNG}=require('pngjs')
const origin='https://127.0.0.1:4175',uid='00000000-0000-4000-8000-000000000001',numero='0000001-00.2026.8.08.0011'
const levels={processos:3,prazos:3,autos:3,agenda:3,jurisprudencia:3}
let server,active=true,upstream=[],data,library,objects,fixtureFetch,ceo=false,slow=false
const webOrigin='http://127.0.0.1:4173',officialSupabase='https://ntvxipvivhhjaebnnvcq.supabase.co'
const dir=path.resolve('lab-visual-evidence')
const metrics=[]
const viewports=[[1920,1080],[1366,768],[1024,768],[390,844]]
fs.mkdirSync(dir,{recursive:true})
test.use({ignoreHTTPSErrors:true,timezoneId:'America/Sao_Paulo',locale:'pt-BR',reducedMotion:'reduce',colorScheme:'light'})
test.beforeAll(async()=>{
 const {createGateway,LabSession,LabRateLimit}=await import('../../lab/server/gateway.mjs')
 data={processos:{p:{numero,parte:'Parte fictícia QA',ownerUid:uid,assunto:'Saúde',andamentoAtual:'Fazer',historico:[{descricao:'Cadastro inicial do processo no monitoramento processual',data:'2026-11-26'},{descricao:'Primeiro registro',data:'2026-11-27'},{descricao:'Juntada de informação',data:'2026-11-28'}]}},prazos:{b:{processo:numero,item:'Manifestação legada QA',vencimento:'2026-12-11',status:'Planejado',ownerUid:uid,minuta:{texto:'Texto antigo',status:'rascunho'}}}}
 library=[{id:'model',revision:'r1',owner_uid:uid,scope:'personal',kind:'snippet',title:'Modelo original',payload:{text:'Texto modelo'}}]
 const env={LAB_ORIGIN:origin,LAB_AUTH_ENABLED:'approved',LAB_SESSION_KEY:'a'.repeat(64),LAB_SUPABASE_URL:'https://fixture.supabase.co',LAB_SUPABASE_KEY:'sb_publishable_fixture',LAB_WORKSPACE_READ_ENABLED:'approved',LAB_COPY_ENABLED:'approved',LAB_PRIVATE_FILES_ENABLED:'approved',LAB_DRIVE_READ_ENABLED:'approved',LAB_DRIVE_GATEWAY_SECRET:'b'.repeat(64)}
 const out=(v,s=200)=>new Response(s===204?null:JSON.stringify(v),{status:s})
 const fetcher=fixtureFetch=async(url,opt)=>{const u=new URL(url),body=opt.body?JSON.parse(opt.body):null;upstream.push({path:u.pathname,method:opt.method,body});if(u.origin!==env.LAB_SUPABASE_URL)throw Error('network forbidden')
 if(u.pathname==='/auth/v1/token')return body.email==='qa@example.invalid'&&body.password==='qa-password'?out({access_token:'fixture-token-private',expires_in:300,user:{id:uid,email:'qa@example.invalid'}}):out({error_code:'invalid_credentials'},400)
 if(u.pathname==='/auth/v1/logout')return out(null,204)
 if(u.pathname==='/auth/v1/user')return out({id:uid,email:'qa@example.invalid',is_anonymous:false})
 if(u.pathname.endsWith('/sispro_profiles'))return out(active?[{user_id:uid,display_name:'QA fictício',role:ceo?'admin':'user',platform_role:ceo?'ceo':null,active:true}]:[])
 if(u.pathname.endsWith('/sispro_read_workspace')){if(slow)await new Promise(r=>setTimeout(r,700));return out({data,revision:1,levels})}
 if(u.pathname.endsWith('/sispro_test_pgm_workspaces')){if(slow)await new Promise(r=>setTimeout(r,700));return out(ceo?[{user_id:uid,active:true,data,revision:1}]:[])}
 if(u.pathname.endsWith('/sispro-drive-test')||u.pathname.endsWith('/sispro-lab-drive-read')){if(body.action==='status')return out({configured:true,connected:true,account:'qa@example.invalid',busy:false});if(body.action==='files-list')return out([]);return out({},403)}
 if(/^\/rest\/v1\/sispro_(institutions|roles|sectors|cabinets|members|mechanics|institution_mechanics)$/.test(u.pathname))return out([])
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
test.afterAll(async()=>{fs.writeFileSync(path.join(dir,'comparacoes-worker-'+process.pid+'.json'),JSON.stringify(metrics,null,2));if(server)await new Promise(resolve=>server.close(resolve))})

async function pages(browser,w,h,profile='standard'){
 ceo=profile==='pgm';active=true;slow=false;objects.clear();upstream=[];
 const options={viewport:{width:w,height:h},ignoreHTTPSErrors:true,timezoneId:'America/Sao_Paulo',locale:'pt-BR',reducedMotion:'reduce',colorScheme:'light'};
 const contexts=await Promise.all([browser.newContext(options),browser.newContext(options)]),[lab,web]=await Promise.all(contexts.map(c=>c.newPage()));
 await lab.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin||u.protocol==='blob:'?r.continue():r.abort()});
 await web.route('**/*',async r=>{const u=new URL(r.request().url()),req=r.request();if(u.origin===webOrigin||u.protocol==='blob:')return r.continue();if(u.origin!==officialSupabase)return r.abort();
 const headers={'access-control-allow-origin':webOrigin,'access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,prefer','content-type':'application/json'};
 if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
 if(req.method()!=='GET'&&req.method()!=='POST')return r.fulfill({status:403,headers,body:'{}'});
 let res;try{res=await fixtureFetch('https://fixture.supabase.co'+u.pathname+u.search,{method:req.method(),body:req.postData()})}catch{res=new Response('{}',{status:403})}
 return r.fulfill({status:res.status,headers,body:await res.text()})});
 await Promise.all([lab.goto(origin),web.goto(webOrigin)]);await expect(lab).toHaveTitle('Lab');await expect(web).toHaveTitle('Sistema Procuradorias');
 return {lab,web,pair:[lab,web],close:()=>Promise.all(contexts.map(c=>c.close()))}
}
const both=(pair,fn)=>Promise.all(pair.map(fn))
const ready=async p=>{await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))}
const capture=async(p,name)=>{await ready(p);return p.screenshot({path:path.join(dir,name+'.png'),animations:'disabled',caret:'hide'})}
async function compare(pair,key,selector=null){
 await both(pair,async p=>{if(selector)await expect(p.locator(selector).first()).toBeVisible();await expect(p.locator('.demo-session-banner')).toHaveCount(0);expect(await p.locator('body').innerText()).not.toMatch(/\bLab\b|ambiente experimental|versão experimental/i);await ready(p)});
 const imgs=await Promise.all(pair.map((p,i)=>selector?p.locator(selector).first().screenshot({path:path.join(dir,key+'-'+['lab','web'][i]+'.png'),animations:'disabled',caret:'hide'}):capture(p,key+'-'+['lab','web'][i])));
 const [a,b]=imgs.map(x=>PNG.sync.read(x));expect([a.width,a.height]).toEqual([b.width,b.height]);let changed=0;const diff=new PNG({width:a.width,height:a.height});
 for(let i=0;i<a.data.length;i+=4){const max=Math.max(Math.abs(a.data[i]-b.data[i]),Math.abs(a.data[i+1]-b.data[i+1]),Math.abs(a.data[i+2]-b.data[i+2]));if(max>16){changed++;diff.data[i]=255;diff.data[i+3]=255}else{diff.data[i]=diff.data[i+1]=diff.data[i+2]=Math.round((a.data[i]+a.data[i+1]+a.data[i+2])/6+125);diff.data[i+3]=255}}
 const ratio=changed/(a.width*a.height);metrics.push({key,width:a.width,height:a.height,changed,ratio});console.log('VISUAL',key,'pixels diferentes',changed,'proporcao',ratio.toFixed(6));
 if(ratio>0.005)fs.writeFileSync(path.join(dir,key+'-diff.png'),PNG.sync.write(diff));expect(ratio,key+' visual divergence').toBeLessThanOrEqual(0.005)
}
async function login(pair){await both(pair,async p=>{await p.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid');await p.getByLabel('Senha',{exact:true}).fill('qa-password');await p.getByRole('button',{name:'Entrar',exact:true}).click();await expect(p.getByRole('button',{name:'Menu do usuário'})).toBeVisible()})}
async function goto(pair,route){await both(pair,(p,i)=>p.goto((i?webOrigin:origin)+'/#'+route))}
async function noOverflow(p){expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2)}
for(const [w,h] of viewports)test('visual parity '+w+'x'+h,async({browser})=>{
 test.setTimeout(180000);const {pair,lab,web,close}=await pages(browser,w,h);const tag=w+'x'+h;
 try{
 await both(pair,p=>expect(p.getByRole('heading',{name:'Entrar no sistema'})).toBeVisible());await compare(pair,tag+'-login');
 await both(pair,async p=>{await p.getByRole('button',{name:'Mostrar senha'}).click();await expect(p.getByLabel('Senha',{exact:true})).toHaveAttribute('type','text');await p.getByRole('button',{name:'Ocultar senha'}).click();await noOverflow(p)});
 await login(pair);await both(pair,p=>expect(p.getByRole('heading',{name:'Prazos e reuniões'})).toBeVisible());await both(pair,p=>expect(p.locator('.dashboard-calendar')).toBeVisible());await compare(pair,tag+'-dashboard');
 await both(pair,async p=>{const account=p.getByRole('button',{name:'Menu do usuário'});await expect(account.locator('svg')).toHaveCSS('stroke','rgb(255, 255, 255)');await account.click();await expect(p.getByRole('button',{name:'Perfil',exact:true}).locator('svg')).toHaveCSS('stroke','rgb(0, 107, 154)')});await compare(pair,tag+'-account');await both(pair,p=>p.keyboard.press('Escape'));
 if(w<760){await both(pair,async p=>{await p.getByRole('button',{name:'Menu',exact:true}).click();await expect(p.getByRole('button',{name:'Processos',exact:true})).toBeVisible()});await compare(pair,tag+'-mobile-menu','.site-header')}
 await goto(pair,'/processos');await both(pair,p=>expect(p.getByRole('link',{name:'Acessar autos de '+numero})).toBeVisible());await compare(pair,tag+'-processos');await both(pair,noOverflow);
 await goto(pair,'/minutas');await both(pair,p=>expect(p.locator('article.minutas-card').filter({hasText:'Manifestação legada QA'})).toBeVisible());await compare(pair,tag+'-minutas');await both(pair,noOverflow);
 await goto(pair,'/configuracoes');await both(pair,p=>expect(p.getByRole('heading',{name:'Navegação',exact:true})).toBeVisible());await compare(pair,tag+'-settings');
 await both(pair,async p=>{await p.getByText('Menu superior',{exact:true}).click();await expect(p.locator('.app-shell')).toHaveClass(/nav-top/);await p.getByText('Animações e transições suaves',{exact:true}).click();await expect(p.locator('.app-shell')).toHaveClass(/motion-off/)});await compare(pair,tag+'-top-menu');
 await both(pair,async p=>{await p.getByText('Menu lateral',{exact:true}).click();await expect(p.locator('.app-shell')).toHaveClass(/nav-side/);if(w>=760){await p.getByRole('button',{name:'Expandir menu'}).click();await expect(p.locator('.app-shell')).toHaveClass(/nav-wide/)}});await compare(pair,tag+'-side-menu');
 await both(pair,async p=>{await p.getByRole('button',{name:'Etiquetas',exact:true}).click();await expect(p.getByRole('heading',{name:'Exibição de etiquetas'})).toBeVisible()});await compare(pair,tag+'-labels');
 await both(pair,async p=>{await p.getByRole('button',{name:'Google Drive',exact:true}).click();await expect(p.getByRole('heading',{name:'Google Drive',exact:true})).toBeVisible()});await compare(pair,tag+'-drive-standard');
 await goto(pair,'/minutas/b/editor');await both(pair,async p=>{await expect(p.getByRole('textbox',{name:'Texto da minuta'})).toHaveText('Texto antigo');await expect(p.getByRole('button',{name:'Salvar rascunho'})).toBeInViewport();await noOverflow(p)});await compare(pair,tag+'-editor');
 await both(pair,async p=>{await p.getByRole('button',{name:'Modelos',exact:true}).click();await p.getByRole('button',{name:'Biblioteca',exact:true}).click();await expect(p.getByText('Modelo original',{exact:true})).toBeVisible()});await compare(pair,tag+'-library');
 await both(pair,p=>p.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'}));await compare(pair,tag+'-dark-preference'); // OS preference only, no invented dark-mode toggle.
 }finally{await close()}
})
for(const [w,h] of viewports)test('PGM autos and editor layout '+w+'x'+h,async({browser})=>{
 test.setTimeout(120000);const {pair,lab,web,close}=await pages(browser,w,h,'pgm');const tag=w+'x'+h+'-pgm';
 try{
 await login(pair);await both(pair,async p=>{const sw=p.getByRole('button',{name:'Trocar para Procurador'});await expect(sw.locator('svg')).toHaveCSS('stroke','rgb(255, 255, 255)')});await compare(pair,tag+'-ceo-header','.site-header');
 await both(pair,async p=>{await p.getByRole('button',{name:'Trocar para Procurador'}).click();await expect(p.getByRole('button',{name:'Trocar para CEO'})).toBeVisible();await expect(p.getByRole('heading',{name:'Prazos e reuniões'})).toBeVisible()});
 await goto(pair,'/configuracoes');await both(pair,p=>p.getByRole('button',{name:'Google Drive',exact:true}).click());await both(pair,p=>expect(p.getByText('Conta autorizada: qa@example.invalid')).toBeVisible());await expect(lab.getByLabel('Segredo do cliente OAuth')).toHaveCount(0);await expect(lab.getByRole('button',{name:'Desconectar',exact:true})).toHaveCount(0);await capture(lab,tag+'-drive-readonly-lab');await capture(web,tag+'-drive-web');
 slow=true;await goto(pair,'/processos/'+numero+'/autos');await both(pair,p=>expect(p.getByRole('dialog',{name:'Atualizando autos'})).toBeVisible());await compare(pair,tag+'-skeleton');slow=false;
 await both(pair,async p=>{await expect(p.locator('.case-split')).toBeVisible();await expect(p.locator('.case-header')).toHaveCSS('background-color','rgb(255, 255, 255)');const tree=p.getByRole('complementary',{name:'Árvore do processo'});await expect(tree.getByText('PRIMEIRO REGISTRO',{exact:true})).toBeVisible();await expect(tree.getByText('JUNTADA DE INFORMAÇÃO',{exact:true})).toBeVisible();await expect(tree.getByText(/CADASTRO INICIAL DO PROCESSO/i)).toHaveCount(0);await expect(tree.locator('.case-day')).toHaveCount(2)});await compare(pair,tag+'-autos');await both(pair,noOverflow);
 if(w>=851){await both(pair,async p=>{const divider=p.getByRole('separator',{name:'Ajustar largura da árvore'});await expect(divider).toHaveAttribute('aria-valuenow','330');await divider.focus();await p.keyboard.press('ArrowRight');await expect(divider).toHaveAttribute('aria-valuenow','346');await divider.dblclick();await expect(divider).toHaveAttribute('aria-valuenow','330');const b=await p.locator('.case-split').boundingBox();expect(Math.abs(b.y+b.height-h)).toBeLessThanOrEqual(2)})}else await both(pair,p=>expect(p.getByRole('separator',{name:'Ajustar largura da árvore'})).toBeHidden());
 await both(pair,p=>p.getByRole('button',{name:'Menu do processo'}).click());await compare(pair,tag+'-autos-menu');await both(pair,p=>p.getByRole('button',{name:'Filtros da árvore'}).click());await compare(pair,tag+'-filters');
 await goto(pair,'/minutas/b/editor');await both(pair,async p=>{await expect(p.getByRole('textbox',{name:'Texto da minuta'})).toBeVisible();await p.getByRole('button',{name:'Abrir autos ao lado'}).click();await expect(p.getByRole('complementary',{name:'Autos ao lado da minuta'})).toBeVisible();await expect(p.getByRole('complementary',{name:'Árvore do processo'})).toBeVisible();await expect(p.getByRole('complementary',{name:'Árvore do processo'}).getByText('JUNTADA DE INFORMAÇÃO',{exact:true})).toBeVisible()});await compare(pair,tag+'-split');
 if(w>=1024){await both(pair,async p=>{const d=p.getByRole('separator',{name:'Ajustar divisão entre minuta e autos'});await d.focus();await p.keyboard.press('ArrowRight');await expect(d).toHaveAttribute('aria-valuenow','52');await p.getByRole('button',{name:'Inverter lados'}).click()});await compare(pair,tag+'-split-inverted')}
 await both(pair,async p=>{await p.getByRole('button',{name:'Fechar autos'}).click();await expect(p.getByRole('complementary',{name:'Autos ao lado da minuta'})).toHaveCount(0);await expect(p.getByRole('textbox',{name:'Texto da minuta'})).toHaveText('Texto antigo')});
 }finally{slow=false;await close()}
})
