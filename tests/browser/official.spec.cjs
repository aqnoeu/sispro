const {test,expect}=require('@playwright/test');
const url=(process.env.OFFICIAL_TEST_ORIGIN||'https://sispro-eight.vercel.app').replace(/\/$/,'')+'/';
const legacyStandalone=process.env.TEST_LEGACY_STANDALONE_PROCESS==='true';
const uid='00000000-0000-4000-8000-000000000001';
const mechs=['processos','prazos','agenda','jurisprudencia','autos','usuarios','setores','gabinetes'];
async function mock(page,{level=0,ceo=false,seed={},members=[],extraRoles=[],memberWrites=[],officeWrites=[],extraProfiles=[]}={}){
 let pgmData=seed,pgmRevision=1;members=members.map(row=>({...row}));
 let office=null;
 await page.route('https://ntvxipvivhhjaebnnvcq.supabase.co/**',async route=>{
 const u=new URL(route.request().url()),p=u.pathname;
 const headers={'access-control-allow-origin':new URL(url).origin,'access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,prefer','content-type':'application/json'};
 if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
 let body=[];
 if(p.endsWith('/sispro_permissions')&&route.request().method()==='POST')return route.fulfill({status:200,headers,body:JSON.stringify(route.request().postDataJSON())});
 if(p==='/auth/v1/token')body={access_token:'fixture-not-real',expires_in:300,user:{id:uid,email:'qa@example.invalid'}};
 else if(p==='/auth/v1/user')body={id:uid,email:'qa@example.invalid'};
 else if(p==='/auth/v1/logout')return route.fulfill({status:204,headers});
 else if(p.endsWith('/sispro_profiles'))body=[{user_id:uid,display_name:'QA fictício',role:ceo?'admin':'user',platform_role:ceo?'ceo':null,active:true},...(u.searchParams.has('order')?extraProfiles:[])];
 else if(p.endsWith('/sispro_read_workspace'))body={data:{},revision:null,levels:Object.fromEntries(mechs.map(k=>[k,ceo?3:level]))};
 else if(p.endsWith('/sispro_institutional_context'))body=ceo?{institutionId:'qa-institution',institutionName:'Procuradoria de Teste',acronym:'PGM',roleName:'Procurador',cabinetId:'qa-cabinet',levels:Object.fromEntries(mechs.map(k=>[k,3]))}:{};
 else if(p.endsWith('/sispro_header_process_search')){
   const {digits_arg,mode_arg}=route.request().postDataJSON();
   body=null;
   if(digits_arg==='00000010020268080011'&&mode_arg==='pgm'&&ceo&&seed.processos?.qa){
     const rec=seed.processos.qa;
     body={kind:'full',number:rec.numero,routeNumber:rec.numero,responsible:rec.responsavel,party:rec.parte,caseClass:rec.classe,caseValue:rec.valorCausa};
   }else if(level>0&&digits_arg==='00000010020268080011'&&mode_arg==='standard'&&!ceo){
     body={kind:'restricted',number:'0000001-00.2026.8.08.0011',responsible:'Procuradora Fictícia'};
   }
 }
 else if(p.endsWith('/sispro_pgm_read_workspace'))body={data:pgmData,revision:pgmRevision,levels:Object.fromEntries(mechs.map(k=>[k,3]))};
 else if(p.endsWith('/sispro_pgm_write_workspace')){const payload=route.request().postDataJSON();if(payload.expected_revision!==pgmRevision)return route.fulfill({status:409,headers,body:'{}'});pgmData={...pgmData,...payload.changes};body=++pgmRevision;}
 else if(p.endsWith('/sispro_test_pgm_workspaces')){if(ceo&&route.request().method()==='PATCH'){const payload=route.request().postDataJSON();if(u.searchParams.get('revision')!=='eq.'+pgmRevision)return route.fulfill({status:200,headers,body:'[]'});pgmData=payload.data;pgmRevision=payload.revision}body=ceo?[{user_id:uid,active:true,data:pgmData,revision:pgmRevision}]:[];}
 else if(p.endsWith('/sispro_mechanics'))body=mechs.map(id=>({id,name:id==='processos'?'Processos':id}));
 else if(p.endsWith('/sispro_institution_mechanics'))body=mechs.map(mechanic_id=>({institution_id:'qa-institution',mechanic_id,enabled:true}));
 else if(p.endsWith('/sispro_permissions'))body=[{role_id:'qa-role',mechanic_id:'processos',access_level:1}];
 else if(p.endsWith('/sispro_roles'))body=ceo?[{id:'qa-role',institution_id:'qa-institution',name:'Procurador',active:true},...extraRoles,...(office?['PGM','Assessor','Estagiário'].map((name,i)=>({id:'qa-office-role-'+i,institution_id:office.id,name,active:true})):[])]:[];
 else if(p.endsWith('/sispro_cabinets')&&office)body=[{id:'qa-office-team',institution_id:office.id,name:'Equipe do escritório',active:true}];
 else if(p.endsWith('/sispro_members')&&ceo){
   if(route.request().method()==='PATCH'){
     const row=members.find(m=>u.searchParams.get('id')==='eq.'+m.id);
     if(row){const change=route.request().postDataJSON();memberWrites.push(change);Object.assign(row,change);body=[row];}
   }else if(route.request().method()==='POST'){
     const change=route.request().postDataJSON();memberWrites.push(change);const row={id:'qa-new-member-'+members.length,...change};members.push(row);body=[row]
   }else body=members;
 }
 else if(p.endsWith('/sispro_institutions')){
  if(ceo&&route.request().method()==='POST'){const change=route.request().postDataJSON();officeWrites.push(change);office={id:'qa-office',...change};body=[office]}
  else body=[{id:'qa-institution',name:'Procuradoria de Teste',active:true,is_test:true},...(office?[office]:[])];
 }
 return route.fulfill({status:200,headers,body:JSON.stringify(body)});
 });
}
async function login(page){await page.goto(url);await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid');await page.getByLabel('Senha',{exact:true}).fill('qa-fixture-password');await page.getByRole('button',{name:'Entrar',exact:true}).click();await expect(page.getByRole('button',{name:'Menu do usuário',exact:true})).toBeVisible();}
test('official public page requires login',async({page})=>{await page.goto(url+'#/processos');await expect(page.getByRole('heading',{name:'Entrar no sistema'})).toBeVisible();await expect(page.getByRole('button',{name:'Entrar',exact:true})).toBeEnabled();await expect(page.getByText('Acesso exclusivo a contas autorizadas. Não há cadastro público.')).toBeVisible()});
test('CIP brand keeps the existing symbol on desktop and mobile',async({page})=>{
 const brand='Central Inteligente de Processos';
 await mock(page,{level:1});
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:900});
  await page.goto(url);
  await expect(page).toHaveTitle(brand);
  const logo=page.locator('.login-brand-symbol');
  await expect(logo).toBeVisible();
  expect(await logo.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  const heading=page.getByRole('heading',{name:brand,exact:true});
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 }
 await login(page);
 await expect(page.locator('.brand-mark strong')).toHaveText(brand);
 await expect(page.locator('.brand-mark__image')).toBeVisible();
 await expect(page.getByRole('button',{name:'Menu do usuário',exact:true})).toBeInViewport();
});
for(const level of [0,1,2,3])test('official UI fixture level '+level,async({page})=>{await mock(page,{level});await login(page);const menu=page.getByRole('button',{name:'Processos',exact:true});if(level===0){await expect(menu).toHaveCount(0);await page.evaluate(()=>location.hash='/processos');await expect.poll(()=>new URL(page.url()).hash).toBe('#/')}else{await expect(menu).toBeVisible();await menu.click();const button=page.getByRole('button',{name:'Cadastrar Processo',exact:true});await expect(page.getByRole('heading',{name:'Monitoramento processual e prioridades'})).toBeVisible();if(!legacyStandalone)await expect(button).toHaveCount(0);else if(level===1)await expect(button).toBeDisabled();else await expect(button).toBeEnabled()}});
test('CEO changes the institutional role on mobile without changing the account',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const memberWrites=[];
 await mock(page,{ceo:true,memberWrites,members:[{id:'qa-membership',institution_id:'qa-institution',user_id:uid,role_id:'qa-role',cabinet_id:null,active:true}],extraRoles:[
  {id:'qa-pgm',institution_id:'qa-institution',name:'PGM',active:true},
  {id:'qa-distributor',institution_id:'qa-institution',name:'Distribuidor',active:true},
  {id:'inactive',institution_id:'qa-institution',name:'Inativo',active:false},
  {id:'another',institution_id:'another-institution',name:'De outra instituição',active:true},
 ]});
 await login(page);
 await page.goto(url+'#/setores');
 await page.getByRole('button',{name:'Acessar Procuradoria de Teste'}).click();
 await page.getByRole('button',{name:'QA fictício Procurador'}).click();
 const dialog=page.getByRole('dialog',{name:'Gerenciar conta'}),cargo=dialog.getByLabel('Cargo',{exact:true});
 await expect(cargo).toHaveValue('qa-role');
 await expect(cargo.locator('option')).toHaveText(['Procurador','PGM','Distribuidor']);
 await expect(dialog.getByText('A conta continua CEO',{exact:false})).toBeVisible();
 await cargo.selectOption('qa-pgm');
 await dialog.getByRole('button',{name:'Salvar',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'Cargo atualizado.'})).toBeVisible();
 expect(memberWrites).toEqual([{active:true,cabinet_id:null,role_id:'qa-pgm'}]);
 await page.getByRole('button',{name:'QA fictício PGM'}).click();
 await expect(cargo).toHaveValue('qa-pgm');
 await cargo.selectOption('qa-distributor');
 await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();
 expect(memberWrites).toHaveLength(1);
 await page.getByRole('button',{name:'Novo usuário',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Cadastrar usuário'}).getByLabel('Cargo').locator('option[value="Distribuidor"]')).toHaveCount(1);
});
test('institutional menus show in the isolated PGM workspace but not in the CEO console',async({page})=>{
 test.skip(process.env.TEST_INSTITUTIONAL_MENUS!=='true','Feature flags required on fixture build.')
 await mock(page,{ceo:true})
 await login(page)
 const labels=['Comunicações','Produtividade']
 for(const name of labels)await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Instituições',exact:true}).click()
 await page.getByRole('button',{name:'Acessar Procuradoria de Teste'}).click()
 await page.getByRole('button',{name:'Acessar como Procurador',exact:true}).click()
 for(const name of labels)await expect(page.getByRole('button',{name,exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:'Triagem',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Produtividade',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Produtividade',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Trocar para CEO',exact:true}).click()
 for(const name of labels)await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0)
});
test('official UI fixture CEO institution and PGM switch',async({page})=>{await mock(page,{ceo:true});await login(page);await expect(page.getByRole('heading',{name:'Gestão da plataforma'})).toBeVisible();await expect(page.getByRole('button',{name:'Níveis de acesso',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Instituições',exact:true}).click();await page.getByRole('button',{name:'Acessar Procuradoria de Teste'}).click();await expect(page.getByRole('heading',{name:'Procuradoria de Teste',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'PGM',exact:true})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:'Novo usuário',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Cadastrar usuário'});await expect(dialog.getByLabel('Cargo',{exact:true})).toHaveValue('Procurador');await expect(dialog.getByLabel('Setor',{exact:true})).toBeVisible();await dialog.getByLabel('Setor',{exact:true}).selectOption('new');await expect(dialog.getByLabel('Nome do setor')).toBeVisible();await dialog.getByLabel('Cargo',{exact:true}).selectOption('Assessor');await expect(dialog.getByLabel('Gabinete',{exact:true})).toBeVisible();await dialog.getByRole('button',{name:'Cancelar'}).click();await page.getByRole('button',{name:'Acessar como Procurador',exact:true}).click();await expect(page.getByRole('button',{name:'Trocar para CEO'})).toBeVisible();await expect(page.getByRole('button',{name:'Painel',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Prazos e reuniões'})).toBeVisible();await expect(page.locator('.hero-panel')).toHaveCount(0);await expect(page.getByRole('heading',{name:'Agenda institucional'})).toBeVisible();for(const name of ['Painel ADM','Setores','Usuarios'])await expect(page.getByRole('button',{name,exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Trocar para CEO'}).click();await expect(page.getByRole('heading',{name:'Gestão da plataforma'})).toBeVisible()});

test('PGM uses Minutas instead of Prazos, retains deadline creation, batch and Agenda',async({page})=>{
 await mock(page,{ceo:true});await login(page);
 await page.getByRole('button',{name:'Trocar para Procurador',exact:true}).click();
 await expect(page.getByRole('button',{name:'Trocar para CEO'})).toBeVisible();await expect(page.getByText('PGM · Procuradoria de teste · Utilize somente dados fictícios',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Prazos',exact:true})).toHaveCount(0);
 await page.evaluate(()=>location.hash='/prazos');
 await expect(page.getByRole('heading',{name:'Minutas',exact:true})).toBeVisible();
 await expect.poll(()=>new URL(page.url()).hash).toBe('#/minutas');
 await page.getByRole('button',{name:'Cadastrar prazo',exact:true}).click();
 await page.getByLabel('Número do processo',{exact:true}).fill('0000000-00.2026.8.00.0000');
 await page.getByLabel('Parte',{exact:true}).fill('Parte fictícia QA');
 await page.getByLabel('Descrição do prazo',{exact:true}).fill('Prazo fictício QA');
 await page.getByLabel('Vencimento',{exact:true}).fill('10/12/2026');
 const save=page.waitForRequest(r=>r.url().endsWith('/rpc/sispro_pgm_write_workspace')&&r.method()==='POST');
 await page.locator('#cadastro-prazos button[type=submit]').click();
 const data=(await save).postDataJSON().changes;
 expect(Object.values(data.prazos).some(r=>r.item==='Prazo fictício QA')).toBeTruthy();
 expect(Object.values(data.processos).some(r=>r.numero==='0000000-00.2026.8.00.0000')).toBeTruthy();
 await expect(page.getByText('Prazo salvo e processo criado automaticamente.')).toBeVisible();
 await page.getByRole('link',{name:'Cadastro em Lote',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Cadastro em lote via SAJ'})).toBeVisible();
 await page.getByRole('button',{name:'Ofícios e Agenda',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Compromissos, expedientes e eventos institucionais'})).toBeVisible();
 await page.getByLabel('Código',{exact:true}).fill('QA-OFICIO');
 await page.getByLabel('Tipo',{exact:true}).selectOption('Oficio');
 await page.getByLabel('Título',{exact:true}).fill('Ofício fictício QA');
 await page.getByLabel('Horário',{exact:true}).fill('10/12/2026 14:00');
 await page.getByLabel('Local',{exact:true}).fill('Sala fictícia');
 const agendaSave=page.waitForRequest(r=>r.url().endsWith('/rpc/sispro_pgm_write_workspace')&&r.method()==='POST');
 await page.getByRole('button',{name:'Salvar cadastro',exact:true}).click();
 expect((await agendaSave).postDataJSON().changes.agenda['QA-OFICIO'].titulo).toBe('Ofício fictício QA');
 await expect(page.getByText('Cadastro salvo com sucesso em agenda/QA-OFICIO.')).toBeVisible();
 await expect(page.getByText('Ofício fictício QA',{exact:true})).toBeVisible();
});

test('compact account menu and no switch for normal user',async({page})=>{await mock(page,{level:3});await login(page);await expect(page.getByRole('button',{name:'Trocar para Procurador'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Sair',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Menu do usuário'}).click();await expect(page.getByRole('button',{name:'Sair',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Perfil',exact:true})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Sair',exact:true})).toHaveCount(0)});

test('account header icons follow institutional white-on-blue rule',async({page})=>{await mock(page,{ceo:true});await login(page);const trigger=page.getByRole('button',{name:'Menu do usuário'});await expect(trigger.locator('svg')).toHaveCSS('stroke','rgb(255, 255, 255)');await expect(page.getByRole('button',{name:'Trocar para Procurador'}).locator('svg')).toHaveCSS('stroke','rgb(255, 255, 255)');await trigger.click();await expect(page.getByRole('button',{name:'Perfil',exact:true}).locator('svg')).toHaveCSS('stroke','rgb(0, 107, 154)');await page.keyboard.press('Escape');await page.getByRole('button',{name:'Trocar para Procurador'}).click();await expect(page.getByRole('button',{name:'Trocar para CEO'}).locator('svg')).toHaveCSS('stroke','rgb(255, 255, 255)');await expect(page.getByRole('button',{name:'Menu do usuário'}).locator('svg')).toHaveCSS('stroke','rgb(255, 255, 255)')});

test('process creation fits desktop and saves without deadline',async({page})=>{test.skip(!legacyStandalone,'Cadastro avulso foi retirado da Web; fluxo desktop inalterado.');await page.setViewportSize({width:1366,height:768});await mock(page,{ceo:true});await login(page);await page.getByRole('button',{name:'Trocar para Procurador',exact:true}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('button',{name:'Cadastrar Processo',exact:true}).click();const d=page.getByRole('dialog',{name:'Cadastrar processo'});await expect(d.getByRole('button',{name:'Ler PDF'})).toBeVisible();await expect(d.getByRole('button',{name:'Salvar processo'})).toBeInViewport();expect(await d.locator('.work-dialog__body').evaluate(e=>e.scrollHeight<=e.clientHeight+1)).toBeTruthy();for(const [k,v] of [['Número CNJ','0000001-00.2026.8.08.0011'],['Nome da parte','Parte fictícia']])await d.getByLabel(k,{exact:true}).fill(v);const save=page.waitForRequest(r=>r.url().endsWith('/rpc/sispro_pgm_write_workspace')&&r.method()==='POST');await d.getByRole('button',{name:'Salvar processo'}).click();const data=(await save).postDataJSON().changes;const row=Object.values(data.processos).find(r=>r.numero==='0000001-00.2026.8.08.0011');expect(row).toBeTruthy();expect(row.prazo||'').toBe('');await expect(d).toHaveCount(0)});

test('Aba Processos Web não tem cadastro avulso nem em lote; Minutas mantém prazos',async({page})=>{
 test.skip(legacyStandalone,'Requer a candidata Web.')
 const numero='0000001-00.2026.8.08.0011'
 await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',ownerUid:uid}}}})
 await login(page)
 await page.getByRole('button',{name:'Trocar para Procurador',exact:true}).click()
 await page.getByRole('button',{name:'Processos',exact:true}).click()
 await expect(page.getByRole('link',{name:'Acessar autos de '+numero})).toBeVisible()
 await expect(page.getByRole('button',{name:'Cadastrar Processo',exact:true})).toHaveCount(0)
 await expect(page.getByRole('link',{name:'Cadastro em Lote',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Minutas',exact:true}).click()
 await expect(page.getByRole('button',{name:'Cadastrar prazo',exact:true})).toBeVisible()
 await expect(page.getByRole('link',{name:'Cadastro em Lote',exact:true})).toBeVisible()
})

test('reload keeps PGM and current route; explicit logout clears session',async({page})=>{await mock(page,{ceo:true});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await expect(page.getByRole('heading',{name:'Monitoramento processual e prioridades'})).toBeVisible();const before=page.url();await page.reload();await expect(page.getByRole('button',{name:'Trocar para CEO'})).toBeVisible();await expect(page.getByRole('heading',{name:'Monitoramento processual e prioridades'})).toBeVisible();expect(page.url()).toBe(before);await page.getByRole('button',{name:'Menu do usuário'}).click();await page.getByRole('button',{name:'Sair',exact:true}).click();await page.reload();await expect(page.getByRole('heading',{name:'Entrar no sistema'})).toBeVisible()});

test('autos toolbar is white, compact, read-only labels and export in menu',async({page})=>{await page.setViewportSize({width:1366,height:768});const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',andamentoAtual:'Fazer',ownerUid:uid}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();const bar=page.locator('.case-header');await expect(bar).toBeVisible();await expect(bar).toHaveCSS('background-color','rgb(255, 255, 255)');expect((await bar.boundingBox()).height).toBeLessThanOrEqual(56);const tags=bar.getByLabel('Etiquetas do processo');await expect(tags.getByText('Saúde',{exact:true})).toBeVisible();await expect(tags.getByRole('button')).toHaveCount(0);await expect(bar.getByRole('button',{name:'Baixar autos (ZIP)'})).toHaveCount(0);await bar.getByRole('button',{name:'Menu do processo'}).click();await expect(bar.getByRole('button',{name:'Baixar autos (ZIP)'})).toBeVisible()});

test('autos fill available viewport without bottom gap or page scroll',async({page})=>{const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',andamentoAtual:'Fazer',ownerUid:uid}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();await expect(page.locator('.case-split')).toBeVisible();for(const [width,height] of [[1920,1080],[1366,768],[1024,768]]){await page.setViewportSize({width,height});await expect.poll(async()=>Math.abs((await page.locator('.case-split').boundingBox()).y+(await page.locator('.case-split').boundingBox()).height-height)).toBeLessThanOrEqual(2);expect(await page.evaluate(()=>document.documentElement.scrollHeight-window.innerHeight)).toBeLessThanOrEqual(2);await expect(page.locator('.case-pdf-area')).toBeVisible()}await page.locator('.case-identity').click();await expect(page.locator('#case-details')).toBeVisible();await expect.poll(async()=>{const b=await page.locator('.case-split').boundingBox();return Math.abs(b.y+b.height-768)}).toBeLessThanOrEqual(2)});

test('imports a synthetic PJe PDF and separates its pieces without deadlines',async({page})=>{test.skip(!legacyStandalone,'Cadastro avulso foi retirado da Web; fluxo desktop inalterado.');
 const {PDFDocument,StandardFonts}=require('pdf-lib');
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
 const sheets=[['Número: 0000001-00.2026.8.08.0011','A. B. C. (REQUERENTE) ADVOGADA FICTÍCIA (ADVOGADO)','Assunto: Saúde'],['Petição inicial','Num. 123456 - Pág. 1'],['Continuação','Num. 123456 - Pág. 2'],['Decisão','Num. 234567 - Pág. 1']];
 for(const lines of sheets){const p=pdf.addPage();lines.forEach((line,i)=>p.drawText(line,{x:40,y:750-i*30,size:14,font}))}
 await page.setViewportSize({width:1366,height:768});await mock(page,{ceo:true});await login(page);
 await page.getByRole('button',{name:'Trocar para Procurador',exact:true}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('button',{name:'Cadastrar Processo',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Cadastrar processo'});
 await d.locator('input[type=file]').setInputFiles({name:'autos-teste.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
 await expect(d.getByLabel('Número CNJ',{exact:true})).toHaveValue('0000001-00.2026.8.08.0011',{timeout:30000});
 await expect(d.getByLabel('Nome da parte',{exact:true})).toHaveValue('A. B. C.');
 await d.getByRole('button',{name:'Documentos (3)',exact:true}).click();
 await expect(d.getByText('3 arquivo(s) · 2 com ID PJe')).toBeVisible();
 await d.getByRole('button',{name:'Próximo documento'}).click();
 await expect(d.getByText('Documento 123456 (p. 2-3).pdf',{exact:true})).toBeVisible();
 await expect(d.getByRole('button',{name:'Salvar processo'})).toBeInViewport();
 await d.getByRole('button',{name:'Prazos (opcional)'}).click();await expect(d.getByLabel('Próximo prazo (opcional)')).toHaveValue('');
});

test('compact autos tree and actions in process menu',async({page})=>{await page.setViewportSize({width:1680,height:900});const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();const tree=page.getByRole('complementary',{name:'Árvore do processo'});await expect(tree).toBeVisible();expect((await tree.boundingBox()).width).toBeCloseTo(330,0);await expect(tree.getByRole('textbox',{name:'Pesquisar documentos ou movimentos'})).toBeVisible();await expect(tree.locator('.case-tool-row')).toHaveCount(0);const menu=page.getByRole('button',{name:'Menu do processo'});await menu.click();await expect(page.getByRole('button',{name:'Importar documentos',exact:true})).toBeVisible();await page.getByRole('button',{name:'Filtros da árvore',exact:true}).click();await expect(tree.locator('.case-filter-panel')).toBeVisible();await menu.click();await page.getByRole('button',{name:'Ocultar árvore',exact:true}).click();await expect(tree).toHaveCount(0);await menu.click();await page.getByRole('button',{name:'Exibir árvore',exact:true}).click();await expect(tree).toBeVisible()});

test('tree resize by drag and keyboard persists and timeline dots are centered',async({page})=>{await page.setViewportSize({width:1680,height:900});const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid,historico:[{descricao:'Cadastro inicial do processo',data:'2026-11-27'}]}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();const tree=page.getByRole('complementary',{name:'Árvore do processo'}),divider=page.getByRole('separator',{name:'Ajustar largura da árvore'});await expect(divider).toBeVisible();await expect(divider).toHaveAttribute('aria-valuenow','330');const b=await divider.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+100,b.y+b.height/2,{steps:10});await page.mouse.up();await expect(divider).toHaveAttribute('aria-valuenow','430');expect((await tree.boundingBox()).width).toBeCloseTo(430,0);await divider.focus();await page.keyboard.press('ArrowLeft');await expect(divider).toHaveAttribute('aria-valuenow','414');await page.reload();await expect(divider).toHaveAttribute('aria-valuenow','414');const dot=tree.locator('.case-event-dot').first(),card=tree.locator('.case-event-card').first();await expect(dot).toHaveCSS('width','8px');await expect(dot.locator('svg')).toHaveCount(0);await expect(card).toHaveCSS('border-radius','8px');const d=await dot.boundingBox(),c=await card.boundingBox();expect(Math.abs(d.y+d.height/2-c.y-c.height/2)).toBeLessThanOrEqual(1);await expect(card).toBeVisible();const event=tree.locator('.case-event').first();expect(await event.evaluate(e=>[getComputedStyle(e,'::before').display,getComputedStyle(e,'::after').display])).toEqual(['none','none']);await divider.dblclick();await expect(divider).toHaveAttribute('aria-valuenow','330');await page.setViewportSize({width:700,height:900});await expect(divider).toBeHidden()});

test('process registration wraps its content without empty space beneath actions',async({page})=>{test.skip(!legacyStandalone,'Cadastro avulso foi retirado da Web; fluxo desktop inalterado.');
 await mock(page,{ceo:true});await login(page);await page.getByRole('button',{name:'Trocar para Procurador',exact:true}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('button',{name:'Cadastrar Processo',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Cadastrar processo'});
 for(const [width,height] of [[1920,1080],[1366,768],[1024,768]]){
  await page.setViewportSize({width,height});
  for(const tab of ['Dados do processo','Documentos','Prazos (opcional)','Observações']){
   await d.getByRole('button',{name:tab,exact:true}).click();
   await expect(d.getByRole('button',{name:'Salvar processo'})).toBeInViewport();
   const metrics=await d.evaluate(el=>{const b=el.getBoundingClientRect(),footer=el.querySelector('.work-dialog__footer').getBoundingClientRect(),body=el.querySelector('.work-dialog__body');return {bottomGap:b.bottom-footer.bottom,center:b.top+b.height/2-innerHeight/2,scroll:body.scrollHeight-body.clientHeight,height:b.height}});
   expect(metrics.bottomGap).toBeLessThanOrEqual(2);expect(Math.abs(metrics.center)).toBeLessThanOrEqual(2);expect(metrics.scroll).toBeLessThanOrEqual(1);expect(metrics.height).toBeLessThan(height-80);
  }
 }
});

test('timeline connector continues across dates without loose ends',async({page})=>{await page.setViewportSize({width:1366,height:768});const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid,historico:[{descricao:'Primeiro registro',data:'2026-11-26'},{descricao:'Segundo registro',data:'2026-11-27'},{descricao:'Terceiro registro',data:'2026-11-28'}]}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();const tree=page.getByRole('complementary',{name:'Árvore do processo'});await expect(tree.locator('.case-day')).toHaveCount(3);const result=await tree.locator('.case-day').evaluateAll(days=>days.map(day=>{const event=day.querySelector('.case-event'),heading=day.querySelector('h4');const before=getComputedStyle(event,'::before'),after=getComputedStyle(event,'::after'),connector=getComputedStyle(heading,'::before');return {before:before.display,after:after.display,heading:connector.content,headingHeight:parseFloat(connector.height),actualHeadingHeight:heading.getBoundingClientRect().height,top:day.getBoundingClientRect().top,bottom:day.getBoundingClientRect().bottom}}));expect(result[0].before).toBe('none');expect(result[0].after).not.toBe('none');expect(result[0].heading).toBe('none');for(let i=1;i<result.length;i++){expect(result[i].before).not.toBe('none');expect(result[i].heading).not.toBe('none');expect(result[i].headingHeight).toBeCloseTo(result[i].actualHeadingHeight,0);expect(result[i].top).toBeCloseTo(result[i-1].bottom,0)}expect(result[1].after).not.toBe('none');expect(result[2].after).toBe('none')});

test('document tree shows a single document label without auxiliary metadata',async({page})=>{await page.setViewportSize({width:1366,height:768});const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid,nomeDocumento:'107557234 - Petição inicial',linkDocumento:'https://example.invalid/qa.pdf',dataUltimoProtocolo:'2026-11-27',historico:[{descricao:'Cadastro inicial',data:'2026-11-28'}]}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();const tree=page.getByRole('complementary',{name:'Árvore do processo'}),piece=tree.getByRole('button',{name:'107557234 - Petição inicial',exact:true});await expect(piece).toBeVisible();await expect(tree.locator('.case-doc-type')).toHaveCount(0);await expect(tree.getByText('Data de referência',{exact:true})).toHaveCount(0);await tree.getByRole('button',{name:/Cadastro inicial/i}).click();await expect(piece.locator('.case-doc-link')).toHaveCSS('color','rgb(91, 104, 115)');await expect(piece.locator('.case-doc-link')).toHaveCSS('font-weight','500');await piece.click();await expect(piece.locator('.case-doc-link')).toHaveCSS('color','rgb(69, 100, 119)');await expect(piece).toHaveCSS('background-color','rgb(237, 242, 245)');await expect(piece).toHaveAttribute('aria-pressed','true')});

test('document time stays beside first title line with independent wrapping',async({page})=>{await page.setViewportSize({width:1366,height:768});const numero='0000001-00.2026.8.08.0011',href='https://example.invalid/qa-long.pdf',name='107557234 - Petição inicial com pedido de tutela provisória de urgência e documentação complementar';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid,nomeDocumento:name,linkDocumento:href,dataUltimoProtocolo:'2026-11-27'}},autosMetadata:{meta:{processId:'qa',documentKey:'link:'+href,indexDate:'2026-11-27',indexTime:'14:32',indexDateKind:'assinatura'}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();const tree=page.getByRole('complementary',{name:'Árvore do processo'}),piece=tree.locator('.case-piece-document').filter({hasText:name}),title=piece.locator('.case-doc-name'),time=piece.locator('.case-doc-time');await expect(time).toHaveText('14:32');for(const key of ['Home','End']){const divider=page.getByRole('separator',{name:'Ajustar largura da árvore'});await divider.focus();await page.keyboard.press(key);const a=await title.boundingBox(),b=await time.boundingBox();expect(a.x+a.width).toBeLessThanOrEqual(b.x);expect(Math.abs(a.y-b.y)).toBeLessThanOrEqual(2);expect(b.height).toBeLessThan(20);if(key==='Home')expect(a.height).toBeGreaterThan(20)}await expect(piece.locator('.case-event-meta')).toHaveCount(0)});

test('autos refresh has a stationary logo and honest progress',async({page})=>{const numero='0000001-00.2026.8.08.0011';await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid}}}});let calls=0,release;const gate=new Promise(r=>release=r);await page.route('**/functions/v1/sispro-drive-test',async route=>{if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'}});const {action}=route.request().postDataJSON();if(action==='files-list'&&++calls>1)await gate;return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(action==='status'?{connected:true}:[])});});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click();await expect.poll(()=>calls).toBe(1);await page.getByRole('button',{name:'Menu do processo'}).click();await page.getByRole('button',{name:'Atualizar árvore',exact:true}).click();try{const modal=page.getByRole('dialog',{name:'Progresso dos autos'});await expect(modal.getByRole('progressbar')).toHaveText('0%');await expect(modal.locator('.pje-loading-logo')).toHaveCSS('animation-name','none')}finally{release()}await expect(page.getByRole('dialog',{name:'Progresso dos autos'})).toHaveCount(0)});

test('opening autos shows skeleton until Drive list is available, even for an empty tree',async({page})=>{
 const numero='0000001-00.2026.8.08.0011'
 await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte fictícia',assunto:'Saúde',orgao:'Fazenda Pública',ownerUid:uid}}}})
 let release;const gate=new Promise(r=>release=r)
 await page.route('**/functions/v1/sispro-drive-test',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'}})
  const {action}=route.request().postDataJSON();if(action==='files-list')await gate
  return route.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(action==='status'?{connected:true}:[])})
 })
 await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await page.getByRole('button',{name:'Processos',exact:true}).click();await page.getByRole('link',{name:'Acessar autos de '+numero}).click()
 try{const skeleton=page.getByRole('dialog',{name:'Atualizando autos'});await expect(skeleton).toBeVisible();await expect(skeleton.getByText('Carregando autos…')).toBeVisible();await expect(skeleton.locator('.pje-skeleton-tree')).toBeVisible();await expect(skeleton.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow',/./);await expect(page.locator('.case-chronology-scroll')).toHaveCount(0)}finally{release()}
 await expect(page.getByRole('dialog',{name:'Atualizando autos'})).toHaveCount(0);await expect(page.getByRole('complementary',{name:'Árvore do processo'})).toBeVisible()
})

test('CEO dialogs use the native top layer and fit the viewport',async({page})=>{
 await mock(page,{ceo:true});await login(page);await page.getByRole('button',{name:'Instituições',exact:true}).click();await page.getByRole('button',{name:'Acessar Procuradoria de Teste'}).click();
 for(const [width,height] of [[1536,838],[1366,768],[1024,600],[390,700]]){
  await page.setViewportSize({width,height});await page.getByRole('button',{name:'Novo usuário',exact:true}).click();
  const d=page.getByRole('dialog',{name:'Cadastrar usuário'});await expect(d).toBeVisible();await expect(d.getByRole('heading',{name:'Cadastrar usuário'})).toBeInViewport();
  expect(await d.evaluate(el=>{const r=el.getBoundingClientRect(),h=el.querySelector('h2').getBoundingClientRect();return el.matches(':modal')&&r.top>=0&&r.left>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&el.contains(document.elementFromPoint(h.left+5,h.top+5))})).toBeTruthy();
  await page.keyboard.press('Escape');await expect(d).toHaveCount(0)
 }
});

test('institution card name opens workspace and edit remains independent',async({page})=>{
 await mock(page,{ceo:true});await login(page);await page.getByRole('button',{name:'Instituições',exact:true}).click();
 const card=page.locator('.ceo-institution-card').filter({hasText:'Procuradoria de Teste'});await expect(card).toBeVisible();await expect(page.getByLabel('Cabeçalho de instituições')).toBeVisible();
 const open=card.getByRole('button',{name:'Acessar Procuradoria de Teste'});await expect(open).toBeVisible();
 expect((await open.boundingBox()).height).toBeGreaterThan(100);
 await expect(card.getByRole('button',{name:'Editar Procuradoria de Teste'})).toHaveText('Editar instituição');await expect(page.getByLabel('Resumo das instituições')).toBeVisible();await card.getByRole('button',{name:'Editar Procuradoria de Teste'}).click();await expect(page.getByRole('dialog',{name:'Instituição'})).toBeVisible();await page.keyboard.press('Escape');
 await open.getByText('Procuradoria de Teste',{exact:true}).click();await expect(page.getByRole('heading',{name:'Procuradoria de Teste',exact:true})).toBeVisible();
});

test('institution masthead integrates metrics and exposes single creation action',async({page})=>{
 await mock(page,{ceo:true});await login(page);await page.getByRole('button',{name:'Instituições',exact:true}).click();
 const banner=page.getByLabel('Cabeçalho de instituições');await expect(banner).toBeVisible();await expect(banner.getByLabel('Resumo das instituições')).toBeVisible();
 await expect(page.getByRole('button',{name:'Nova instituição',exact:true})).toHaveCount(1);
 await expect(banner.locator('img.ceo-directory-illustration')).toBeVisible();
 await expect.poll(()=>banner.locator('img.ceo-directory-illustration').evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
 await banner.getByRole('button',{name:'Nova instituição',exact:true}).click();await expect(page.getByRole('dialog',{name:'Instituição'})).toBeVisible();await page.keyboard.press('Escape');
});

 test('dashboard counts independent deadlines and opens Minutas list focused on the deadline',async({page})=>{const numero='0000001-00.2026.8.08.0011',date=new Date(),key=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');const row={processo:numero,vencimento:key,parte:'Parte QA',item:'Prazo processual',ownerUid:uid,status:'Planejado'};await mock(page,{ceo:true,seed:{processos:{qa:{numero,parte:'Parte QA',prazo:key,ownerUid:uid}},prazos:{a:row,b:{...row,status:'Protocolado'}}}});await login(page);await page.getByRole('button',{name:'Trocar para Procurador'}).click();await expect(page.locator('.dashboard-task')).toHaveCount(1);await expect(page.locator('.dashboard-marker--deadline')).toHaveCount(1);await page.locator('.dashboard-task').click();await expect.poll(()=>new URL(page.url()).hash).toBe('#/minutas?prazo=a');await expect(page.getByRole('heading',{name:'Minutas',exact:true})).toBeVisible();await expect(page.locator('.minutas-card--focused')).toContainText('Parte QA')});

test.describe('busca de processos no cabeçalho (candidata)',()=>{
 test.skip(process.env.TEST_HEADER_PROCESS_SEARCH!=='true','Executar com o build local da candidata.')
 test('Pesquisa pelo CNJ, abre o resultado e recolhe a lupa por Esc ou clique fora',async({page})=>{
   await page.setViewportSize({width:1366,height:768})
   const number='0000001-00.2026.8.08.0011'
   await mock(page,{ceo:true,seed:{processos:{qa:{numero:number,parte:'Parte fictícia',assunto:'Saúde',ownerUid:uid,responsavel:'Procuradora Fictícia',classe:'Procedimento comum',valorCausa:'R$ 15.000,00'}}}})
   await login(page)
   const field=page.getByRole('textbox',{name:'Número do processo para busca',exact:true})
   await expect(field).toHaveCount(0)
   await page.getByRole('button',{name:'Trocar para Procurador',exact:true}).click()
   await expect(field).toBeVisible()
   await expect(field).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
   await expect(page.getByText('Pendências do gabinete',{exact:true})).toHaveCount(0)
   await field.fill('00000010020268080011')
   await field.press('Enter')
   const card=page.getByRole('article',{name:'Resultado da busca'})
   await expect(card.getByText('Procuradora Fictícia',{exact:true})).toBeVisible()
   await expect(card.getByText('Parte fictícia',{exact:true})).toBeVisible()
   await expect(card.getByText('Procedimento comum',{exact:true})).toBeVisible()
   await expect(card.getByText('R$ 15.000,00',{exact:true})).toBeVisible()
   await card.getByRole('link',{name:'Abrir autos',exact:true}).click()
   await expect.poll(()=>new URL(page.url()).hash).toBe('#/processos/'+number+'/autos')
   await expect(page.locator('.case-identity')).toContainText('Parte fictícia')
   const search=page.getByRole('button',{name:'Buscar processos',exact:true})
   await expect(search).toHaveAttribute('aria-expanded','false')
   await search.click()
   await expect(field).toBeFocused()
   await field.fill('0000002-00.2026.8.08.0011')
   await field.press('Enter')
   await expect(page.getByText('Nenhum processo disponível para esse número.',{exact:true})).toBeVisible()
   await page.keyboard.press('Escape')
   await expect(search).toBeFocused()
   await expect(search).toHaveAttribute('aria-expanded','false')
   await search.click()
   await page.locator('.brand-mark').click()
   await expect(search).toHaveAttribute('aria-expanded','false')
 })
 test('Não mostra busca a uma conta sem acesso à mecânica',async({page})=>{
   await mock(page,{level:0})
   await login(page)
   await expect(page.getByRole('search',{name:'Busca de processos'})).toHaveCount(0)
 })
 test('Card restrito omite a parte, a classe, o valor e qualquer link',async({page})=>{
   await mock(page,{level:1})
   await login(page)
   const field=page.getByRole('textbox',{name:'Número do processo para busca',exact:true})
   await field.fill('00000010020268080011')
   await field.press('Enter')
   const card=page.getByRole('article',{name:'Resultado da busca'})
   await expect(card.getByText('0000001-00.2026.8.08.0011',{exact:true})).toBeVisible()
   await expect(card.getByText('Procuradora Fictícia',{exact:true})).toBeVisible()
   await expect(card.getByText('Autos restritos',{exact:true})).toBeVisible()
   await expect(card.locator('dl')).toHaveCount(0)
   await expect(card.getByRole('link')).toHaveCount(0)
   await expect(card.getByRole('button')).toHaveCount(0)
 })
 test('No celular, busca fixa e lupa cabem no cabeçalho',async({page})=>{
   await page.setViewportSize({width:390,height:844})
   await mock(page,{level:3})
   await login(page)
   const field=page.getByRole('textbox',{name:'Número do processo para busca',exact:true})
   await expect(field).toBeInViewport()
   await page.evaluate(()=>{location.hash='/agenda'})
   await page.getByRole('button',{name:'Buscar processos',exact:true}).click()
   await expect(field).toBeInViewport()
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
 })
})

test('CEO cadastra escritório e encontra titular e equipe no celular',async({page})=>{
 test.skip(process.env.TEST_LAW_OFFICE!=='yes','Exige a versão candidata com cadastro de escritórios.')
 await page.setViewportSize({width:390,height:844})
 const officeWrites=[],memberWrites=[]
 const extraProfiles=['Titular fictícia','Estagiária fictícia'].map((display_name,i)=>({user_id:'qa-office-member-'+i,display_name,role:'user',active:true}))
 await mock(page,{ceo:true,officeWrites,memberWrites,extraProfiles});await login(page)
 await page.goto(url+'#/setores')
 await page.getByRole('button',{name:'Nova instituição',exact:true}).click()
 const dialog=page.getByRole('dialog',{name:'Instituição'})
 await dialog.getByLabel('Nome da instituição').fill('Escritório Azul QA')
 await dialog.getByLabel('Tipo',{exact:true}).selectOption('escritorio')
 await expect(dialog.getByLabel('Município')).toHaveCount(0)
 await expect(dialog.getByLabel('Sigla')).toHaveValue('ESC')
 await dialog.getByRole('button',{name:'Salvar instituição'}).click()
 await expect(page.getByRole('heading',{name:'Escritório Azul QA'})).toBeVisible()
 await expect(page.getByText('Equipe do escritório',{exact:true})).toBeVisible()
 expect(officeWrites).toHaveLength(1)
 expect(officeWrites[0]).toMatchObject({name:'Escritório Azul QA',institution_type:'escritorio',municipality:'',active:true})
 await page.getByRole('button',{name:'Novo usuário',exact:true}).click()
 const user=page.getByRole('dialog',{name:'Cadastrar usuário'})
 await expect(user.getByLabel('Cargo').locator('option')).toHaveText(['Titular do escritório','Assessor','Estagiário'])
 await expect(user.getByLabel('Cargo')).toHaveValue('Procurador-Geral')
 async function link(person){
  await user.getByLabel('Tipo de cadastro').selectOption('existing')
  await user.getByLabel('Conta existente').selectOption(person)
  await user.getByRole('button',{name:'Cadastrar usuário'}).click()
  await expect(user).toHaveCount(0)
 }
 await link('qa-office-member-0')
 await expect(page.getByRole('button',{name:'Titular fictícia Titular do escritório'})).toBeVisible()
 await page.getByRole('button',{name:'Novo usuário',exact:true}).click()
 await expect(user.getByLabel('Cargo')).toHaveValue('Assessor')
 await user.getByLabel('Cargo').selectOption('Estagiário')
 await expect(user.getByText('Lotação: Equipe do escritório.',{exact:false})).toBeVisible()
 await expect(user.getByLabel('Gabinete',{exact:true})).toHaveCount(0)
 await link('qa-office-member-1')
 await expect(page.getByRole('button',{name:'Estagiária fictícia Estagiário'})).toBeVisible()
 expect(memberWrites.map(m=>[m.institution_id,m.cabinet_id,m.role_id])).toEqual([
  ['qa-office','qa-office-team','qa-office-role-0'],['qa-office','qa-office-team','qa-office-role-2']
 ])
})
test('PGM indicates an account and only its holder consents',async({browser})=>{
 test.skip(process.env.TEST_MNI_POLL_AUTH!=='true','Opt-in candidate with mocked MNI authorization only');
 const leader=await browser.newContext({viewport:{width:390,height:844}});
 const holder=await browser.newContext({viewport:{width:390,height:844}});
 const ids={owner:'00000000-0000-4000-8000-000000000002',distributor:uid,grant:'00000000-0000-4000-8000-000000000003',revision:'00000000-0000-4000-8000-000000000004'};
 let status=null;const writes=[];
 try{
  async function setup(context,isHolder){
   const page=await context.newPage();
   await mock(page,{level:3});
   const headers={'access-control-allow-origin':new URL(url).origin,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type','content-type':'application/json'};
   const respond=(route,data)=>route.fulfill(route.request().method()==='OPTIONS'?{status:204,headers}:{status:200,headers,body:JSON.stringify(data)});
   await page.route('**/sispro_professional_profile',route=>respond(route,{contextKey:isHolder?'qa-holder':'qa-leader',profile:{},operationsEnabled:false}));
   await page.route('**/api/mni-conexao',route=>respond(route,{connected:false,revision:null,verifiedAt:null}));
   await page.route('**/sispro_mni_poll_grant_v1',route=>{
    if(route.request().method()==='OPTIONS')return respond(route,null);
    const args=route.request().postDataJSON(),{action_arg,degree_arg}=args;
    if(degree_arg==='2')return respond(route,action_arg==='options'&&!isHolder?{holders:[],distributors:[]}:null);
    if(action_arg==='status')return respond(route,status?{grant:ids.grant,revision:ids.revision,state:status,role:isHolder?'holder':'leader',holderName:'Titular fictícia',distributorName:'PGM fictício',recipient:'00000000000000'}:null);
    if(action_arg==='options')return respond(route,isHolder?null:{holders:[{id:ids.owner,name:'Titular fictícia',revision:ids.revision}],distributors:[{id:ids.distributor,name:'PGM fictício'}]});
    writes.push(args);
    if(action_arg==='nominate'&&!isHolder){status='pendingConsent';return respond(route,{pendingConsent:true})}
    if(action_arg==='consent'&&isHolder){status='active';return respond(route,{consented:true})}
    if(action_arg==='revoke'&&isHolder){status=null;return respond(route,{revoked:true})}
    throw Error('Unexpected action')
   });
   await login(page);
   await page.getByRole('button',{name:'Menu do usuário'}).click();
   await page.getByRole('button',{name:'Configurações',exact:true}).click();
   await page.getByRole('button',{name:'Tribunais',exact:true}).click();
   return page;
  }
  const p=await setup(leader,false);
  const section=p.getByRole('region',{name:'Autorização da busca automática'});
  await section.getByLabel('Titular da credencial').selectOption(ids.owner);
  await section.getByLabel('Distribuidor dos avisos').selectOption(ids.distributor);
  await section.getByLabel('CNPJ do destinatário autorizado no PJe').fill('00000000000000');
  await section.getByRole('button',{name:'Indicar conta'}).click();
  await expect(section.getByText('Aguardando autorização do titular')).toBeVisible();
  await expect(section.getByRole('button',{name:'Autorizar busca de avisos'})).toHaveCount(0);
  const q=await setup(holder,true), own=q.getByRole('region',{name:'Autorização da busca automática'});
  await own.getByLabel('Grau da busca automática').selectOption('2');
  await expect(own.getByText('Nenhuma indicação disponível para este perfil neste grau.')).toBeVisible();
  await own.getByLabel('Grau da busca automática').selectOption('1');
  await own.getByRole('button',{name:'Autorizar busca de avisos'}).click();
  await expect(own.getByText('Autorização concedida',{exact:true})).toBeVisible();
  q.once('dialog',d=>d.accept());
  await own.getByRole('button',{name:'Revogar autorização'}).click();
  await expect(own.getByText('Autorização revogada.')).toBeVisible();
  expect(writes).toEqual([
   {action_arg:'nominate',degree_arg:'1',owner_arg:ids.owner,distributor_arg:ids.distributor,recipient_arg:'00000000000000',revision_arg:ids.revision},
   {action_arg:'consent',degree_arg:'1',grant_arg:ids.grant,revision_arg:ids.revision},
   {action_arg:'revoke',degree_arg:'1',grant_arg:ids.grant,revision_arg:ids.revision}
  ]);
 }finally{await leader.close();await holder.close()}
});
