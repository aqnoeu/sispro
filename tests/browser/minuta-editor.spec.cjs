
const {test,expect}=require('@playwright/test');
const origin=process.env.EDITOR_TEST_ORIGIN||'http://127.0.0.1:4173';
const uid='00000000-0000-4000-8000-000000000001';
const numero='0000001-00.2026.8.08.0011';
async function fixture(page,level=2,jurisprudencia=0){
 let library=[],fail=false,revision=1,data={processos:{p:{numero,parte:'Parte fictícia',ownerUid:uid}},prazos:{a:{processo:numero,item:'Contestação QA',vencimento:'2026-12-10',status:'Planejado',ownerUid:uid},b:{processo:numero,item:'Manifestação legada QA',vencimento:'2026-12-11',status:'Planejado',ownerUid:uid,minuta:{texto:'Texto antigo',status:'rascunho'}}}};
 const levels={processos:level,prazos:level,jurisprudencia};
 await page.route('https://ntvxipvivhhjaebnnvcq.supabase.co/**',async route=>{
  const p=new URL(route.request().url()).pathname,method=route.request().method();
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,prefer','content-type':'application/json'};
  const respond=(body,status=200)=>route.fulfill({status,headers,body:JSON.stringify(body)});
  if(method==='OPTIONS')return route.fulfill({status:204,headers});
  if(p==='/auth/v1/token')return respond({access_token:'fixture-not-real',expires_in:300,user:{id:uid,email:'qa@example.invalid'}});
  if(p==='/auth/v1/user')return respond({id:uid,email:'qa@example.invalid'});
  if(p.endsWith('/sispro_profiles'))return respond([{user_id:uid,display_name:'QA fictício',role:'user',active:true}]);
  if(p.endsWith('/sispro_read_workspace'))return respond({data,revision,levels});
  if(p.endsWith('/sispro_minuta_library')){const {action_arg,entry_arg}=route.request().postDataJSON();if(action_arg==='list')return respond({entries:library,context:{key:'fixture:'+uid,name:'QA fictício',role:'Procurador',institution:'Procuradoria fictícia',uid,canWrite:level>=2,canShare:level>=3,canCabinet:level>=3}});if(level<2)return respond({},403);if(action_arg==='save'){if(entry_arg.scope!=='personal'&&level<3)return respond({},403);const item={...entry_arg,id:entry_arg.id||'model-'+(library.length+1),owner_uid:uid,revision:String(Date.now())};library=[...library.filter(x=>x.id!==item.id),item];return respond(item)}if(action_arg==='delete'){library=library.filter(x=>x.id!==entry_arg.id);return respond({deleted:true})}}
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
 if(geometry.vertical){expect(geometry.last.top-geometry.first.top).toBeGreaterThan(geometry.frames[0].height/2);expect(geometry.frames[1].left).toBeCloseTo(geometry.frames[0].left,0);expect(geometry.frames[1].top-geometry.frames[0].bottom).toBeCloseTo(24,0);expect(geometry.scroll).toBeLessThanOrEqual(geometry.width+2);const scroll=page.locator('.minuta-editor-scroll');await scroll.evaluate(el=>{el.scrollTop=0});await expect(page.getByTestId('page-count')).toHaveText(new RegExp('^Página 1 de '+initial+'}else{expect(geometry.last.left-geometry.first.left).toBeGreaterThan(geometry.width/2);expect(geometry.scroll).toBeGreaterThan(geometry.width);expect(geometry.height).toBeCloseTo(1123,0);}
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
 await page.getByRole('button',{name:'Peticionamento',exact:true}).click()
 await page.getByRole('button',{name:/Padrão geral de petições/}).click();await page.getByRole('button',{name:'Novo padrão'}).click();await page.getByLabel('Nome do modelo').fill('Padrão QA')
 await expect(page.getByText('Prévia do padrão',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Carregar padrão PGM AMUR'}).click()
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Padrão QA',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Peticionamento',exact:true}).last().click();await page.getByRole('button',{name:/Modelos de petições/}).click();await page.getByRole('button',{name:'Novo modelo'}).click();await page.getByRole('button',{name:/Criar documento/}).click();await page.getByLabel('Nome do modelo').fill('Modelo independente')
 await page.getByRole('textbox',{name:'Documento do modelo'}).fill('Texto {{processo}}')
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Modelo independente',{exact:true})).toBeVisible()
 await openCard(page,'Contestação QA','Fazer');const ed=page.getByRole('textbox',{name:'Texto da minuta'});await ed.fill('Conteúdo jurídico fictício')
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Aplicar padrão geral'}).click();await page.getByRole('button',{name:'Confirmar formatação'}).click()
 await expect(ed).toHaveText('Conteúdo jurídico fictício');await expect(ed.locator('p')).toHaveCSS('text-align','justify')
 await page.getByRole('button',{name:'Página',exact:true}).click();await expect(page.getByLabel('Papel da página')).toHaveValue('letter')
});

test('Pesquisa STJ abre ao lado do editor, não cresce a faixa e permanece entre abas',async({page})=>{
 await page.setViewportSize({width:1600,height:900});await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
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
 await page.getByRole('button',{name:'Texto',exact:true}).click();
 await expect(sidebar.getByRole('searchbox')).toHaveValue('saude');
 await expect(editor).toHaveText('Texto antigo');
 await page.setViewportSize({width:390,height:844});await expect(sidebar).toBeInViewport();
 await sidebar.getByRole('button',{name:'Fechar pesquisa de jurisprudência'}).click();
 await expect(sidebar).toHaveCount(0);await expect(editor).toBeVisible();
});
test('Sem acesso à jurisprudência, editor não oferece pesquisa',async({page})=>{
 await fixture(page,2,0);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
 await expect(page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})).toHaveCount(0);
});
));await page.getByRole('button',{name:'Próxima página'}).click();await expect.poll(()=>scroll.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);await expect(page.getByTestId('page-count')).toHaveText(new RegExp('^Página 2 de '+initial+'}else{expect(geometry.last.left-geometry.first.left).toBeGreaterThan(geometry.width/2);expect(geometry.scroll).toBeGreaterThan(geometry.width);expect(geometry.height).toBeCloseTo(1123,0);}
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
 await page.getByRole('button',{name:'Peticionamento',exact:true}).click()
 await page.getByRole('button',{name:/Padrão geral de petições/}).click();await page.getByRole('button',{name:'Novo padrão'}).click();await page.getByLabel('Nome do modelo').fill('Padrão QA')
 await expect(page.getByText('Prévia do padrão',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Carregar padrão PGM AMUR'}).click()
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Padrão QA',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Peticionamento',exact:true}).last().click();await page.getByRole('button',{name:/Modelos de petições/}).click();await page.getByRole('button',{name:'Novo modelo'}).click();await page.getByRole('button',{name:/Criar documento/}).click();await page.getByLabel('Nome do modelo').fill('Modelo independente')
 await page.getByRole('textbox',{name:'Documento do modelo'}).fill('Texto {{processo}}')
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Modelo independente',{exact:true})).toBeVisible()
 await openCard(page,'Contestação QA','Fazer');const ed=page.getByRole('textbox',{name:'Texto da minuta'});await ed.fill('Conteúdo jurídico fictício')
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Aplicar padrão geral'}).click();await page.getByRole('button',{name:'Confirmar formatação'}).click()
 await expect(ed).toHaveText('Conteúdo jurídico fictício');await expect(ed.locator('p')).toHaveCSS('text-align','justify')
 await page.getByRole('button',{name:'Página',exact:true}).click();await expect(page.getByLabel('Papel da página')).toHaveValue('letter')
});

