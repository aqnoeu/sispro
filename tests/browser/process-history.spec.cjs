const {test,expect}=require('@playwright/test')
const origin='http://127.0.0.1:4177'
const supabase=process.env.VITE_SUPABASE_URL??'https://ntvxipvivhhjaebnnvcq.supabase.co'
const numero='0000001-00.2026.8.08.0011'
const uid='00000000-0000-0000-0000-000000000088'
const example={name:'Ana Fictícia',role:'Procuradora',cabinet:'Gabinete Exemplo',date:'2026-12-09T12:30:00Z'}
test.use({launchOptions:process.env.PROCESS_HISTORY_CHROMIUM?{executablePath:process.env.PROCESS_HISTORY_CHROMIUM}:{}})
async function mock(page,autos){
 const opens=[]
 const rows=[{id:'3',action:'deadline_closed',...example},{id:'2',action:'draft_saved',...example}]
 await page.route(supabase+'/**',async route=>{
  const path=new URL(route.request().url()).pathname
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type','content-type':'application/json'}
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers})
  let body=[]
  if(path==='/auth/v1/token')body={access_token:'fixture-in-memory',expires_in:300,user:{id:uid,email:'qa@example.invalid'}}
  else if(path==='/auth/v1/user')body={id:uid,email:'qa@example.invalid'}
  else if(path.endsWith('/sispro_mfa_status'))body={required:false,aal2:false}
  else if(path.endsWith('/sispro_profiles'))body=[{user_id:uid,display_name:'Ana Fictícia',role:'user',active:true}]
  else if(path.endsWith('/sispro_read_workspace'))body={data:{processos:{case1:{numero,ownerUid:uid,parte:'Parte fictícia'}},prazos:{}},revision:1,levels:{processos:1,autos,prazos:1}}
  else if(path.startsWith('/functions/'))body={connected:false}
  else if(path.endsWith('/sispro_process_history')){
   const p=route.request().postDataJSON()
   expect(p.mode_arg).toBe('standard')
   expect(p.process_arg).toBe('case1')
   if(p.operation_arg==='open'){
    opens.push(p.opening_arg)
    rows.unshift({id:'4',action:'autos_opened',...example})
    body={recorded:true}
   }else body=rows.filter(r=>p.filter_arg==='all'||p.filter_arg==='access'&&r.action==='autos_opened'||
    p.filter_arg==='drafts'&&r.action.startsWith('draft_')||p.filter_arg==='deadlines'&&r.action.startsWith('deadline_'))
  }
  return route.fulfill({status:200,headers,body:JSON.stringify(body)})
 })
 return opens
}
async function login(page){
 await page.goto(origin)
 await page.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid')
 await page.getByLabel('Senha',{exact:true}).fill('senha-ficticia')
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
 await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible()
}
test('abertura nos Autos só uma vez; menu abre histórico filtrável no celular',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const opens=await mock(page,1)
 await login(page)
 await page.evaluate(n=>location.hash='/processos/'+n+'/autos',numero)
 await page.getByRole('button',{name:'Menu do processo'}).click()
 await page.getByRole('button',{name:'Histórico do processo'}).click()
 const d=page.getByRole('dialog',{name:'Histórico do processo'})
 await expect(d.getByText('Abriu os autos',{exact:true})).toBeVisible()
 await expect(d.getByText('Procuradora · Gabinete Exemplo').first()).toBeVisible()
 expect(opens).toHaveLength(1)
 await d.getByRole('button',{name:'Minutas',exact:true}).click()
 await expect(d.getByText('Salvou uma minuta')).toBeVisible()
 await expect(d.getByText('Encerrou um prazo')).toHaveCount(0)
 await d.getByRole('button',{name:'Prazos',exact:true}).click()
 await expect(d.getByText('Encerrou um prazo')).toBeVisible()
 await d.getByRole('button',{name:'Fechar histórico'}).click()
 await expect(d).toHaveCount(0)
})
test('leitura de processo sem permissão de Autos ainda pode ler histórico',async({page})=>{
 const opens=await mock(page,0)
 await login(page)
 await page.evaluate(n=>location.hash='/processos/'+n,numero)
 await page.getByRole('button',{name:'Histórico do processo'}).click()
 await expect(page.getByRole('dialog',{name:'Histórico do processo'}).getByText('Salvou uma minuta')).toBeVisible()
 expect(opens).toHaveLength(0)
})
