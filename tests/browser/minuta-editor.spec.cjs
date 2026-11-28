
const {test,expect}=require('@playwright/test');
const origin=process.env.EDITOR_TEST_ORIGIN||'http://127.0.0.1:4173';
const uid='00000000-0000-4000-8000-000000000001';
const numero='0000001-00.2026.8.08.0011';
async function fixture(page,level=2){
 let fail=false,revision=1,data={processos:{p:{numero,parte:'Parte fictícia',ownerUid:uid}},prazos:{a:{processo:numero,item:'Contestação QA',vencimento:'2026-12-10',status:'Planejado',ownerUid:uid},b:{processo:numero,item:'Manifestação legada QA',vencimento:'2026-12-11',status:'Planejado',ownerUid:uid,minuta:{texto:'Texto antigo',status:'rascunho'}}}};
 const levels={processos:level,prazos:level};
 await page.route('https://ntvxipvivhhjaebnnvcq.supabase.co/**',async route=>{
  const p=new URL(route.request().url()).pathname,method=route.request().method();
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,prefer','content-type':'application/json'};
  const respond=(body,status=200)=>route.fulfill({status,headers,body:JSON.stringify(body)});
  if(method==='OPTIONS')return route.fulfill({status:204,headers});
  if(p==='/auth/v1/token')return respond({access_token:'fixture-not-real',expires_in:300,user:{id:uid,email:'qa@example.invalid'}});
  if(p==='/auth/v1/user')return respond({id:uid,email:'qa@example.invalid'});
  if(p.endsWith('/sispro_profiles'))return respond([{user_id:uid,display_name:'QA fictício',role:'user',active:true}]);
  if(p.endsWith('/sispro_read_workspace'))return respond({data,revision,levels});
  if(p.endsWith('/sispro_write_workspace')){const body=route.request().postDataJSON();if(fail)return respond({code:'failure'},500);if(body.expected_revision!==revision)return respond({},409);data={...data,...body.changes};revision++;return respond(revision)}
  return respond([]);
 });
 return {getData:()=>data,fail:()=>{fail=true},recover:()=>{fail=false}};
}
async function login(page){await page.goto(origin);await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid');await page.getByLabel('Senha',{exact:true}).fill('qa-password');await page.getByRole('button',{name:'Entrar',exact:true}).click();await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible();}
async function openCard(page,name,action){await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:name}).getByRole('button',{name:action,exact:true}).click();await expect(page.getByRole('textbox',{name:'Texto da minuta'})).toBeVisible();}
test('Fazer, formato, salvar, reabrir, concluir e visualizar sem cumprir prazo',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await expect(page.getByRole('navigation',{name:'Menu principal'})).toHaveCount(0);
 await editor.fill('Redação fictícia');await editor.press('Control+a');await page.getByRole('button',{name:'Negrito',exact:true}).click();
 await page.getByLabel('Fonte',{exact:true}).selectOption('Times New Roman');await page.getByLabel('Tamanho da fonte',{exact:true}).selectOption('14');
 await page.getByRole('button',{name:'Justificar',exact:true}).click();await page.getByRole('button',{name:'Salvar rascunho'}).click();
 await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.a.minuta.documento.versao).toBe(1);
 await page.getByRole('button',{name:'Minutas',exact:true}).click();
 await page.locator('article.minutas-card').filter({hasText:'Contestação QA'}).getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(editor.locator('strong')).toHaveText('Redação fictícia');await expect(editor.locator('p')).toHaveCSS('text-align','justify');await expect(editor.locator('span[style*="font-size"]')).toHaveCSS('font-size','18.6667px');
 for(const [width,height] of [[1920,1080],[1366,768],[1024,768],[390,844]]){await page.setViewportSize({width,height});await expect(page.getByRole('button',{name:'Salvar rascunho'})).toBeInViewport();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()}
 await page.getByRole('button',{name:'Concluir minuta'}).click();await expect(page.getByRole('heading',{name:'Minutas',exact:true})).toBeVisible();expect(db.getData().prazos.a.status).toBe('Planejado');
 await page.locator('article.minutas-card').filter({hasText:'Contestação QA'}).getByRole('button',{name:'Visualizar'}).click();await expect(editor).toHaveAttribute('contenteditable','false');await expect(page.getByRole('button',{name:'Salvar rascunho'})).toHaveCount(0);
});
test('legado, falha de gravação, cancelamento de saída e tentativa novamente',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Manifestação legada QA','Continuar');const editor=page.getByRole('textbox',{name:'Texto da minuta'});await expect(editor).toHaveText('Texto antigo');await editor.fill('Novo texto');db.fail();await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByRole('alert')).toContainText('Suas alterações continuam');await expect(editor).toHaveText('Novo texto');expect(db.getData().prazos.b.minuta.texto).toBe('Texto antigo');page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'Minutas',exact:true}).click();await expect(editor).toBeVisible();db.recover();await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.b.minuta.texto).toBe('Novo texto');
});
test('acesso direto de nível 1 somente leitura; registro indisponível bloqueado',async({page})=>{
 await fixture(page,1);await login(page);await page.goto(origin+'/#/minutas/b/editor');const editor=page.getByRole('textbox',{name:'Texto da minuta'});await expect(editor).toHaveAttribute('contenteditable','false');await expect(page.getByRole('button',{name:'Salvar rascunho'})).toHaveCount(0);await page.goto(origin+'/#/minutas/indisponivel/editor');await expect(page.getByRole('alert')).toBeVisible();
});

test('nível zero não abre editor',async({page})=>{await fixture(page,0);await login(page);await page.goto(origin+'/#/minutas/a/editor');await expect.poll(()=>new URL(page.url()).hash).toBe('#/');await expect(page.getByRole('textbox',{name:'Texto da minuta'})).toHaveCount(0)});
