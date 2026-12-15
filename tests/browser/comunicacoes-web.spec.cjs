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
test('Distribuidor preserva a navegação e encaminha somente por RPC',async({page})=>{
 const upstream='https://ntvxipvivhhjaebnnvcq.supabase.co',uid='00000000-0000-4000-8000-000000000001'
 const rb={id:'30000000-0000-4000-8000-000000000001',institution:'10000000-0000-4000-8000-000000000001',process:'0000001-00.2026.8.08.0001',processClass:'Procedimento comum',due:'2026-12-15',subject:'Comunicação RPC fictícia',type:'Intimação',status:'new',revision:0,history:[]}
 const assignee='00000000-0000-4000-8000-000000000002'
 let assigned=false,manual=null,mni=null
 const mniDigits='00000018020000000000',mniFormatted='0000001-80.2000.0.00.0000',mniId='30000000-0000-4000-8000-000000000099'
 const mniPdf=Buffer.from('%PDF-1.4\nExemplo sem dados judiciais\n%%EOF\n')
 const manualEntry={institution:rb.institution,origin:'oficio',reference:'72/2026',process:'000001/2026',type:'Ofício',processClass:'Execução fiscal',subject:'Comunicação cadastrada no teste',due:'2026-12-23'}
 const manualId='30000000-0000-4000-8000-000000000002'
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin===origin&&url.pathname==='/api/mni-avisos'){
   if(req.postDataJSON().action==='pdf'){
    expect(req.postDataJSON()).toEqual({action:'pdf',mode:'standard',number:mniDigits,fileId:'drive:pdf_novo',offset:0})
    return route.fulfill({status:200,json:{data:mniPdf.toString('base64'),total:mniPdf.length,next:mniPdf.length}})
   }
   expect(req.postDataJSON()).toEqual({institution:rb.institution,mode:'standard'})
   const existed=!!mni
   mni??={...rb,id:'30000000-0000-4000-8000-000000000003',subject:'Aviso pendente MNI',process:mniDigits,origin:'mni-aviso',reference:'TJES:1:200001010000001',due:null}
   return route.fulfill({status:200,json:{added:existed?0:1,existing:existed?1:0,skipped:0}})
  }
  if(url.origin===origin)return route.continue()
  if(url.origin!==upstream)return route.abort()
  const out=value=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},json:value})
  if(req.method()==='OPTIONS')return out({})
  if(url.pathname==='/auth/v1/token')return out({access_token:'fictitious-token',expires_in:300,user:{id:uid,email:'qa@example.invalid'}})
  if(url.pathname==='/rest/v1/sispro_profiles')return out([{user_id:uid,display_name:'QA distribuidor',role:'user',active:true}])
  if(url.pathname==='/rest/v1/rpc/sispro_read_workspace')return out({revision:0,data:{},levels:{processos:3,prazos:3,autos:3}})
  if(url.pathname==='/rest/v1/rpc/sispro_office_identity_v1')return out(null)
  if(url.pathname==='/rest/v1/rpc/sispro_mni_catalog_v1')return out(mni?[{id:mniId,number:mniDigits,classCode:'1'}]:[])
  if(url.pathname==='/rest/v1/rpc/sispro_mni_case_read_v1'){
   expect(req.postDataJSON()).toEqual({mode_arg:'standard',number_arg:mniDigits})
   return out({id:mniId,number:mniDigits,sources:[{degree:'1',state:'partial',documents:{a:{id:'drive:pdf_novo',sha:'test',name:'Peça importada.pdf',size:mniPdf.length,at:'20261212140500'}},
     movements:{b:{id:'b',at:'20261212155500',code:'60',table:'CNJ'}}}]})
  }
  if(url.pathname==='/rest/v1/rpc/sispro_mni_notice_assign_v1'){
   expect(req.postDataJSON()).toEqual({mode_arg:'standard',entry_arg:{id:mni.id,revision:0,assignee,due:''}})
   mni={...mni,status:'assigned',due:'2026-12-29'}
   return out({})
  }
  if(url.pathname!=='/rest/v1/rpc/sispro_communication_v3')throw Error('Unexpected upstream RPC: '+url.pathname)
  expect(req.headers().authorization).toBe('Bearer fictitious-token')
  const body=req.postDataJSON()
  if(body.operation==='access'){expect(body.entry).toEqual({});return out({available:true,roles:['member','distributor'],distributorOnly:false})}
  if(body.operation==='list')return out({roles:['distributor'],rows:[...(assigned?[]:[rb]),...(manual?[manual]:[]),...(mni?.status==='new'?[mni]:[])],manualInstitutions:[{id:rb.institution,name:'Instituição fictícia'}],recipients:[{id:assignee,name:'Procurador fictício',institution:rb.institution}]})
  if(body.operation==='register'){
   expect(body.entry).toEqual(manualEntry)
   const created=!manual
   manual={...rb,...manualEntry,id:manualId}
   return out({id:manualId,created})
  }
  if(body.operation==='triage'){
   expect([rb.id,mni?.id]).toContain(body.entry.id);expect(body.entry.revision).toBe(0)
   return out({institutionId:rb.institution,procuradores:[{id:assignee,nome:'Ana Fictícia',oab:'1001',uf:'ES',ativo:true,institutionId:rb.institution}]})
  }
  expect(body).toEqual({mode_arg:'standard',operation:'assign',entry:{id:rb.id,revision:0,assignee}})
  assigned=true
  return out({})
 })
 await page.goto(origin+'/#/login')
 await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid')
 await page.getByLabel('Senha',{exact:true}).fill('fictitious-password')
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
 const menu=page.getByRole('navigation',{name:'Menu principal'})
 await menu.getByRole('button',{name:'Comunicações',exact:true}).click()
 await expect(page.getByRole('heading',{name:'Comunicações',exact:true})).toBeVisible()
 await expect(menu.getByRole('button',{name:'Processos',exact:true})).toBeVisible()
 await expect(page.getByLabel('Perfil fictício')).toHaveCount(0)
 await expect(menu.getByRole('button',{name:'Triagem',exact:true})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Fila de triagem (1)'})).toBeVisible()
 await page.getByLabel('Filtrar por classe processual').selectOption('Procedimento comum')
 await page.getByRole('button',{name:'Triar e encaminhar',exact:true}).click()
 const {PDFDocument,StandardFonts}=require('pdf-lib')
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica)
 for(const lines of [['Poder Judiciário','Número: '+rb.process,'Classe: Procedimento Comum'],['Contestação','ANA FICTÍCIA','Procuradora Municipal','OAB/ES nº 1.001','Num. 12345672 - Pág. 1']]){
  const p=pdf.addPage()
  lines.forEach((text,i)=>p.drawText(text,{font,x:45,y:750-i*22,size:12}))
 }
 await page.getByLabel('PDF dos autos').setInputFiles({name:'autos-ficticios.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())})
 await page.getByRole('checkbox',{name:/Confirmei que o PDF/}).check()
 await page.getByRole('button',{name:'Analisar PDF'}).click()
 await expect(page.getByText('Sugestão para conferência:',{exact:true})).toBeVisible()
 await expect(page.getByText('Classe na capa dos autos:',{exact:false})).toContainText('Procedimento Comum')
 await expect(page.getByText('OAB/ES 1001 · 1 peça(s)',{exact:false})).toBeVisible()
 await expect(page.getByLabel('Procurador',{exact:true})).toHaveValue('')
 expect(assigned).toBe(false)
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
  await page.getByLabel('Classe processual (opcional)',{exact:true}).fill(manualEntry.processClass)
  await page.getByLabel('Assunto',{exact:true}).fill(manualEntry.subject)
  await page.getByLabel('Vencimento informado').fill(manualEntry.due)
  await page.getByRole('button',{name:'Confirmar cadastro'}).click()
  await expect(page.getByRole('status')).toContainText(expected)
 }
 await register('Comunicação incluída na fila de triagem.')
 await register('Esta comunicação já estava cadastrada.')
 await expect(page.getByRole('heading',{name:manualEntry.subject})).toHaveCount(1)
 await expect(page.getByText('Ofício · 72/2026')).toBeVisible()
 await expect(page.getByLabel('Filtrar por classe processual').getByRole('option',{name:'Execução fiscal'})).toHaveCount(1)
 const sync=page.getByRole('button',{name:'Sincronizar avisos do MNI'})
 await sync.click()
 await expect(page.getByText(/1 aviso\(s\) novo\(s\)/)).toBeVisible()
 const card=page.locator('.comm-card').filter({hasText:'Aviso pendente MNI'})
 await expect(card).toContainText('Vencimento: Prazo a confirmar')
 await sync.click()
 await expect(page.getByText(/1 já cadastrado\(s\)/)).toBeVisible()
 await expect(card).toHaveCount(1)
 await card.getByRole('link',{name:'Ver autos'}).click()
 await expect(page.getByText(mniFormatted,{exact:false}).first()).toBeVisible()
 await expect(page.getByText('MOVIMENTO CNJ 60',{exact:true})).toBeVisible()
 await expect(page.getByText('Autos MNI pendentes', {exact:false})).toBeVisible()
 await expect(page.locator('iframe[title="Peça importada.pdf"]')).toBeVisible()
 await page.goto(origin+'/#/comunicacoes')
 await card.getByRole('button',{name:'Triar e encaminhar'}).click()
 await page.getByLabel('Procurador',{exact:true}).selectOption(assignee)
 await expect(page.getByLabel('Vencimento confirmado')).toHaveValue('')
 await page.getByRole('button',{name:'Confirmar encaminhamento'}).click()
 await expect(card).toHaveCount(0)

})

