
const {test,expect}=require('@playwright/test');
const origin=process.env.EDITOR_TEST_ORIGIN||'http://127.0.0.1:4173';
const uid='00000000-0000-4000-8000-000000000001';
const numero='0000001-00.2026.8.08.0011';
async function fixture(page,level=2,jurisprudencia=0,autos=0){
 let professional={profile:{},contextKey:'standard:'+uid+':fixture',revision:null,canSign:false,canProtocol:false,operationsEnabled:false},professionalRequests=[];
 let library=[],fail=false,revision=1,data={processos:{p:{numero,parte:'Parte fictícia',ownerUid:uid}},prazos:{a:{processo:numero,item:'Contestação QA',vencimento:'2026-12-10',status:'Planejado',ownerUid:uid},b:{processo:numero,item:'Manifestação legada QA',vencimento:'2026-12-11',status:'Planejado',ownerUid:uid,minuta:{texto:'Texto antigo',status:'rascunho'}}}};
 if(jurisprudencia)data.precedentes={mine:{ementa:'Saúde: precedente pessoal fictício.\nSegundo parágrafo pessoal.',tribunal:'TJES',numeroProcesso:'QA-001',relator:'Relator fictício',createdByUid:uid,createdBy:'QA fictício',setorId:'web',createdAtTs:2},other:{ementa:'Saúde: precedente coletivo fictício.',tribunal:'STJ',numeroProcesso:'QA-002',createdByUid:'outro',setorId:'web',createdAtTs:1},foreign:{ementa:'Saúde: outro setor',tribunal:'STJ',numeroProcesso:'QA-003',createdByUid:uid,setorId:'outro-setor',createdAtTs:3}};
 const levels={processos:level,prazos:level,jurisprudencia,autos};
 await page.route('https://ntvxipvivhhjaebnnvcq.supabase.co/**',async route=>{
  const p=new URL(route.request().url()).pathname,method=route.request().method();
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,prefer','content-type':'application/json'};
  const respond=(body,status=200)=>route.fulfill({status,headers,body:JSON.stringify(body)});
  if(method==='OPTIONS')return route.fulfill({status:204,headers});
  if(p==='/auth/v1/token')return respond({access_token:'fixture-not-real',expires_in:300,user:{id:uid,email:'qa@example.invalid'}});
  if(p==='/auth/v1/user')return respond({id:uid,email:'qa@example.invalid'});
  if(p.endsWith('/sispro_profiles'))return respond([{user_id:uid,display_name:'QA fictício',role:'user',active:true}]);
  if(p.endsWith('/sispro_read_workspace'))return respond({data,revision,levels});
  if(p.endsWith('/sispro_mni_poll_grant_v1'))return respond(route.request().postDataJSON().action_arg==='options'?{holders:[],distributors:[]}:null)
  if(p.endsWith('/sispro_professional_profile')){const body=route.request().postDataJSON();professionalRequests.push(body);if(level<1)return respond({},403);if(body.action_arg==='read')return respond(professional);if(body.action_arg==='save'){const e=body.entry_arg;if(e.contextKey!==professional.contextKey||e.revision!==professional.revision)return respond({},409);professional={...professional,profile:e.profile,revision:String(Date.now())};return respond(professional)}return respond({},400)}
  if(p.endsWith('/sispro_minuta_library')){const {action_arg,entry_arg}=route.request().postDataJSON();if(action_arg==='list')return respond({entries:library,context:{key:'fixture:'+uid,name:'QA fictício',role:'Procurador',institution:'Procuradoria fictícia',uid,canWrite:level>=2,canShare:level>=3,canCabinet:level>=3}});if(level<2)return respond({},403);if(action_arg==='save'){if(entry_arg.scope!=='personal'&&level<3)return respond({},403);const item={...entry_arg,id:entry_arg.id||'model-'+(library.length+1),owner_uid:uid,revision:String(Date.now())};library=[...library.filter(x=>x.id!==item.id),item];return respond(item)}if(action_arg==='delete'){library=library.filter(x=>x.id!==entry_arg.id);return respond({deleted:true})}}
  if(p.endsWith('/sispro_write_workspace')){const body=route.request().postDataJSON();if(fail)return respond({code:'failure'},500);if(body.expected_revision!==revision)return respond({},409);data={...data,...body.changes};revision++;return respond(revision)}
  return respond([]);
 });
 return {getData:()=>data,fail:()=>{fail=true},recover:()=>{fail=false},getProfessionalRequests:()=>professionalRequests};
}
async function login(page){await page.goto(origin);await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid');await page.getByLabel('Senha',{exact:true}).fill('qa-password');await page.getByRole('button',{name:'Entrar',exact:true}).click();await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible();}
async function openCard(page,name,action,keepOpening=false){await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:name}).getByRole('button',{name:action,exact:true}).click();await expect(page.getByRole('textbox',{name:'Texto da minuta'})).toBeVisible();if(action==='Fazer'&&!keepOpening){const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.fill('');await page.getByRole('button',{name:'Limpar formatação'}).click();await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByLabel('Classificar parágrafo').selectOption('body');await page.getByRole('button',{name:'Classificar',exact:true}).click();await page.getByRole('button',{name:'Texto',exact:true}).click();}}
test('Fazer, formato, salvar, reabrir, concluir e visualizar sem cumprir prazo',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await expect(page.getByRole('navigation',{name:'Menu principal'})).toHaveCount(0);
 await editor.fill('Redação fictícia');await editor.press('Control+a');await page.getByRole('button',{name:'Negrito',exact:true}).click();
 await page.getByLabel('Fonte',{exact:true}).selectOption('Times New Roman');await page.getByLabel('Tamanho da fonte',{exact:true}).selectOption('14');
 await page.getByRole('button',{name:'Justificar',exact:true}).click();await page.getByRole('button',{name:'Salvar rascunho'}).click();
 await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.a.minuta.documento.versao).toBe(4);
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

