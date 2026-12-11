const {test,expect}=require('@playwright/test')
const origin='http://127.0.0.1:4177'
const supabase=process.env.VITE_SUPABASE_URL??'https://ntvxipvivhhjaebnnvcq.supabase.co'
const uid='00000000-0000-0000-0000-000000000088'
const factor='00000000-0000-0000-0000-000000000089'
const challenge='00000000-0000-0000-0000-000000000090'
const fakeSecret='ABCDEF2345'
const fakeSvg='<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>'
test.use({launchOptions:process.env.PROCESS_HISTORY_CHROMIUM?{executablePath:process.env.PROCESS_HISTORY_CHROMIUM}:{}})
async function setup(page,required,existing=false){
 const paths=[]
 const user={id:uid,email:'qa@example.invalid'}
 await page.route(supabase+'/**',async route=>{
  const path=new URL(route.request().url()).pathname
  const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,DELETE,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type','content-type':'application/json'}
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers})
  paths.push(path)
  const passed=route.request().headers().authorization==='Bearer verified'
  let body={},status=200
  if(path.endsWith('/token'))body={access_token:'fresh',expires_in:300,user}
  else if(path.endsWith('/user'))body={...user,factors:existing?[{id:factor,status:'verified',factor_type:'totp'}]:[]}
  else if(path.endsWith('/sispro_mfa_status'))body={required,aal2:passed}
  else if(path.endsWith('/factors'))body={id:factor,totp:{secret:fakeSecret,qr_code:'data:image/svg+xml;utf-8,'+fakeSvg}}
  else if(path.endsWith('/challenge'))body={id:challenge}
  else if(path.endsWith('/verify')){
   if(route.request().postDataJSON().code==='654321')body={access_token:'verified',expires_in:300}
   else status=422
  }else if(path.endsWith('/sispro_profiles')){
   expect(!required||passed).toBe(true)
   body=[{user_id:uid,display_name:'Procuradora Fictícia',role:'user',active:true}]
  }else if(path.endsWith('/sispro_read_workspace'))body={data:{processos:{},prazos:{}},revision:1,levels:{processos:1,autos:1,prazos:1}}
  return route.fulfill({status,headers,body:JSON.stringify(body)})
 })
 await page.goto(origin)
 await page.getByLabel('E-mail',{exact:true}).fill(user.email)
 await page.getByLabel('Senha',{exact:true}).fill('senha-ficticia')
 await page.getByRole('button',{name:'Entrar',exact:true}).click()
 return paths
}
test('política desligada mantém login com senha',async({page})=>{
 const paths=await setup(page,false)
 await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible()
 expect(paths.filter(p=>p.includes('/factors'))).toHaveLength(0)
})
test('primeiro cadastro no celular: QR local, alternativa manual e sessão só após código válido',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const paths=await setup(page,true)
 const qr=page.getByRole('img',{name:'QR code para cadastrar o autenticador'})
 await expect(qr).toBeVisible()
 await expect.poll(()=>qr.evaluate(e=>e.naturalWidth)).toBeGreaterThan(0)
 await page.getByText('Usar chave manual',{exact:true}).click()
 await expect(page.getByText(fakeSecret)).toBeVisible()
 expect(await page.evaluate(()=>sessionStorage.length)).toBe(0)
 expect(paths.some(p=>p.endsWith('/sispro_profiles'))).toBe(false)
 const code=page.getByLabel('Código de seis dígitos')
 await code.fill('111111')
 await page.getByRole('button',{name:'Verificar',exact:true}).click()
 await expect(page.getByRole('alert')).toBeVisible()
 expect(paths.some(p=>p.endsWith('/sispro_profiles'))).toBe(false)
 await code.fill('654321')
 await page.getByRole('button',{name:'Verificar',exact:true}).click()
 await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible()
 expect(await page.evaluate(()=>JSON.stringify(sessionStorage))).not.toContain(fakeSecret)
})
test('autenticador já cadastrado pede somente o código',async({page})=>{
 const paths=await setup(page,true,true)
 await expect(page.getByLabel('Código de seis dígitos')).toBeVisible()
 await expect(page.getByRole('img',{name:'QR code para cadastrar o autenticador'})).toHaveCount(0)
 expect(paths.some(p=>p.endsWith('/factors'))).toBe(false)
 await page.getByLabel('Código de seis dígitos').fill('654321')
 await page.getByRole('button',{name:'Verificar',exact:true}).click()
 await expect(page.getByRole('button',{name:'Menu do usuário'})).toBeVisible()
})