test('Pesquisa STJ abre ao lado do editor, não cresce a faixa e permanece entre abas',async({page})=>{
 await page.setViewportSize({width:1600,height:900});await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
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
 await page.getByRole('button',{name:'Texto',exact:true}).click();
 await expect(sidebar.getByRole('searchbox')).toHaveValue('saude');
 await expect(editor).toHaveText('Texto antigo');
 await page.setViewportSize({width:390,height:844});await expect(sidebar).toBeInViewport();
 await sidebar.getByRole('button',{name:'Fechar pesquisa de jurisprudência'}).click();
 await expect(sidebar).toHaveCount(0);await expect(editor).toBeVisible();
});
test('Sem acesso à jurisprudência, editor não oferece pesquisa',async({page})=>{
 await fixture(page,2,0);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
 await expect(page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})).toHaveCount(0);
});
));await page.getByRole('button',{name:'Página anterior'}).click();await expect(page.getByTestId('page-count')).toHaveText(new RegExp('^Página 1 de '+initial+'}else{expect(geometry.last.left-geometry.first.left).toBeGreaterThan(geometry.width/2);expect(geometry.scroll).toBeGreaterThan(geometry.width);expect(geometry.height).toBeCloseTo(1123,0);}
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
 await page.getByRole('button',{name:'Peticionamento',exact:true}).click()
 await page.getByRole('button',{name:/Padrão geral de petições/}).click();await page.getByRole('button',{name:'Novo padrão'}).click();await page.getByLabel('Nome do modelo').fill('Padrão QA')
 await expect(page.getByText('Prévia do padrão',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Carregar padrão PGM AMUR'}).click()
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Padrão QA',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Peticionamento',exact:true}).last().click();await page.getByRole('button',{name:/Modelos de petições/}).click();await page.getByRole('button',{name:'Novo modelo'}).click();await page.getByRole('button',{name:/Criar documento/}).click();await page.getByLabel('Nome do modelo').fill('Modelo independente')
 await page.getByRole('textbox',{name:'Documento do modelo'}).fill('Texto {{processo}}')
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Modelo independente',{exact:true})).toBeVisible()
 await openCard(page,'Contestação QA','Fazer');const ed=page.getByRole('textbox',{name:'Texto da minuta'});await ed.fill('Conteúdo jurídico fictício')
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Aplicar padrão geral'}).click();await page.getByRole('button',{name:'Confirmar formatação'}).click()
 await expect(ed).toHaveText('Conteúdo jurídico fictício');await expect(ed.locator('p')).toHaveCSS('text-align','justify')
 await page.getByRole('button',{name:'Página',exact:true}).click();await expect(page.getByLabel('Papel da página')).toHaveValue('letter')
});