test('réguas, margens, recuos, tabulação e estilos persistem e limpeza mantém texto',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.fill('Texto novo');await editor.press('End');await editor.press('Tab');await editor.press('End');await page.keyboard.type('final');
 await page.getByLabel('Estilo de texto',{exact:true}).selectOption('heading1');await page.getByLabel('Espaçamento entre linhas',{exact:true}).selectOption('2');
 await page.getByRole('button',{name:'Configurações de parágrafo'}).click();
 await page.getByLabel('Primeira linha (cm)',{exact:true}).fill('1.5');await page.getByLabel('Primeira linha (cm)',{exact:true}).press('Enter');
 await page.getByLabel('Espaçamento depois',{exact:true}).selectOption('12');
 await page.getByLabel('Intervalo de tabulação',{exact:true}).selectOption('20');
 await page.getByRole('button',{name:'Fechar configurações de formatação'}).click();
 await page.getByRole('button',{name:'Configurar margens'}).click();
 await page.getByLabel('Margem esquerda (cm)',{exact:true}).fill('3');await page.getByLabel('Margem esquerda (cm)',{exact:true}).press('Enter');
 await page.getByRole('button',{name:'Fechar configurações de formatação'}).click();
 const top=page.getByRole('slider',{name:'Margem superior',exact:true});await top.focus();await top.press('ArrowUp');await expect(top).toHaveAttribute('aria-valuenow','2.55');
 const left=page.getByRole('slider',{name:'Recuo esquerdo',exact:true});await left.scrollIntoViewIfNeeded();const b=await left.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+19,b.y+b.height/2,{steps:5});await page.mouse.up();
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();
 const doc=db.getData().prazos.b.minuta.documento.conteudo;expect(doc.attrs.margins.left).toBe(30);expect(doc.attrs.margins.top).toBe(25.5);expect(doc.content[0].attrs.leftMm).toBeGreaterThan(0);expect(doc.content[0].attrs.firstMm).toBe(15);expect(doc.content[0].attrs.line).toBe(2);expect(doc.content[0].attrs.after).toBe(12);expect(doc.content[0].attrs.tabMm).toBe(20);expect(doc.content[0].attrs.style).toBe('heading1');expect(db.getData().prazos.b.minuta.texto).toContain('\t');
 await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:'Manifestação legada QA'}).getByRole('button',{name:'Continuar'}).click();
 await expect(editor.locator('p')).toHaveAttribute('data-format-style','heading1');await expect(editor.locator('p')).toHaveCSS('line-height','40px');await expect(editor).toHaveCSS('padding-left','113.386px');await expect(editor.locator('p')).toHaveCSS('text-indent','56.6929px');
 await editor.press('Control+a');await page.getByRole('button',{name:'Limpar formatação'}).click();await expect(editor.locator('p')).toHaveAttribute('data-format-style','normal');await expect(editor).toContainText('Texto novo');
 await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(editor.locator('p')).toHaveAttribute('data-format-style','heading1');
});

test('paginação real de parágrafo longo, quebra manual, cabeçalho, rodapé, orientação e zoom',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 const long=Array.from({length:360},(_,i)=>'Trecho'+i+' do documento fictício.').join(' ');
 await editor.fill(long);
 await expect.poll(()=>page.locator('.minuta-page-frame').count()).toBeGreaterThan(1);
 const initial=await page.locator('.minuta-page-frame').count();
 const geometry=await editor.evaluate(el=>{const text=el.querySelector('p').firstChild;const a=document.createRange(),b=document.createRange();a.setStart(text,0);a.setEnd(text,7);b.setStart(text,text.length-8);b.setEnd(text,text.length);const frames=[...el.closest('.minuta-sheet-layout').querySelectorAll('.minuta-page-frame')].map(x=>x.getBoundingClientRect().toJSON());return {vertical:el.closest('.minuta-sheet-layout').classList.contains('minuta-vertical-pages'),first:a.getBoundingClientRect().toJSON(),last:b.getBoundingClientRect().toJSON(),width:el.clientWidth,height:el.clientHeight,scroll:el.scrollWidth,frames}});
 if(process.env.REQUIRE_VERTICAL_PAGES==='1')expect(geometry.vertical).toBe(true);
 if(geometry.vertical){
  expect(geometry.last.top-geometry.first.top).toBeGreaterThan(geometry.frames[0].height/2);
  expect(geometry.frames[1].left).toBeCloseTo(geometry.frames[0].left,0);
  expect(geometry.frames[1].top-geometry.frames[0].bottom).toBeCloseTo(24,0);
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+2);
  const scroll=page.locator('.minuta-editor-scroll');
  await scroll.evaluate(el=>{el.scrollTop=0});
  await expect(page.getByTestId('page-count')).toHaveText('Página 1 de '+initial);
  await page.getByRole('button',{name:'Próxima página'}).click();
  await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);
  await expect(page.getByTestId('page-count')).toHaveText('Página 2 de '+initial);
  await page.getByRole('button',{name:'Página anterior'}).click();
  await expect(page.getByTestId('page-count')).toHaveText('Página 1 de '+initial);
 }else{
  expect(geometry.last.left-geometry.first.left).toBeGreaterThan(geometry.width/2);
  expect(geometry.scroll).toBeGreaterThan(geometry.width);
  expect(geometry.height).toBeCloseTo(1123,0);
 }
 await editor.press('Control+End');await editor.press('Control+Enter');await page.keyboard.type('Fim da petição');
 await expect.poll(()=>page.locator('.minuta-page-frame').count()).toBeGreaterThanOrEqual(initial+1);
 await page.getByRole('button',{name:'Página',exact:true}).click();
 await page.getByLabel('Cabeçalho',{exact:true}).fill('Procuradoria fictícia');await page.getByLabel('Cabeçalho',{exact:true}).press('Enter');
 await page.getByLabel('Rodapé',{exact:true}).fill('Rodapé de teste');await page.getByLabel('Rodapé',{exact:true}).press('Enter');
 await page.getByLabel('Numeração automática').check();
 await expect(page.locator('.minuta-running-header').last()).toHaveText('Procuradoria fictícia');
 await expect(page.locator('.minuta-page-number').last()).toHaveText(/\d+ \/ \d+/);
 await page.getByLabel('Orientação da página').selectOption('landscape');
 await expect.poll(()=>editor.evaluate(el=>el.clientWidth)).toBeGreaterThan(1100);
 await page.getByLabel('Zoom do documento').selectOption('75');
 await expect.poll(()=>editor.evaluate(el=>el.getBoundingClientRect().width)).toBeLessThan(900);
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();
 let saved=db.getData().prazos.a.minuta;expect(saved.texto).toBe(long+'\nFim da petição');expect(saved.documento.conteudo.attrs.page).toEqual({orientation:'landscape',header:'Procuradoria fictícia',footer:'Rodapé de teste',numbering:true});expect(saved.documento.conteudo.content[1].attrs.pageBreakBefore).toBe(true);
 await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:'Contestação QA'}).getByRole('button',{name:'Continuar'}).click();
 await expect(editor.locator('p').last()).toHaveAttribute('data-page-break-before','true');await expect(editor.locator('p').first()).toHaveText(long);await expect(page.locator('.minuta-running-footer').last()).toContainText('Rodapé de teste');
 await editor.press('Control+End');await page.getByRole('button',{name:'Página',exact:true}).click();await page.getByRole('button',{name:'Remover quebra de página'}).click();await expect(editor.locator('p').last()).toHaveAttribute('data-page-break-before','false');
 await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(editor.locator('p').last()).toHaveAttribute('data-page-break-before','true');
});