for(const pgm of [false,true])test(pgm?'Só trocar do CEO para Procurador não libera a fila':'Membro comum abre a caixa pessoal, não a fila de triagem',async({page})=>{
 const upstream='https://ntvxipvivhhjaebnnvcq.supabase.co',uid='00000000-0000-4000-8000-000000000001'
 const inst=pgm?'10000000-0000-4000-8000-000000000099':'10000000-0000-4000-8000-000000000001'
 const roles=pgm?['member','procurador']:['member']
 const operations=[]
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin===origin)return route.continue()
  if(url.origin!==upstream)return route.abort()
  const out=value=>route.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},json:value})
  if(req.method()==='OPTIONS')return out({})
  if(url.pathname==='/auth/v1/token'||url.pathname==='/auth/v1/user'){
   const user={id:uid,email:'qa@example.invalid'}
   return out(url.pathname.endsWith('/user')?user:{access_token:'fictitious-token',expires_in:300,user})
  }
  if(url.pathname==='/rest/v1/sispro_profiles')return out([{user_id:uid,display_name:'QA usuário',role:pgm?'admin':'user',platform_role:pgm?'ceo':null,active:true}])
  if(url.pathname==='/rest/v1/rpc/sispro_institutional_context'){
   expect(req.postDataJSON()).toEqual({target_mode:'pgm'})
   return out({institutionId:inst,institutionName:'Procuradoria de Teste',acronym:'PGM',roleName:'Procurador',
    cabinetId:'30000000-0000-4000-8000-000000000099',levels:{processos:3,prazos:3,agenda:3,autos:3,jurisprudencia:3}})
  }
  if(url.pathname==='/rest/v1/rpc/sispro_pgm_read_workspace')return out({data:{},revision:1,levels:{processos:3,prazos:3,autos:3}})
  if(url.pathname==='/rest/v1/sispro_test_pgm_workspaces')return out([{user_id:uid,active:true,data:{},revision:1}])
  if(url.pathname==='/rest/v1/rpc/sispro_read_workspace')return out({revision:0,data:{},levels:{processos:3,prazos:3,autos:3}})
  if(url.pathname==='/rest/v1/rpc/sispro_office_identity_v1')return out(null)
  if(url.pathname!=='/rest/v1/rpc/sispro_communication_v3')return out([])
  const body=req.postDataJSON();operations.push(body.operation)
  expect(body.mode_arg).toBe(pgm?'pgm':'standard')
  if(body.operation==='access')return out({available:true,roles})
  if(body.operation==='list')return out({available:true,roles,rows:[],recipients:[],manualInstitutions:[],archivedRows:pgm?[{id:'legacy-row',subject:'Histórico preservado',process:'7/2026',due:'2026-12-18',deadlineId:'legacy-deadline',history:[]}]:[],triageInstitutions:[]})
  throw Error('Unexpected operation: '+body.operation)
 })
 await page.goto(origin+'/#/login')
 await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid')
 await page.getByLabel('Senha',{exact:true}).fill('fictitious-password')
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
 const menu=page.getByRole('navigation',{name:'Menu principal'})
 if(pgm){
  await expect(menu.getByRole('button',{name:'Comunicações',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'Trocar para Procurador'}).click()
 }
 await menu.getByRole('button',{name:'Comunicações',exact:true}).click()
 await expect(page.getByRole('button',{name:'Minhas',exact:true})).toBeVisible()
 await expect(page.getByRole('button',{name:/^Fila de triagem/})).toHaveCount(0)
 await expect(page.getByRole('button',{name:/^Devolvidas/})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Cadastrar comunicação'})).toHaveCount(0)
 if(pgm){
  await page.getByText('Comunicações arquivadas (1)',{exact:true}).click()
  await expect(page.getByText('Histórico preservado',{exact:true})).toBeVisible()
  await expect(page.getByRole('link',{name:'Abrir em Minutas'})).toHaveAttribute('href',/#\/minutas\?prazo=legacy-deadline$/)
 }else await expect(page.getByText(/Comunicações arquivadas/)).toHaveCount(0)
 await expect(menu.getByRole('button',{name:'Triagem',exact:true})).toHaveCount(0)
 await page.evaluate(()=>{location.hash='/triagem'})
 await expect(page).toHaveURL(/#\/comunicacoes$/)
 await expect(page.getByRole('button',{name:/^Fila de triagem/})).toHaveCount(0)
 await expect(page.getByLabel('PDF dos autos')).toHaveCount(0)
 expect(operations).not.toContain('triage-roster')
 if(pgm){
  await page.getByRole('button',{name:'Trocar para CEO'}).click()
  await expect(menu.getByRole('button',{name:'Triagem',exact:true})).toHaveCount(0)
 }
})

test('DJEN consulta a OAB do perfil em Comunicações e distingue falha de lista vazia',async({page})=>{
 test.skip(process.env.TEST_DJEN!=='yes','Exige build Web com DJEN habilitado.')
 await page.setViewportSize({width:390,height:844})
 const backend='https://ntvxipvivhhjaebnnvcq.supabase.co',uid='00000000-0000-4000-8000-000000000001'
 const output={rows:[{process:'0000001-80.2000.0.00.0000',date:'2026-12-10',courtUnit:'Vara Fictícia',kind:'Intimação',
  hash:'fakeDjenCertificate',link:'https://comunicaapi.pje.jus.br/api/v1/comunicacao/fakeDjenCertificate/certidao'}],count:21,oab:'12345',uf:'ES',page:1,more:true}
 const djenRequests=[]
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin===origin&&url.pathname==='/api/djen'){
   const body=req.postDataJSON();djenRequests.push(body)
   expect(req.headers().authorization).toBe('Bearer qa.fixture.jwt')
   return route.fulfill(body.page===2?{status:502,json:{error:'Não foi possível confirmar o resultado no DJEN. Consulte o portal oficial.'}}:{status:200,json:output})
  }
  if(url.origin===origin)return route.continue()
  if(url.origin!==backend)return route.abort()
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
  const data={
   '/auth/v1/token':{access_token:'qa.fixture.jwt',expires_in:300,user:{id:uid,email:'djen@example.invalid'}},
   '/rest/v1/sispro_profiles':[{user_id:uid,display_name:'Advogada fictícia',role:'user',active:true}],
   '/rest/v1/rpc/sispro_read_workspace':{data:{},revision:0,levels:{processos:3,prazos:3}},
   '/rest/v1/rpc/sispro_office_identity_v1':{name:'Escritório fictício',role:'Titular do escritório'},
   '/rest/v1/rpc/sispro_communication_v3':{available:true,roles:['member'],rows:[]}
  }
  return route.fulfill({status:200,headers,json:data[url.pathname]??[]})
 })
 await page.goto(origin+'/#/login')
 await page.getByRole('textbox',{name:'E-mail'}).fill('djen@example.invalid')
 await page.getByLabel('Senha',{exact:true}).fill('somente-fixture')
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
 await expect(page.getByRole('button',{name:'Menu do usuário',exact:true})).toBeVisible()
 await page.evaluate(()=>location.hash='/comunicacoes')
 const panel=page.getByRole('region',{name:'Consulta ao DJEN'})
 await panel.getByLabel('De',{exact:true}).fill('2026-12-01')
 await panel.getByLabel('Até',{exact:true}).fill('2026-12-11')
 await panel.getByRole('button',{name:'Consultar DJEN'}).click()
 await expect(panel.getByText('Disponibilizada em 10/12/2026')).toBeVisible()
 await expect(panel.getByRole('link',{name:'Ver publicação oficial'})).toHaveAttribute('href',output.rows[0].link)
 expect(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true)
 await panel.getByRole('button',{name:'Próxima'}).click()
 await expect(panel.getByRole('alert')).toContainText('Não foi possível confirmar')
 await expect(panel.getByText('Nenhuma publicação encontrada',{exact:false})).toHaveCount(0)
 expect(djenRequests).toEqual([1,2].map(page=>({mode:'standard',from:'2026-12-01',to:'2026-12-11',page})))
});
