const {test,expect}=require('@playwright/test')
const {createServer}=require('node:http')
const {readFile}=require('node:fs/promises')
const path=require('node:path')
const origin='http://127.0.0.1:4186'
const root=path.resolve('dist-communications')
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json','.wasm':'application/wasm'}
let server
test.beforeAll(async()=>{
 await readFile(path.join(root,'index.html'))
 server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin)
   if(req.method!=='GET'||url.origin!==origin)throw Error('not found')
   const target=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname))
   if(!target.startsWith(root+path.sep))throw Error('not found')
   const body=await readFile(target)
   res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store'})
   res.end(body)
  }catch{res.writeHead(404);res.end()}
 })
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4186,'127.0.0.1',resolve)})
})
test.afterAll(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve))})
test('triagem, caixa pessoal PGM, devolução e prazo único em Minutas sem alterar a data',async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin||r.request().url().startsWith('blob:')?r.continue():r.abort())
 await page.goto(origin+'/#/minutas')
 const pageTitle=page.getByRole('heading',{name:'Comunicações',exact:true}),menu=page.getByRole('navigation',{name:'Menu principal'})
 await expect(pageTitle).toBeVisible();await expect(page).toHaveURL(/#\/comunicacoes$/)
 await expect(menu.getByRole('button',{name:'Processos'})).toHaveCount(0)
 const profile=page.getByLabel('Perfil fictício'),card=text=>page.locator('.comm-card').filter({hasText:text})
 const subject='Manifestação sobre documento novo',existing='Ciência de decisão interlocutória',other='Manifestação em prazo informado'
 const due=(await card(subject).locator('p').last().innerText()).replace('Vencimento: ','')
 const pick=async (title,person)=>{await card(title).getByRole('button',{name:'Encaminhar'}).click();await page.getByLabel('Procurador',{exact:true}).selectOption(person);await page.getByRole('button',{name:'Confirmar encaminhamento'}).click();await expect(card(title)).toHaveCount(0)}
 await pick(existing,'qa-bruno');await pick(subject,'qa-ana')
 await profile.selectOption('bruno');await expect(card(subject)).toHaveCount(0);await expect(card(other)).toBeVisible()
 const labels=await menu.locator('button.site-nav__link').evaluateAll(buttons=>buttons.map(b=>b.getAttribute('aria-label')))
 expect(labels.slice(labels.indexOf('Processos'),labels.indexOf('Processos')+3)).toEqual(['Processos','Comunicações','Minutas'])
 await profile.selectOption('pgm');await expect(card(subject)).toBeVisible();await expect(card(other)).toHaveCount(0)
 await card(subject).getByRole('button',{name:'Redistribuir'}).click();await expect(page.getByLabel('Procurador',{exact:true})).toHaveCount(0)
 await page.getByLabel('Motivo ou sugestão').fill('Sugestão: revisar a matéria antes de redistribuir.')
 await page.getByRole('button',{name:'Confirmar devolução'}).click();await expect(card(subject)).toHaveCount(0)
 await profile.selectOption('distribuidor');await page.getByRole('button',{name:/Devolvidas/}).click()
 await card(subject).getByText('Histórico',{exact:true}).click();await expect(card(subject)).toContainText('Sugestão: revisar')
 await pick(subject,'qa-bruno');await profile.selectOption('bruno')
 const receive=async title=>{await card(title).getByRole('button',{name:'Receber',exact:true}).click();await page.getByRole('button',{name:'Confirmar recebimento'}).click();await expect(card(title)).toHaveCount(0)}
 await receive(existing);await expect(page.getByRole('link',{name:'Abrir em Minutas'})).toHaveAttribute('href',/#\/minutas\?prazo=qa-prazo-existente$/)
 await receive(subject);await page.getByRole('link',{name:'Abrir em Minutas'}).click()
 const deadline=page.locator('article.minutas-card').filter({hasText:subject});await expect(deadline).toHaveCount(1);await expect(deadline).toContainText(due)
 await expect(page.locator('article.minutas-card').filter({hasText:existing})).toHaveCount(1)
})