test('Inserir tabela, símbolo, hyperlink, nota, citação e imagem; salvar e reabrir',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.fill('Petição');await editor.press('End');
 await page.getByRole('button',{name:'Inserir',exact:true}).click();
 await page.getByRole('button',{name:'Inserir símbolos',exact:true}).click();await page.getByRole('button',{name:'Inserir símbolo §',exact:true}).click();
 await page.getByRole('button',{name:'Inserir hyperlink',exact:true}).click();await page.getByLabel('Endereço do hyperlink').fill('https://example.org');await page.getByLabel('Texto do hyperlink').fill('Fonte');await page.getByRole('button',{name:'Aplicar hyperlink'}).click();await expect(editor.locator('a')).toHaveAttribute('href','https://example.org');
 await page.getByRole('button',{name:'Inserir nota de rodapé',exact:true}).click();await page.getByLabel('Texto da nota').fill('Nota de rodapé fictícia');await page.getByRole('button',{name:'Aplicar nota'}).click();await expect(page.locator('.minuta-page-notes')).toContainText('Nota de rodapé fictícia');
 await page.getByRole('button',{name:'Inserir citação',exact:true}).click();await page.getByLabel('Referência da citação').fill('Referência fictícia');await page.getByRole('button',{name:'Aplicar citação'}).click();await expect(editor.locator('cite')).toHaveText('Referência fictícia');
 await page.getByRole('button',{name:'Inserir imagem',exact:true}).click();
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=48;c.height=32;const ctx=c.getContext('2d');ctx.fillStyle='#0098D6';ctx.fillRect(0,0,48,32);return c.toDataURL('image/png').split(',')[1]});
 await page.getByLabel('Arquivo de imagem').setInputFiles({name:'ficticia.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.getByLabel('Descrição alternativa').fill('Imagem fictícia');await page.getByRole('button',{name:'Aplicar imagem'}).click();await expect(editor.locator('img[data-minuta-image]')).toHaveAttribute('alt','Imagem fictícia');
 await editor.press('End');await page.getByRole('button',{name:'Inserir tabela',exact:true}).click();await page.getByLabel('Linhas da tabela').selectOption('2');await page.getByLabel('Colunas da tabela').selectOption('2');await page.getByRole('button',{name:'Inserir tabela',exact:true}).last().click();
 await expect(editor.locator('table tr')).toHaveCount(2);await editor.locator('th p').first().click();await page.keyboard.type('Cabeçalho');await page.getByRole('button',{name:'Linha',exact:true}).click();await expect(editor.locator('table tr')).toHaveCount(3);
 await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(editor.locator('table tr')).toHaveCount(2);await page.getByRole('button',{name:'Refazer',exact:true}).click();await expect(editor.locator('table tr')).toHaveCount(3);
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.a.minuta.documento.versao).toBe(4);expect(db.getData().prazos.a.minuta.texto).toContain('Nota de rodapé fictícia');
 await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:'Contestação QA'}).getByRole('button',{name:'Continuar'}).click();
 await expect(editor.locator('table tr')).toHaveCount(3);await expect(editor.locator('img[data-minuta-image]')).toHaveAttribute('alt','Imagem fictícia');await expect(editor.locator('a')).toHaveAttribute('href','https://example.org');await expect(page.locator('.minuta-page-notes')).toContainText('Nota de rodapé fictícia');
 await editor.press('Control+Home');await editor.press('Control+Enter');await expect.poll(()=>page.locator('.minuta-page-frame').count()).toBeGreaterThan(1);await expect(page.locator('[data-page="2"] .minuta-page-notes')).toContainText('Nota de rodapé fictícia');
});