test('Pesquisa STJ abre ao lado do editor, não cresce a faixa e permanece entre abas',async({page})=>{
 await page.setViewportSize({width:1600,height:900});await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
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
 await page.getByRole('button',{name:'Texto',exact:true}).click();
 await expect(sidebar.getByRole('searchbox')).toHaveValue('saude');
 await expect(editor).toHaveText('Texto antigo');
 await page.setViewportSize({width:390,height:844});await expect(sidebar).toBeInViewport();
 await sidebar.getByRole('button',{name:'Fechar pesquisa de jurisprudência'}).click();
 await expect(sidebar).toHaveCount(0);await expect(editor).toBeVisible();
});
test('Sem acesso à jurisprudência, editor não oferece pesquisa',async({page})=>{
 await fixture(page,2,0);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
 await expect(page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})).toHaveCount(0);
});
))}else{expect(geometry.last.left-geometry.first.left).toBeGreaterThan(geometry.width/2);expect(geometry.scroll).toBeGreaterThan(geometry.width);expect(geometry.height).toBeCloseTo(1123,0);}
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
 await page.getByRole('button',{name:'Peticionamento',exact:true}).click()
 await page.getByRole('button',{name:/Padrão geral de petições/}).click();await page.getByRole('button',{name:'Novo padrão'}).click();await page.getByLabel('Nome do modelo').fill('Padrão QA')
 await expect(page.getByText('Prévia do padrão',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Carregar padrão PGM AMUR'}).click()
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Padrão QA',{exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Peticionamento',exact:true}).last().click();await page.getByRole('button',{name:/Modelos de petições/}).click();await page.getByRole('button',{name:'Novo modelo'}).click();await page.getByRole('button',{name:/Criar documento/}).click();await page.getByLabel('Nome do modelo').fill('Modelo independente')
 await page.getByRole('textbox',{name:'Documento do modelo'}).fill('Texto {{processo}}')
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();await expect(page.getByText('Modelo independente',{exact:true})).toBeVisible()
 await openCard(page,'Contestação QA','Fazer');const ed=page.getByRole('textbox',{name:'Texto da minuta'});await ed.fill('Conteúdo jurídico fictício')
 await page.getByRole('button',{name:'Modelos',exact:true}).click();await page.getByRole('button',{name:'Aplicar padrão geral'}).click();await page.getByRole('button',{name:'Confirmar formatação'}).click()
 await expect(ed).toHaveText('Conteúdo jurídico fictício');await expect(ed.locator('p')).toHaveCSS('text-align','justify')
 await page.getByRole('button',{name:'Página',exact:true}).click();await expect(page.getByLabel('Papel da página')).toHaveValue('letter')
});

test('Pesquisa STJ abre ao lado do editor, não cresce a faixa e permanece entre abas',async({page})=>{
 await page.setViewportSize({width:1600,height:900});await fixture(page,2,1);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 const editor=page.getByRole('textbox',{name:'Texto da minuta'});
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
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
 await page.getByRole('button',{name:'Texto',exact:true}).click();
 await expect(sidebar.getByRole('searchbox')).toHaveValue('saude');
 await expect(editor).toHaveText('Texto antigo');
 await page.setViewportSize({width:390,height:844});await expect(sidebar).toBeInViewport();
 await sidebar.getByRole('button',{name:'Fechar pesquisa de jurisprudência'}).click();
 await expect(sidebar).toHaveCount(0);await expect(editor).toBeVisible();
});
test('Sem acesso à jurisprudência, editor não oferece pesquisa',async({page})=>{
 await fixture(page,2,0);await login(page);await openCard(page,'Manifestação legada QA','Continuar');
 await page.getByRole('button',{name:'Modelos',exact:true}).click();
 await expect(page.getByRole('button',{name:'Pesquisar jurisprudência',exact:true})).toHaveCount(0);
});
