const {test,expect}=require('@playwright/test')
const {createServer}=require('node:http')
const {readFile}=require('node:fs/promises')
const path=require('node:path')
const origin='http://127.0.0.1:4187'
const root=path.resolve('dist-comms-web')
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
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4187,'127.0.0.1',resolve)})
})
test.afterAll(async()=>{if(server?.listening)await new Promise(resolve=>server.close(resolve))})
for(const distributorOnly of [true,false])test('Web opt-in: '+(distributorOnly?'Distribuidor tem somente Comunicações':'PGM preserva a navegação')+' e encaminha por RPC',async({page})=>{
 const upstream='https://ntvxipvivhhjaebnnvcq.supabase.co',uid='00000000-0000-4000-8000-000000000001'
 const rb={id:'30000000-0000-4000-8000-000000000001',institution:'10000000-0000-4000-8000-000000000001',process:'PROC1',due:'2026-12-15',subject:'Comunicação RPC fictícia',type:'Intimação',status:'new',revision:0,history:[]}
 const assignee='00000000-0000-4000-8000-000000000002'
 let assigned=false,manual=null
 const manualEntry={institution:rb.institution,origin:'oficio',reference:'72/2026',process:'000001/2026',type:'Ofício',subject:'Comunicação cadastrada no teste',due:'2026-12-23'}
 const manualId='30000000-0000-4000-8000-000000000002'
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin===origin)return route.continue()
  if(url.origin!==upstream)return route.abort()
  const out=value=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},json:value})
  if(req.method()==='OPTIONS')return out({})
  if(url.pathname==='/auth/v1/token')return out({access_token:'fictitious-token',expires_in:300,user:{id:uid,email:'qa@example.invalid'}})
  if(url.pathname==='/rest/v1/sispro_profiles')return out([{user_id:uid,display_name:'QA distribuidor',role:'user',active:true}])
  if(url.pathname==='/rest/v1/rpc/sispro_read_workspace')return out({revision:0,data:{},levels:{processos:3,prazos:3}})
  if(url.pathname!=='/rest/v1/rpc/sispro_communication')throw Error('Unexpected upstream RPC: '+url.pathname)
  expect(req.headers().authorization).toBe('Bearer fictitious-token')
  const body=req.postDataJSON()
  if(body.operation==='access'){expect(body.entry).toEqual({});return out({roles:['distributor'],distributorOnly})}
  if(body.operation==='list')return out({roles:['distributor'],rows:[...(assigned?[]:[rb]),...(manual?[manual]:[])],manualInstitutions:[{id:rb.institution,name:'Instituição fictícia'}],recipients:[{id:assignee,name:'Procurador fictício',institution:rb.institution}]})
  if(body.operation==='register'){
   expect(body.entry).toEqual(manualEntry)
   const created=!manual
   manual={...rb,...manualEntry,id:manualId}
   return out({id:manualId,created})
  }
  expect(body).toEqual({operation:'assign',entry:{id:rb.id,revision:0,assignee}})
  assigned=true
  return out({})
 })
 await page.goto(origin+'/#/login')
 await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid')
 await page.getByLabel('Senha',{exact:true}).fill('fictitious-password')
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
 const menu=page.getByRole('navigation',{name:'Menu principal'})
 if(!distributorOnly)await menu.getByRole('button',{name:'Comunicações',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Comunicações',exact:true})).toBeVisible()
 if(distributorOnly)await expect(menu.getByRole('button',{name:'Processos',exact:true})).toHaveCount(0)
 else await expect(menu.getByRole('button',{name:'Processos',exact:true})).toBeVisible()
 await expect(page.getByLabel('Perfil fictício')).toHaveCount(0)
 await page.getByRole('button',{name:'Encaminhar',exact:true}).click()
 await page.getByLabel('Procurador',{exact:true}).selectOption(assignee)
 await page.getByRole('button',{name:'Confirmar encaminhamento'}).click()
 await expect(page.getByText('Nenhuma comunicação nesta caixa.')).toBeVisible()
 expect(assigned).toBe(true)
 const register=async(expected)=>{
  await page.getByRole('button',{name:'Cadastrar comunicação'}).click()
  await page.getByLabel('Origem',{exact:true}).selectOption('oficio')
  await page.getByLabel('Referência do documento').fill(manualEntry.reference)
  await page.getByLabel('Número do processo').fill(manualEntry.process)
  await page.getByLabel('Tipo de comunicação').fill(manualEntry.type)
  await page.getByLabel('Assunto',{exact:true}).fill(manualEntry.subject)
  await page.getByLabel('Vencimento informado').fill(manualEntry.due)
  await page.getByRole('button',{name:'Confirmar cadastro'}).click()
  await expect(page.getByRole('status')).toContainText(expected)
 }
 await register('Comunicação cadastrada em Novas.')
 await register('Esta comunicação já estava cadastrada.')
 await expect(page.getByRole('heading',{name:manualEntry.subject})).toHaveCount(1)
 await expect(page.getByText('Ofício · 72/2026')).toBeVisible()
})