test('DOCX local, confirmação e roundtrip; PDF e impressão física',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer')
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});const long=Array.from({length:220},(_,i)=>'Trecho '+i+' de uma petição fictícia.').join(' ')
 await editor.fill(long);await editor.press('Control+a');await page.getByRole('button',{name:'Negrito',exact:true}).click();await editor.press('Control+End');await editor.press('Control+Enter');await page.keyboard.type('Encerramento')
 await page.getByRole('button',{name:'Arquivo',exact:true}).click()
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Exportar DOCX',exact:true}).click()]);const file=await download.path();expect(download.suggestedFilename()).toMatch(/\.docx$/)
 await page.getByLabel('Selecionar arquivo DOCX').setInputFiles({name:'exportado.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:require('node:fs').readFileSync(file)});await expect(page.getByRole('dialog',{name:'Confirmar importação DOCX'})).toBeVisible();await page.getByRole('button',{name:'Cancelar importação'}).click();await expect(editor).toContainText('Encerramento')
 await page.getByLabel('Selecionar arquivo DOCX').setInputFiles({name:'exportado.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:require('node:fs').readFileSync(file)});await page.getByRole('button',{name:'Confirmar substituição'}).click();await expect(editor.locator('p').first()).toHaveText(long);await expect(editor.locator('strong').first()).toHaveText(long);await expect(editor.locator('p').last()).toHaveAttribute('data-page-break-before','true')
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.a.minuta.texto).toBe(long+'\nEncerramento')
 const [pdf]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Gerar PDF',exact:true}).click()]);const bytes=require('node:fs').readFileSync(await pdf.path());expect(bytes.subarray(0,5).toString()).toBe('%PDF-');const {PDFDocument}=require('pdf-lib');const parsed=await PDFDocument.load(bytes);expect(parsed.getPageCount()).toBeGreaterThan(1);expect(parsed.getPage(0).getWidth()).toBeCloseTo(595.28,1)
 await page.evaluate(()=>{window.print=()=>{window.__printedPages=document.querySelectorAll('#minuta-print-root .minuta-print-page').length}})
 await page.getByRole('button',{name:'Imprimir / PDF pesquisável',exact:true}).click();expect(await page.evaluate(()=>window.__printedPages)).toBe(parsed.getPageCount());const printed=await page.pdf({preferCSSPageSize:true,printBackground:true});const printedDoc=await PDFDocument.load(printed);expect(printedDoc.getPageCount()).toBe(parsed.getPageCount());const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sispro-print-'));try{const pdfPath=path.join(dir,'print.pdf');fs.writeFileSync(pdfPath,printed);const txt=cp.execFileSync('pdftotext',[pdfPath,'-'],{encoding:'utf8'});expect(txt).toContain('Encerramento');expect(txt.match(/Encerramento/g)).toHaveLength(1);expect(txt).toContain('Trecho 0');expect(txt).toContain('Trecho 219')}finally{fs.rmSync(dir,{recursive:true,force:true});await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))}
});

test('DOCX independente com formatação, imagem, tabela, nota e hyperlink; exportação reaberta por leitor externo',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer')
 const fs=require('node:fs'),cp=require('node:child_process'),os=require('node:os'),path=require('node:path');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sispro-docx-'));const external=path.join(dir,'externo.docx')
 try{
  cp.execFileSync(process.env.DOCX_TEST_PYTHON||'python3',['tests/fixtures/docx_interop.py','create',external])
  const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.fill('Original protegido')
  await page.getByRole('button',{name:'Arquivo',exact:true}).click();await page.getByLabel('Selecionar arquivo DOCX').setInputFiles(external)
  await expect(page.getByRole('dialog',{name:'Confirmar importação DOCX'})).toBeVisible();await expect(editor).toHaveText('Original protegido');await page.getByRole('button',{name:'Confirmar substituição'}).click()
  await expect(editor.locator('strong').first()).toContainText('Petição de teste');await expect(editor.locator('table tr')).toHaveCount(2);await expect(editor.locator('a')).toHaveAttribute('href','https://example.org');await expect(editor.locator('img[data-minuta-image]')).toHaveCount(1)
  await expect(page.locator('.minuta-page-notes').first()).toContainText('Nota externa fictícia');await expect(page.locator('.minuta-running-header').first()).toHaveText('Cabeçalho fictício')
  await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(editor).toHaveText('Original protegido');await page.getByRole('button',{name:'Refazer',exact:true}).click()
  await page.getByRole('button',{name:'Arquivo',exact:true}).click();const [dl]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Exportar DOCX',exact:true}).click()]);const out=path.join(dir,'sispro.docx');await dl.saveAs(out);cp.execFileSync(process.env.DOCX_TEST_PYTHON||'python3',['tests/fixtures/docx_interop.py','verify',out])
  await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.a.minuta.texto).toContain('Nota externa fictícia')
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('biblioteca pessoal: modelo de minuta, variável ausente, revisão, cancelamento e desfazer; trecho sem sobrescrever',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.fill('Processo {{processo}} — {{orgao}}');
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Novo item'}).click();
 await page.getByLabel('Título do item').fill('Modelo fictício');await expect(page.getByLabel('Compartilhamento do item').locator('option')).toHaveCount(1);
 await page.getByRole('button',{name:'Salvar item'}).click();await expect(page.getByText('Modelo fictício',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Fechar biblioteca'}).click();await editor.fill('Original protegido');await page.getByRole('button',{name:'Biblioteca',exact:true}).click();
 await page.locator('.minuta-library-items article').filter({hasText:'Modelo fictício'}).getByRole('button',{name:'Usar'}).click();
 await expect(page.getByRole('button',{name:'Confirmar substituição'})).toBeDisabled();await page.getByLabel('Valor Órgão judicial').fill('Vara fictícia');
 await page.getByRole('button',{name:'Cancelar aplicação'}).click();await expect(editor).toHaveText('Original protegido');
 await page.locator('.minuta-library-items article').filter({hasText:'Modelo fictício'}).getByRole('button',{name:'Usar'}).click();await page.getByLabel('Valor Órgão judicial').fill('Vara fictícia');
 await page.getByRole('button',{name:'Confirmar substituição'}).click();await expect(editor).toHaveText('Processo '+numero+' — Vara fictícia');await page.getByRole('button',{name:'Fechar biblioteca'}).click();
 await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(editor).toHaveText('Original protegido');
 await editor.press('End');await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Novo item'}).click();await page.getByLabel('Título do item').fill('Trecho fictício');await page.getByLabel('Tipo do item').selectOption('snippet');await page.getByLabel('Conteúdo do item').fill(' — {{usuario}}');await page.getByRole('button',{name:'Salvar item'}).click();
 await page.locator('.minuta-library-items article').filter({hasText:'Trecho fictício'}).getByRole('button',{name:'Usar'}).click();await page.getByRole('button',{name:'Confirmar aplicação'}).click();await expect(editor).toContainText('Original protegido');await expect(editor).toContainText('QA fictício');
 await page.getByRole('button',{name:'Fechar biblioteca'}).click();await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();expect(db.getData().prazos.a.status).toBe('Planejado')
});

test('Configurações: criar modelo independente, regras herdadas, aplicar padrão sem trocar texto',async({page})=>{
 await fixture(page);await login(page);await page.goto(origin+'/#/configuracoes')
 await page.getByRole('button',{name:'Estilo das peças',exact:true}).click()
 await page.getByRole('button',{name:/Padrão geral de petições/}).click();await page.getByRole('button',{name:'Novo padrão'}).click();await page.getByLabel('Nome do modelo').fill('Padrão QA')
 await expect(page.getByText('Prévia do padrão',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Carregar padrão PGM AMUR'}).click()
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Padrão QA',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Estilo das peças',exact:true}).last().click();await page.getByRole('button',{name:/Modelos de petições/}).click();await page.getByRole('button',{name:'Novo modelo'}).click();await page.getByRole('button',{name:/Criar documento/}).click();await page.getByLabel('Nome do modelo').fill('Modelo independente')
 await page.getByRole('textbox',{name:'Documento do modelo'}).fill('Texto {{processo}}')
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Modelo independente',{exact:true})).toBeVisible()
 await openCard(page,'Contestação QA','Fazer');const ed=page.getByRole('textbox',{name:'Texto da minuta'});await ed.fill('Conteúdo jurídico fictício')
 await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Aplicar padrão geral'}).click();await page.getByRole('button',{name:'Confirmar formatação'}).click()
 await expect(ed).toHaveText('Conteúdo jurídico fictício');await expect(ed.locator('p')).toHaveCSS('text-align','justify')
 await page.getByRole('button',{name:'Página',exact:true}).click();await expect(page.getByLabel('Papel da página')).toHaveValue('letter')
});

test('Pesquisa STJ abre ao lado do editor, não cresce a faixa e permanece entre abas',async({page})=>{
 await page.setViewportSize({width:1600,height:900});await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await page.getByRole('button',{name:'Texto',exact:true}).click();
 const controls=page.locator('.minuta-editor-controls'),scroll=page.locator('.minuta-editor-scroll');
 const height=(await controls.boundingBox()).height;
 const open=page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true});
 await open.click();const sidebar=page.getByRole('complementary',{name:'Pesquisa de jurisprudência'});
 await expect(sidebar).toBeVisible();await expect(open).toHaveAttribute('aria-expanded','true');
 expect((await controls.boundingBox()).height).toBeCloseTo(height,0);
 expect(await controls.locator('.form-panel').count()).toBe(0);
 const left=await scroll.boundingBox(),right=await sidebar.boundingBox();
 expect(right.x).toBeGreaterThanOrEqual(left.x+left.width-1);
 expect(right.y).toBeCloseTo(left.y,0);
 await sidebar.getByRole('searchbox').fill('saude');
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
 await expect(sidebar.getByRole('searchbox')).toHaveValue('saude');
 await expect(editor).toHaveText('Texto antigo');
 await page.setViewportSize({width:390,height:844});await expect(sidebar).toBeInViewport();
 await sidebar.getByRole('button',{name:'Fechar pesquisa de jurisprudência'}).click();
 await expect(sidebar).toHaveCount(0);await expect(editor).toBeVisible();
});
test('Sem acesso à jurisprudência, editor não oferece pesquisa',async({page})=>{
 await fixture(page,2,0);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 await page.getByRole('button',{name:'Texto',exact:true}).click();
 await expect(page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})).toHaveCount(0);
});

