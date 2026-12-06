const assert=require('node:assert/strict')
const {test}=require('@playwright/test')
test.use({serviceWorkers:'block'})
const here=(process.env.PRODUCTIVITY_TEST_ORIGIN||'http://127.0.0.1:4189').replace(/\/$/,'')
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(here))throw new Error('Apenas localhost com dados fictícios')
const backend='https://ntvxipvivhhjaebnnvcq.supabase.co'
const identity='00000000-0000-4000-8000-000000000001'
for (const kind of ['cabinet','leadership','cabinetless','denied','pgm-test','member-test']) test('Produtividade web isolada: '+kind,async({page:p,context:ctx})=>{
 p.setDefaultTimeout(9000); let closed=false, rows=kind==='member-test'?[{id:'row-institucional',data:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date()),categoria:'Judicial',processo:'',parte:'',atividade:'Lançamento compartilhado'}]:[], rev='0', ops=[]
 await ctx.route('**/*',async rt=>{
  const url=new URL(rt.request().url())
  if(url.origin===here&&url.pathname!=='/api/produtividade')return rt.continue()
  if(url.origin!==backend&&!(url.origin===here&&url.pathname==='/api/produtividade'))return rt.abort()
  const path=url.pathname
  const headers={'access-control-allow-origin':here,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,apikey,content-type,prefer','content-type':'application/json'}
  if(rt.request().method()==='OPTIONS')return rt.fulfill({status:204,headers})
  let body=[], status=200
  if(path==='/auth/v1/token')body={access_token:'synthetic-browser-fixture',expires_in:300,user:{id:identity,email:'qa@example.invalid'}}
  else if(path==='/auth/v1/user')body={id:identity,email:'qa@example.invalid',is_anonymous:false}
  else if(path.endsWith('/sispro_profiles'))body=[{user_id:identity,display_name:'QA fictício',role:kind==='pgm-test'?'admin':'user',platform_role:kind==='pgm-test'?'ceo':null,active:true}]
  else if(path.endsWith('/sispro_test_pgm_workspaces')){
   assert.equal(kind,'pgm-test');assert.equal(rt.request().method(),'GET');body=[{user_id:identity,active:true,data:{},revision:1}]
  }else if(path.endsWith('/sispro_institutional_context')){
   const q=rt.request().postDataJSON();assert.equal(q.target_mode,kind==='pgm-test'?'pgm':'standard')
   if(kind==='denied')status=403
   else body={institutionId:'10000000-0000-4000-8000-000000000001',institutionName:'Procuradoria de Teste',acronym:'PGM',roleName:'Procurador',cabinetId:'20000000-0000-4000-8000-000000000001',levels:{processos:3,prazos:3,agenda:3,autos:3,jurisprudencia:3}}
  }else if((path.endsWith('/sispro_read_workspace')||path.endsWith('/sispro_pgm_read_workspace')))body={data:{},revision:null,levels:{processos:1,prazos:1}}
  else if(path==='/api/produtividade'){
   const q=rt.request().postDataJSON();ops.push(q.action)
   assert.equal(q.mode??'standard',kind==='pgm-test'?'pgm':'standard')
   if(q.action==='drive-status'){
    if(kind!=='leadership'){status=403;body={error:'Acesso negado'}}
    else body={configured:true,connected:false,recoverable:false,account:''}
   }else if(q.action==='capability'){
    if(kind==='denied'){status=403;body={message:'denied'}}
    else body={available:true,scopeVersion:'fixture-scope-'+kind,canAccessCabinet:['cabinet','pgm-test','member-test'].includes(kind),institutionReports:kind==='leadership',testInstitution:['pgm-test','member-test'].includes(kind),level:kind==='member-test'?1:3}
   }else{
    assert.equal(q.scopeVersion,'fixture-scope-'+kind)
    if(q.action==='institution'){assert.equal(kind,'leadership');body={judicial:2,extrajudicial:1,total:3}}
    else{
     assert.ok(['cabinet','pgm-test','member-test'].includes(kind))
     if(q.action==='save'){assert.equal(q.expected,rev);rows.push({id:'row-qa',...q.row});rev='r1'}
     if(q.action==='close'){assert.equal(q.expected,rev);closed=true;rev='r2'}
     body={revision:rev,rows,closed,canWrite:kind!=='member-test',canDelete:kind!=='member-test'}
    }
   }
  }
  return rt.fulfill({status,headers,body:JSON.stringify(body)})
 })
 await p.goto(here);await p.getByRole('textbox',{name:'E-mail'}).fill('qa@example.invalid');await p.getByLabel('Senha',{exact:true}).fill('somente-fixture');await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'Menu do usuário',exact:true}).waitFor()
 const menu=p.getByRole('button',{name:'Produtividade',exact:true})
 if(kind==='pgm-test'){
  assert.equal(await menu.count(),0)
  await p.getByRole('button',{name:'Trocar para Procurador',exact:true}).click()
  await menu.click();await p.getByRole('button',{name:'Planilha',exact:true}).click()
  await p.getByRole('button',{name:'Novo lançamento',exact:true}).click()
  await p.getByLabel('Atividade',{exact:true}).fill('Lançamento institucional persistido');await p.getByRole('button',{name:'Salvar lançamento',exact:true}).click()
  await p.getByText('Lançamento salvo.',{exact:true}).waitFor()
  await p.getByRole('button',{name:'Trocar para CEO',exact:true}).click()
  await p.getByRole('button',{name:'Trocar para Procurador',exact:true}).waitFor()
  assert.equal(await menu.count(),0);assert.ok(ops.includes('capability')&&ops.includes('list')&&ops.includes('save'))
  await p.getByRole('button',{name:'Trocar para Procurador',exact:true}).click()
  await menu.click();await p.getByRole('button',{name:'Planilha',exact:true}).click()
  await p.getByRole('cell',{name:'Lançamento institucional persistido',exact:true}).waitFor()
 }else if(kind==='member-test'){
  await menu.click();await p.getByRole('button',{name:'Planilha',exact:true}).click()
  await p.getByRole('heading',{name:'Produtividade',exact:true}).waitFor()
  assert.equal(await p.getByRole('button',{name:'Novo lançamento',exact:true}).count(),0)
  assert.ok(ops.includes('capability')&&ops.includes('list'));assert.ok(!ops.includes('save'))
  await p.getByRole('cell',{name:'Lançamento compartilhado',exact:true}).waitFor()
 }else if(kind==='denied'){
  assert.equal(await menu.count(),0);await p.goto(here+'/#/produtividade');await p.getByRole('button',{name:'Menu do usuário',exact:true}).waitFor();await p.waitForURL(u=>!u.hash.startsWith('#/produtividade'));assert.equal(await p.getByRole('heading',{name:'Produtividade',exact:true}).count(),0);assert.equal(ops.filter(x=>x!=='capability').length,0)
 }else {
  await menu.click();await p.getByRole('heading',{name:'Produtividade',exact:true}).waitFor()
  if(kind==='cabinetless'){
   await p.getByRole('heading',{name:'Sem gabinete vinculado',exact:true}).waitFor()
   assert.equal(await p.getByRole('button',{name:'Planilha',exact:true}).count(),0)
   assert.ok(!ops.includes('list')&&!ops.includes('institution'))
  }else if(kind==='cabinet'){
   await p.getByRole('button',{name:'Planilha',exact:true}).click();await p.getByRole('button',{name:'Novo lançamento',exact:true}).click()
   await p.getByLabel('Atividade',{exact:true}).fill('Atividade fictícia QA');await p.getByRole('button',{name:'Salvar lançamento',exact:true}).click();await p.getByText('Lançamento salvo.',{exact:true}).waitFor()
   await p.getByRole('button',{name:'Relatórios',exact:true}).click();await p.getByRole('button',{name:'Fechar competência',exact:true}).click();await p.getByRole('button',{name:'Confirmar',exact:true}).click()
   await p.getByText('Competência fechada',{exact:true}).waitFor();await p.getByRole('button',{name:'Planilha',exact:true}).click();assert.equal(await p.getByRole('button',{name:'Novo lançamento'}).count(),0)
  }else{
   await p.getByText('3 lançamentos: 2 judiciais e 1 extrajudiciais.',{exact:true}).waitFor()
   assert.equal(await p.getByRole('button',{name:'Planilha',exact:true}).count(),0)
   assert.ok(ops.includes('institution'));assert.ok(!ops.includes('list'))
   await p.goto(here+'/#/configuracoes');await p.getByRole('button',{name:'Google Drive',exact:true}).click()
   await p.getByRole('button',{name:'Conectar conta institucional',exact:true}).waitFor()
   assert.equal(await p.getByLabel('ID do cliente OAuth',{exact:true}).count(),0)
   assert.ok(ops.includes('drive-status'))
  }
 }
})