test('STJ insere ementa como parágrafos contínuos iguais aos exibidos, com origem e desfazer',async({page})=>{
 await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.press('End');
 await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true}).click()
 const sidebar=page.getByRole('complementary',{name:'Pesquisa de jurisprudência'})
 await sidebar.getByRole('searchbox').fill('saude');await sidebar.getByRole('button',{name:'Pesquisar',exact:true}).click()
 const card=sidebar.locator('.stj-result').first();await expect(card).toBeVisible({timeout:30000})
 const paragraphs=await card.locator('.stj-result__body').first().locator('p').allTextContents()
 const source=await card.getByRole('link',{name:/Arquivo oficial/}).getAttribute('href')
 await card.getByRole('button',{name:'Inserir na minuta'}).click()
 await expect(sidebar.getByRole('status')).toContainText('Citação inserida')
 const inserted=editor.locator('p[data-legal-role="quote"]')
 await expect(inserted).toHaveCount(paragraphs.length+1)
 for(let i=0;i<paragraphs.length;i++){await expect(inserted.nth(i)).toHaveText(paragraphs[i]);await expect(inserted.nth(i)).toHaveCSS('text-align','justify')}
 await expect(inserted.last()).toContainText(source);await expect(inserted.last()).toContainText('CC BY');await expect(editor.locator('p').first()).toHaveText('Texto antigo')
 await page.getByRole('button',{name:'Texto',exact:true}).click();await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(editor).toHaveText('Texto antigo')
});

test('atalhos só em Texto e acervo pesquisável com filtro de autoria e inserção',async({page})=>{
 await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar')
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.press('End')
 const tools=page.getByRole('toolbar',{name:'Formatação de texto'});const pattern=tools.getByRole('button',{name:'Aplicar padrão geral',exact:true}),search=tools.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})
 await expect(pattern).toHaveAttribute('title','Aplicar padrão geral');await expect(search).toHaveAttribute('title','Pesquisar jurisprudência');await expect(search).toHaveText('')
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await expect(page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})).toHaveCount(0)
 await page.getByRole('button',{name:'Texto',exact:true}).click();await search.click();const sidebar=page.getByRole('complementary',{name:'Pesquisa de jurisprudência'})
 await sidebar.getByRole('button',{name:'Acervo',exact:true}).click();await sidebar.getByRole('searchbox',{name:'Pesquisar no acervo'}).fill('saude')
 await expect(sidebar.locator('.saved-juris-result')).toHaveCount(2)
 await sidebar.getByRole('button',{name:'Meus cadastros',exact:true}).click();await expect(sidebar.locator('.saved-juris-result')).toHaveCount(1)
 await expect(sidebar.getByText('QA-001',{exact:true})).toBeVisible();await expect(sidebar.getByText('QA-002',{exact:true})).toHaveCount(0)
 await sidebar.getByRole('button',{name:'Inserir na minuta'}).click();await expect(editor.locator('p[data-legal-role="quote"]').first()).toHaveText('Saúde: precedente pessoal fictício.');await expect(editor.locator('p[data-legal-role="quote"]').first()).toHaveCSS('text-align','justify');await expect(editor).toContainText('Segundo parágrafo pessoal.');await expect(editor).toContainText('Texto antigo')
});

test('nova minuta abre com estrutura processual e dados pendentes, rascunho reabre sem duplicação',async({page})=>{
 const db=await fixture(page);await login(page);await openCard(page,'Contestação QA','Fazer',true)
 const editor=page.getByRole('textbox',{name:'Texto da minuta'})
 await expect(editor.locator('p[data-legal-role="address"]')).toContainText('{{orgao}}')
 await expect(editor.locator('p[data-legal-role="case"]')).toHaveText('Processo n.º '+numero)
 await expect(editor.locator('p[data-legal-role="title"]')).toHaveText('CONTESTAÇÃO QA')
 await expect(editor).toContainText('{{ente_representado}}');await expect(editor).toContainText('Parte fictícia')
 await page.getByRole('button',{name:'Concluir minuta'}).click();await expect(page.getByRole('alert')).toContainText('variáveis pendentes')
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible()
 const original=db.getData().prazos.a.minuta.texto
 await page.getByRole('button',{name:'Minutas',exact:true}).click();await page.locator('article.minutas-card').filter({hasText:'Contestação QA'}).getByRole('button',{name:'Continuar',exact:true}).click()
 await expect(editor.locator('p[data-legal-role="case"]')).toHaveCount(1);expect(db.getData().prazos.a.minuta.texto).toBe(original)
});

test('configuração da abertura é salva e aplicada automaticamente com fundamento editável',async({page})=>{
 await fixture(page);await login(page);await page.goto(origin+'/#/configuracoes')
 await page.getByRole('button',{name:'Estilo das peças',exact:true}).last().click()
 await page.getByRole('button',{name:/Padrão geral de petições/}).click()
 await page.getByRole('button',{name:'Novo padrão'}).click()
 await page.getByRole('button',{name:'Estrutura inicial',exact:true}).click()
 await page.getByLabel('Ente representado',{exact:true}).fill('Município de Exemplo')
 await page.getByLabel('Novo tipo de peça',{exact:true}).fill('Contestação QA')
 await page.getByRole('button',{name:'Adicionar tipo'}).click()
 await page.getByLabel('Fundamento legal padrão').fill('art. 335 do CPC')
 await page.getByLabel('Texto posterior ao título').fill('à pretensão de {{parte}}.')
 await page.getByRole('button',{name:'Salvar modelo'}).click()
 await expect(page.getByText('Modelo salvo na biblioteca.')).toBeVisible()
 await openCard(page,'Contestação QA','Fazer',true)
 const ed=page.getByRole('textbox',{name:'Texto da minuta'})
 await expect(ed).toContainText('O MUNICÍPIO DE EXEMPLO')
 await expect(ed).toContainText('art. 335 do CPC')
 await expect(ed).toContainText('à pretensão de Parte fictícia.')
 await page.getByRole('button',{name:'Preencher campos pendentes'}).click()
 await page.getByRole('dialog',{name:'Preencher campos pendentes'}).getByLabel('Órgão judicial').fill('AO JUÍZO DA VARA FICTÍCIA')
 await page.getByRole('button',{name:'Aplicar campos'}).click()
 await expect(ed).toContainText('AO JUÍZO DA VARA FICTÍCIA')
 await expect(page.getByRole('button',{name:'Preencher campos pendentes'})).toHaveCount(0)
});

test('Minutas alterna cartões e linhas, conserva grupos e ações e restaura preferência',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await fixture(page,2,0,1);await login(page);await page.getByRole('button',{name:'Minutas',exact:true}).click();
 const list=page.getByRole('button',{name:'Exibir em lista'}),grid=page.getByRole('button',{name:'Exibir em grade'});
 await expect(grid).toHaveAttribute('aria-pressed','true');await expect(page.locator('.minutas-section')).toHaveCount(2);await expect(page.locator('.minutas-shelf--grid article')).toHaveCount(2);
 await list.click();await expect(list).toHaveAttribute('aria-pressed','true');await expect(page.locator('.minutas-shelf--list article')).toHaveCount(2);await expect(page.locator('.minutas-arrows')).toHaveCount(0);
 const card=page.locator('article.minutas-card').filter({hasText:'Contestação QA'});await expect(card.getByRole('button',{name:'Fazer'})).toBeEnabled();await expect(card.getByRole('link',{name:'Autos'})).toBeVisible();await card.getByRole('button',{name:'Comentar'}).click();await expect(page.getByRole('dialog',{name:'Comentários'})).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'Fechar',exact:true}).last().click();
 await page.getByRole('textbox',{name:'Pesquisar minutas'}).fill('Contestação QA');await expect(page.locator('.minutas-card')).toHaveCount(1);await page.getByRole('textbox',{name:'Pesquisar minutas'}).fill('');
 await page.getByRole('button',{name:'Processos',exact:true}).click();await expect(page.getByRole('button',{name:'Exibir em grade'})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:'Minutas',exact:true}).click();await expect(list).toHaveAttribute('aria-pressed','true');
 await page.reload();await expect(list).toHaveAttribute('aria-pressed','true');await expect(page.locator('.minutas-shelf--list article')).toHaveCount(2);await page.setViewportSize({width:390,height:844});await expect(card.getByRole('button',{name:'Fazer'})).toBeVisible();await grid.click();await expect(page.locator('.minutas-shelf--grid article')).toHaveCount(2);
});

test('alternância de Minutas não libera Autos sem permissão',async({page})=>{await fixture(page,2,0,0);await login(page);await page.getByRole('button',{name:'Minutas',exact:true}).click();await expect(page.locator('.minutas-card').first()).toBeVisible();await expect(page.locator('.minutas-card').getByRole('link',{name:'Autos'})).toHaveCount(0);await page.getByRole('button',{name:'Exibir em lista'}).click();await expect(page.locator('.minutas-shelf--list article')).toHaveCount(2);await expect(page.locator('.minutas-card').getByRole('link',{name:'Autos'})).toHaveCount(0)});

test('identidade com imagens privadas: cadastro, primeira página, persistência e exportações',async({page})=>{
 const db=await fixture(page);await login(page);await page.goto(origin+'/#/configuracoes')
 await page.getByRole('button',{name:'Estilo das peças',exact:true}).last().click()
 await page.getByRole('button',{name:/Identidade documental/}).click()
 await page.getByRole('button',{name:'Configurar imagens — Pessoal'}).click()
 const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=600;c.height=60;const ctx=c.getContext('2d');ctx.fillStyle='#006b9a';ctx.fillRect(0,0,600,60);return c.toDataURL('image/png').split(',')[1]}),'base64')
 await page.getByLabel('Enviar imagem de cabeçalho').setInputFiles({name:'qa.png',mimeType:'image/png',buffer:png})
 await expect(page.getByLabel('Cabeçalho — Exibir')).toBeVisible()
 await page.getByLabel('Cabeçalho — Exibir').selectOption('first')
 await page.getByLabel('Enviar imagem de rodapé').setInputFiles({name:'qa.png',mimeType:'image/png',buffer:png})
 await expect(page.getByLabel('Rodapé — Exibir')).toBeVisible()
 await page.getByLabel('Numeração da identidade').selectOption('true')
 await page.getByRole('button',{name:'Salvar modelo'}).click()
 await expect(page.getByText('Modelo salvo na biblioteca.')).toBeVisible()
 await openCard(page,'Contestação QA','Fazer',true)
 const ed=page.getByRole('textbox',{name:'Texto da minuta'})
 await expect(page.locator('.minuta-page-frame[data-page="1"] img[data-identity-slot="header"]')).toBeVisible()
 await ed.fill('Petição fictícia');await ed.press('End');await ed.press('Control+Enter');await page.keyboard.type('Segunda página')
 await expect(page.locator('.minuta-page-frame[data-page="2"]')).toBeVisible()
 await expect(page.locator('.minuta-page-frame[data-page="2"] img[data-identity-slot="header"]')).toHaveCount(0)
 await expect(page.locator('.minuta-page-frame[data-page="2"] img[data-identity-slot="footer"]')).toBeVisible()
 await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible()
 expect(db.getData().prazos.a.minuta.documento.conteudo.attrs.page.identity.header.pages).toBe('first')
 await page.getByRole('button',{name:'Arquivo',exact:true}).click()
 const [docx]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Exportar DOCX'}).click()])
 const {unzipSync,strFromU8}=require('fflate');const zip=unzipSync(require('node:fs').readFileSync(await docx.path()))
 expect(strFromU8(zip['word/header2.xml'])).toContain('w:drawing')
 expect(strFromU8(zip['word/footer1.xml'])).toContain('NUMPAGES')
 const [pdf]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Gerar PDF',exact:true}).click()])
 const parsed=await require('pdf-lib').PDFDocument.load(require('node:fs').readFileSync(await pdf.path()));expect(parsed.getPageCount()).toBe(2)
 await page.evaluate(()=>{window.print=()=>{}})
 await page.getByRole('button',{name:'Imprimir / PDF pesquisável'}).click()
 await expect(page.locator('#minuta-print-root img[data-identity-slot="header"]')).toHaveCount(1)
 await expect(page.locator('#minuta-print-root img[data-identity-slot="footer"]')).toHaveCount(2)
 const printed=await page.pdf({preferCSSPageSize:true,printBackground:true});expect((await require('pdf-lib').PDFDocument.load(printed)).getPageCount()).toBe(2)
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
});

test('Autos ao lado: consulta permitida, divisão, inversão e rascunho preservado',async({page})=>{
 await page.setViewportSize({width:1600,height:900});const db=await fixture(page,2,1,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});await editor.fill('Texto não salvo QA');const before=await editor.textContent();const btn=page.getByRole('button',{name:'Abrir autos ao lado'});await btn.click();const pane=page.getByRole('complementary',{name:'Autos ao lado da minuta'});await expect(pane).toBeVisible();await expect(pane.getByRole('complementary',{name:'Árvore do processo'})).toBeVisible();await expect(editor).toHaveText(before);await expect(pane.getByRole('button',{name:'Menu do processo'})).toHaveCount(0);
 const separator=page.getByRole('separator',{name:'Ajustar divisão entre minuta e autos'});await expect(separator).toHaveAttribute('aria-valuenow','50');await separator.focus();await page.keyboard.press('ArrowRight');await expect(separator).toHaveAttribute('aria-valuenow','52');await separator.dblclick();await expect(separator).toHaveAttribute('aria-valuenow','50');await pane.getByRole('button',{name:'Inverter lados'}).click();await expect(page.locator('.minuta-editor-workspace--left')).toBeVisible();await expect(editor).toHaveText(before);await pane.getByRole('button',{name:'Ocultar cronologia'}).click();await expect(pane.getByRole('complementary',{name:'Árvore do processo'})).toHaveCount(0);await pane.getByRole('button',{name:'Exibir cronologia'}).click();await expect(pane.getByRole('complementary',{name:'Árvore do processo'})).toBeVisible();
 await page.getByRole('button',{name:'Pesquisar jurisprudência'}).click();await expect(pane).toHaveCount(0);await expect(page.getByRole('complementary',{name:'Pesquisa de jurisprudência'})).toBeVisible();await btn.click();await expect(pane).toBeVisible();await expect(page.locator('.minuta-editor-workspace--left')).toBeVisible();await pane.getByRole('button',{name:'Fechar autos'}).click();await expect(editor).toHaveText(before);expect(db.getData().prazos.b.minuta.texto).toBe('Texto antigo');await page.getByRole('button',{name:'Salvar rascunho'}).click();await expect(page.getByText('Rascunho salvo',{exact:true})).toBeVisible();
});
test('Autos ao lado não aparece para perfil sem acesso aos autos',async({page})=>{await fixture(page,2,0,0);await login(page);await openCard(page,'Manifestação legada QA','Continuar');await expect(page.getByRole('button',{name:'Abrir autos ao lado'})).toHaveCount(0)});

test('consulta lateral lê PDF fictício do processo correto sem alterações',async({page})=>{
 const {PDFDocument}=require('pdf-lib');const pdf=await PDFDocument.create();pdf.addPage();const bytes=Array.from(await pdf.save());
 await page.addInitScript(({bytes})=>{window.siproFiles={list(pid){return pid==='p'?[{id:'qa-pdf',name:'Documento fictício QA.pdf',source:'local',date:'2026-11-20T10:00:00Z',size:bytes.length}]:[]},read(pid,id){if(pid!=='p'||id!=='qa-pdf')throw Error('Escopo incorreto');return Uint8Array.from(bytes)}}}, {bytes});
 await page.setViewportSize({width:1600,height:900});await fixture(page,2,0,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');await page.getByRole('button',{name:'Abrir autos ao lado'}).click();const pane=page.getByRole('complementary',{name:'Autos ao lado da minuta'});
 await expect(pane.locator('iframe[title="Documento fictício QA.pdf"]')).toHaveAttribute('src',/^blob:/);await expect(pane.getByRole('link',{name:'Baixar documento'})).toBeVisible();await expect(pane.getByRole('button',{name:'Remover PDF local'})).toHaveCount(0);await expect(pane.getByRole('button',{name:'Editar informações do documento'})).toHaveCount(0);
 const divider=page.getByRole('separator',{name:'Ajustar divisão entre minuta e autos'}),b=await divider.boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+100,b.y+b.height/2,{steps:5});await page.mouse.up();expect(Number(await divider.getAttribute('aria-valuenow'))).toBeGreaterThan(50);
 await pane.getByRole('button',{name:'Inverter lados'}).click();const editor=page.locator('.minuta-editor-scroll');expect((await pane.boundingBox()).x).toBeLessThan((await editor.boundingBox()).x);await pane.getByRole('button',{name:'Fechar autos'}).click();await page.getByRole('button',{name:'Abrir autos ao lado'}).click();await expect(page.locator('.minuta-editor-workspace--left')).toBeVisible();await expect(pane.locator('iframe')).toHaveAttribute('src',/^blob:/);
});

test('perfil profissional, cofre local e assinatura somente em nova minuta',async({page})=>{
 const db=await fixture(page);await login(page);await page.goto(origin+'/#/perfil');
 await page.getByLabel('Nome para assinatura',{exact:true}).fill('Pessoa Fictícia');
 await page.getByLabel('Cargo profissional',{exact:true}).fill('Procurador');
 await page.getByLabel('Número OAB',{exact:true}).fill('12345');
 await page.getByLabel('UF da OAB',{exact:true}).selectOption('ES');
 await page.getByLabel('Inserir assinatura textual nas novas minutas').check();
 await page.getByRole('button',{name:'Salvar perfil profissional'}).click();
 await expect(page.getByText('Perfil salvo. A assinatura será aplicada somente às novas minutas.')).toBeVisible();
 await expect(page.getByLabel('Usuário judicial',{exact:true})).toHaveCount(0);
 await page.goto(origin+'/#/configuracoes');await page.getByRole('button',{name:'Tribunais',exact:true}).click();
 await page.getByText('Cofre local anterior e certificado digital',{exact:true}).click();
 await page.getByLabel('Usuário judicial',{exact:true}).fill('usuario-judicial-qa');
 await page.getByLabel('Senha judicial',{exact:true}).fill('senha-judicial-ficticia');
 await page.getByLabel('Frase secreta do cofre',{exact:true}).fill('frase secreta longa QA');
 await page.getByLabel('Confirmar frase secreta',{exact:true}).fill('frase secreta longa QA');
 await page.getByRole('button',{name:'Salvar credencial criptografada'}).click();
 await expect(page.getByText('Credencial criptografada neste dispositivo. Não foi consultado o tribunal.')).toBeVisible();
 const stored=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('sispro-judicial-v1:')));
 expect(stored).toHaveLength(1);expect(stored[0][1]).not.toContain('senha-judicial-ficticia');expect(stored[0][1]).not.toContain('usuario-judicial-qa');expect(stored[0][1]).not.toContain('frase secreta longa QA');
 expect(JSON.stringify(db.getProfessionalRequests())).not.toContain('senha-judicial-ficticia');
 expect(JSON.stringify(db.getProfessionalRequests())).not.toContain('usuario-judicial-qa');
 await expect(page.getByLabel('Senha judicial',{exact:true})).toHaveValue('');
 await page.getByLabel('Tribunal',{exact:true}).selectOption('STJ');
 await expect(page.getByText('Nenhuma credencial cadastrada neste dispositivo.')).toBeVisible();
 await page.getByLabel('Tribunal',{exact:true}).selectOption('TJES');
 await expect(page.getByText('Credencial criptografada cadastrada neste dispositivo.')).toBeVisible();
 await page.getByLabel('Tipo de certificado previsto').selectOption('A3');
 await page.reload();await page.getByRole('button',{name:'Tribunais',exact:true}).click();await page.getByText('Cofre local anterior e certificado digital',{exact:true}).click();
 await expect(page.getByLabel('Tipo de certificado previsto')).toHaveValue('A3');
 await expect(page.getByText('Operações reais bloqueadas até homologação.',{exact:false})).toBeVisible();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Excluir credencial local'}).click();
 await expect(page.getByText('Nenhuma credencial cadastrada neste dispositivo.')).toBeVisible();
 await page.goto(origin+'/#/perfil');await expect(page.getByLabel('Nome para assinatura')).toHaveValue('Pessoa Fictícia');
 await openCard(page,'Contestação QA','Fazer',true);
 await expect(page.getByRole('textbox',{name:'Texto da minuta'})).toContainText('OAB/ES 12345');
 await expect(page.getByRole('textbox',{name:'Texto da minuta'})).toContainText('Pessoa Fictícia');
 await page.getByRole('button',{name:'Minutas',exact:true}).click();
 await page.locator('article.minutas-card').filter({hasText:'Manifestação legada QA'}).getByRole('button',{name:'Continuar',exact:true}).click();
 await expect(page.getByRole('textbox',{name:'Texto da minuta'})).toHaveText('Texto antigo');
});

test('conectar, trocar e revogar a credencial do PJe em Tribunais sem persistência local',async({page})=>{
 test.skip(process.env.MNI_VAULT_BROWSER!=='yes','Esta verificação exige o build isolado com a candidata MNI.')
 await fixture(page)
 const rows=new Map()
 const calls=[]
 let denied=true,rev=0
 await page.route(origin+'/api/mni-conexao',async route=>{
  const input=route.request().postDataJSON()
  calls.push(input.action+':'+input.degree)
  expect(input).toMatchObject({mode:'standard',court:'TJES'})
  expect(input).not.toHaveProperty('endpoint')
  const empty={connected:false,revision:null,verifiedAt:null}
  const current=rows.get(input.degree)||empty
  if(input.action==='status')return route.fulfill({json:current})
  expect(input.revision).toEqual(current.revision)
  if(input.action==='revoke'){rows.delete(input.degree);return route.fulfill({json:empty})}
  expect(input).toMatchObject({action:'connect',login:'ficticio-mni',password:'senha-ficticia-mni'})
  if(denied)return route.fulfill({status:422,json:{error:'O PJe recusou a conexão com esta credencial.'}})
  const next={connected:true,revision:'fixture-rev-'+(++rev),verifiedAt:'2026-12-13T02:00:00Z'}
  rows.set(input.degree,next);return route.fulfill({json:next})
 })
 await login(page);await page.goto(origin+'/#/perfil');await expect(page.getByText('Conectar ao PJe',{exact:true})).toHaveCount(0);
 await page.goto(origin+'/#/configuracoes');await page.getByRole('button',{name:'Tribunais',exact:true}).click();
 const first=page.getByRole('article',{name:'Comunicações · TJES · 1º grau'}),second=page.getByRole('article',{name:'Comunicações · TJES · 2º grau'});
 await expect(first.getByText('Não conectado',{exact:true})).toBeVisible();await expect(second.getByText('Não conectado',{exact:true})).toBeVisible();
 await first.getByRole('button',{name:'Configurar'}).click();
 let section=first
 const fill=async()=>{await section.getByLabel('Documento ou ID do consultante').fill('ficticio-mni');await section.getByLabel('Senha do tribunal').fill('senha-ficticia-mni')}
 await expect(section.getByText('Não conectado',{exact:true})).toBeVisible()
 await fill();await section.getByRole('button',{name:'Conectar ao PJe',exact:true}).click()
 await expect(section.getByRole('alert')).toContainText('recusou')
 await expect(section.getByText('Não conectado',{exact:true})).toBeVisible()
 await expect(section.getByLabel('Senha do tribunal')).toHaveValue('')
 denied=false
 await fill();await section.getByRole('button',{name:'Conectar ao PJe',exact:true}).click()
 await expect(section.getByText('Conectado',{exact:true})).toBeVisible()
 await fill();await section.getByRole('button',{name:'Atualizar conexão',exact:true}).click()
 await expect.poll(()=>rows.get('1')?.revision).toBe('fixture-rev-2')
 await expect(section.getByRole('button',{name:'Revogar conexão'})).toBeEnabled()
 await first.getByRole('button',{name:'Fechar'}).click();await second.getByRole('button',{name:'Configurar'}).click();section=second
 await expect(section.getByText('Não conectado',{exact:true})).toBeVisible()
 await fill();await section.getByRole('button',{name:'Conectar ao PJe',exact:true}).click()
 await expect(section.getByText('Conectado',{exact:true})).toBeVisible()
 page.once('dialog',d=>d.accept())
 await section.getByRole('button',{name:'Revogar conexão'}).click()
 await expect(section.getByText('Conexão revogada no CIP.')).toBeVisible()
 section=first
 await expect(section.getByText('Conectado',{exact:true})).toBeVisible()
 const browserStores=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))
 expect(browserStores).not.toContain('ficticio-mni');expect(browserStores).not.toContain('senha-ficticia-mni')
 expect(calls.filter(x=>x.startsWith('revoke'))).toEqual(['revoke:2'])
})

test('Tribunais separa o cofre local de peticionamento por grau e não aciona o MNI',async({page})=>{
 await fixture(page);let writes=0
 await page.route(origin+'/api/mni-conexao',route=>{const input=route.request().postDataJSON();if(input.action!=='status')writes++;return route.fulfill({json:{connected:false,revision:null,verifiedAt:null}})})
 await login(page);await page.goto(origin+'/#/configuracoes');await page.getByRole('button',{name:'Tribunais',exact:true}).click()
 const one=page.getByRole('article',{name:'Peticionamento · TJES · 1º grau'}),two=page.getByRole('article',{name:'Peticionamento · TJES · 2º grau'})
 await expect(one.getByText('Não configurado',{exact:true})).toBeVisible();await expect(two.getByText('Não configurado',{exact:true})).toBeVisible()
 await two.getByRole('button',{name:'Configurar'}).click()
 await two.getByLabel('Usuário judicial').fill('ficticio-peticao-2');await two.getByLabel('Senha judicial').fill('senha-ficticia-grau2')
 await two.getByLabel('Frase secreta do cofre',{exact:true}).fill('frase independente QA');await two.getByLabel('Confirmar frase secreta').fill('frase independente QA')
 await two.getByRole('button',{name:'Salvar credencial criptografada'}).click()
 await expect(two.getByText('Salvo no dispositivo',{exact:true})).toBeVisible();await expect(one.getByText('Não configurado',{exact:true})).toBeVisible()
 expect(writes).toBe(0)
 const storage=await page.evaluate(()=>JSON.stringify(localStorage));expect(storage).not.toContain('senha-ficticia-grau2');expect(storage).not.toContain('ficticio-peticao-2')
 await two.getByRole('button',{name:'Fechar'}).click()
 for(const [width,height] of [[1920,1080],[1366,768],[1024,768],[390,844]]){
  await page.setViewportSize({width,height});await expect(two.getByRole('button',{name:'Configurar'})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()
 }
 await page.reload();await page.getByRole('button',{name:'Tribunais',exact:true}).click()
 await expect(two.getByText('Salvo no dispositivo',{exact:true})).toBeVisible();await expect(one.getByText('Não configurado',{exact:true})).toBeVisible()
 await two.getByRole('button',{name:'Configurar'}).click();page.once('dialog',d=>d.accept());await two.getByRole('button',{name:'Excluir credencial local'}).click()
 await expect(two.getByText('Não configurado',{exact:true})).toBeVisible()
})
