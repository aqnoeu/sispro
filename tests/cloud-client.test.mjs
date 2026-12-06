import test from 'node:test'
import assert from 'node:assert/strict'
import {CloudClient} from '../src/services/cloud/client.js'
const uid='00000000-0000-4000-8000-000000000001'
const config={url:'https://example.supabase.co',key:'sb_publishable_test'}
const pgmScope={institutionId:'test-institution',institutionName:'Procuradoria de Teste',acronym:'PGM',roleName:'Procurador',cabinetId:'test-cabinet',levels:{processos:2,prazos:3}}
const ok=(body,status=200)=>({ok:status<400,status,json:async()=>body})
const fixture=(role='user')=>{const calls=[];let reply=[ok({access_token:'token',expires_in:300,user:{id:uid,email:'test@example.invalid'}}),ok([{user_id:uid,display_name:'Teste',role,active:true}]),ok({data:{},revision:null,levels:{processos:2}})];const c=new CloudClient({...config,fetcher:async(url,opts)=>{calls.push({url,opts});return reply.shift()}});return {c,calls,reply}}
test('refuses missing configuration and secret keys',async()=>{const c=new CloudClient({...config,key:'sb_secret_fake',fetcher:()=>assert.fail('network')});assert.equal(c.configured,false);await assert.rejects(c.signIn('a','b'),/configurado/)})
test('role is read from server profile, not from login input',async()=>{const {c,calls}=fixture('admin');let user=await c.signIn('test@example.invalid','fake');assert.equal(user.isAdmin,true);assert.equal(calls[1].opts.headers.Authorization,'Bearer token');assert.equal(calls[0].opts.headers.apikey,config.key)})
test('missing profile blocks session',async()=>{const {c,reply}=fixture();reply[1]=ok([]);reply.splice(2);reply.push(ok(null,204));await assert.rejects(c.signIn('a','b'),/autorização/);assert.equal(c.session,null)})
test('own snapshot and compare-and-swap writes',async()=>{const {c,calls,reply}=fixture();await c.signIn('a','b');reply.push(ok({data:{processos:{}},revision:3,levels:{processos:2}}),ok(4));const state=await c.read();await c.write(state,{processos:{x:{}}});assert.match(calls.at(-1).url,/rpc\/sispro_write_workspace/);assert.deepEqual(JSON.parse(calls.at(-1).opts.body),{expected_revision:3,changes:{processos:{x:{}}}})})
test('zero-row update reports conflict, logout blocks subsequent access',async()=>{const {c,reply}=fixture();await c.signIn('a','b');reply.push(ok({data:{},revision:2,levels:{processos:2}}),ok({code:'40001'},409),ok(null,204));const s=await c.read();await assert.rejects(c.write(s,{processos:{x:{}}}),/Conflito/);await c.signOut();await assert.rejects(c.read(),/Sessão/);await assert.rejects(c.write(s,{}),/Sessão/)})

test('default fetch keeps the browser global receiver',async()=>{const original=globalThis.fetch;try{globalThis.fetch=function(url,options){assert.equal(this,globalThis);return Promise.resolve(ok({reachable:true}))};const c=new CloudClient(config);assert.deepEqual(await c.request('/auth/v1/settings'),{reachable:true})}finally{globalThis.fetch=original}})
test('network failure and invalid credentials have distinct safe messages',async()=>{const c=new CloudClient({...config,fetcher:async()=>{throw new TypeError('Illegal invocation')}});await assert.rejects(c.signIn('test@example.invalid','fake'),/conectar ao Supabase/);const d=new CloudClient({...config,fetcher:async()=>ok({error_code:'invalid_credentials',message:'private details'},400)});await assert.rejects(d.signIn('test@example.invalid','fake'),/E-mail ou senha incorretos/);assert.equal(d.session,null)})

test('CEO can switch only to server-authorized test PGM workspace, stale writes rejected',async()=>{const {c,reply,calls}=fixture('admin');reply[1]=ok([{user_id:uid,display_name:'Teste',role:'admin',active:true,platform_role:'ceo'}]);reply.splice(2);reply.push(ok([{user_id:uid,active:true}]));const user=await c.signIn('a','b');assert.equal(user.role,'CEO');assert.equal(user.canTestPgm,true);reply.push(ok({data:{ceo:{}},revision:1,levels:{}}));const old=await c.read();reply.push(ok(pgmScope));const pgm=await c.switchProfile('pgm');assert.equal(pgm.levels.processos,2);assert.equal(pgm.role,'Procurador');assert.equal(pgm.isAdmin,false);assert.equal(pgm.workspace,'Procuradoria de Teste · Procurador');await assert.rejects(c.savePermissions([]),/não autorizado/);await assert.rejects(c.write(old,{}),/Sessão/);reply.push(ok({data:{},revision:1,levels:{processos:2}}),ok(2));const state=await c.read();await c.write(state,{processos:{}});assert.match(calls.at(-1).url,/sispro_pgm_write_workspace/);await assert.rejects(c.listProfiles(),/institucionais/);assert.equal((await c.switchProfile('ceo')).role,'CEO')})
test('ordinary administrator cannot switch into test PGM',async()=>{const {c}=fixture('admin');await c.signIn('a','b');await assert.rejects(c.switchProfile('pgm'),/não autorizado/)})

test('session refresh reflects changed levels and rejects revoked profiles',async()=>{const {c,reply}=fixture();const user=await c.signIn('a','b');assert.equal(user.levels.processos,2);reply.push(ok([{user_id:uid,active:true,role:'user'}]),ok({data:{},levels:{processos:0}}));assert.equal((await c.refreshAccess()).levels.processos,0);reply.push(ok([]));await assert.rejects(c.refreshAccess(),/revogada/)})
test('CEO panel reads only allowed administrative tables and PGM cannot manage accounts',async()=>{const {c,reply,calls}=fixture('admin');reply[1]=ok([{user_id:uid,display_name:'Teste',role:'admin',active:true,platform_role:'ceo'}]);reply.splice(2);reply.push(ok([{user_id:uid,active:true}]));await c.signIn('a','b');reply.push(ok([{id:'qa',name:'Procuradoria de Teste',is_test:true,active:true}]));assert.equal((await c.adminTable('institutions'))[0].name,'Procuradoria de Teste');assert.match(calls.at(-1).url,/sispro_institutions/);await assert.rejects(c.adminTable('workspaces'),/não autorizado/);reply.push(ok(pgmScope));await c.switchProfile('pgm');await assert.rejects(c.manageAccount({action:'create'}),/não autorizado/);await assert.rejects(c.adminTable('institutions'),/não autorizado/);assert.equal((await c.switchProfile('ceo')).role,'CEO')})
test('password change checks current password and closes the session',async()=>{const {c,reply,calls}=fixture();await c.signIn('a','b');reply.push(ok({access_token:'verified',user:{id:uid}}),ok({id:uid}),ok(null,204));await c.changePassword('old-fake-password','new-fake-password');assert.equal(c.session,null);assert.match(calls.at(-2).url,/auth\/v1\/user/);assert.equal(calls.at(-2).opts.method,'PUT');assert.equal(calls.at(-1).opts.headers.Authorization,'Bearer verified');assert.match(calls.at(-1).url,/scope=global/);await assert.rejects(c.read(),/Sessão/)})

test('CEO saves changed permission cells using composite upsert; standard user denied',async()=>{const {c,reply,calls}=fixture('admin');reply[1]=ok([{user_id:uid,display_name:'Teste',role:'admin',active:true,platform_role:'ceo'}]);reply.splice(2);reply.push(ok([]));await c.signIn('a','b');const changes=[{role_id:'r',mechanic_id:'processos',access_level:1},{role_id:'r',mechanic_id:'agenda',access_level:0}];reply.push(ok(changes));assert.deepEqual(await c.savePermissions(changes),changes);assert.match(calls.at(-1).url,/on_conflict=role_id,mechanic_id/);assert.match(calls.at(-1).opts.headers.Prefer,/resolution=merge-duplicates/);assert.deepEqual(JSON.parse(calls.at(-1).opts.body),changes);await assert.rejects(c.savePermissions([{...changes[0],access_level:4}]),/inválidas/);const standard=fixture();await standard.c.signIn('a','b');await assert.rejects(standard.c.savePermissions(changes),/não autorizado/)})

const tabStore=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
test('reload restores authorized PGM without password or refresh token and logout clears storage',async()=>{const storage=tabStore();const responses=[ok({access_token:'test-token',refresh_token:'must-not-persist',expires_in:300,user:{id:uid,email:'test@example.invalid'}}),ok([{user_id:uid,active:true,role:'admin',platform_role:'ceo'}]),ok([{user_id:uid,active:true}]),ok(pgmScope)];const c=new CloudClient({...config,storage,fetcher:async()=>responses.shift()});await c.signIn('a','password');await c.switchProfile('pgm');const saved=JSON.parse(storage.getItem(c.storageKey));assert.equal(saved.mode,'pgm');assert.deepEqual(Object.keys(saved).sort(),['expires','mode','token','uid']);responses.push(ok({id:uid,email:'test@example.invalid'}),ok([{user_id:uid,active:true,role:'admin',platform_role:'ceo'}]),ok([{user_id:uid,active:true}]),ok(pgmScope),ok(null,204));const next=new CloudClient({...config,storage,fetcher:async()=>responses.shift()});const restored=await next.restoreSession();assert.equal(restored.profileMode,'pgm');assert.equal(restored.role,'Procurador');assert.equal(restored.isAdmin,false);await next.signOut();assert.equal(storage.getItem(next.storageKey),null)});
test('expired or revoked restored session never authorizes',async()=>{const storage=tabStore();const c=new CloudClient({...config,storage,fetcher:async()=>ok({},401)});storage.setItem(c.storageKey,JSON.stringify({token:'x',uid,expires:Date.now()-1,mode:'pgm'}));assert.equal(await c.restoreSession(),null);storage.setItem(c.storageKey,JSON.stringify({token:'x',uid,expires:Date.now()+10000,mode:'pgm'}));assert.equal(await c.restoreSession(),null);assert.equal(storage.getItem(c.storageKey),null)});

test('Communications v3 uses the authenticated selected profile, never the supplied route or payload',async()=>{
 const {c,reply,calls}=fixture('admin')
 reply[1]=ok([{user_id:uid,display_name:'Teste',role:'admin',active:true,platform_role:'ceo'}]);reply.splice(2)
 reply.push(ok([{user_id:uid,active:true}]))
 await c.signIn('a','b')
 await assert.rejects(c.communication('list'),/não autorizado/)
 reply.push(ok(pgmScope),ok({roles:['member'],rows:[]}))
 await c.switchProfile('pgm')
 await c.communication('list')
 assert.match(calls.at(-1).url,/sispro_communication_v3$/)
 assert.deepEqual(JSON.parse(calls.at(-1).opts.body),{operation:'list',entry:{},mode_arg:'pgm'})
 await c.switchProfile('ceo')
 await assert.rejects(c.communication('triage-roster'),/não autorizado/)
})

test('Productivity uses the same server in the authorized PGM profile and not in CEO mode',async()=>{
 const {c,reply,calls}=fixture('admin')
 c.productivityEnabled=true
 reply[1]=ok([{user_id:uid,role:'admin',active:true,platform_role:'ceo'}])
 reply.splice(2);reply.push(ok([{user_id:uid,active:true}]))
 await c.signIn('a','b')
 await assert.rejects(c.productivity({action:'list',mode:'pgm'}),{status:403})
 reply.push(ok(pgmScope),ok({available:true,scopeVersion:'scope-from-server',canAccessCabinet:true,institutionReports:false}))
 await c.switchProfile('pgm')
 reply.push(ok({revision:'persisted',rows:[]}))
 assert.equal((await c.productivity({action:'list',month:'2026-12',mode:'standard'})).revision,'persisted')
 assert.equal(calls.at(-1).url,'/api/produtividade')
 assert.deepEqual(JSON.parse(calls.at(-1).opts.body),{action:'list',month:'2026-12',scopeVersion:'scope-from-server',mode:'pgm'})
})

test('Autos uses the institution Drive transport without exposing connection operations',async()=>{
 const standard=fixture()
 await standard.c.signIn('a','b')
 await assert.rejects(standard.c.driveRequest({action:'status'}),{status:403})
 standard.reply.push(ok([]))
 await standard.c.driveRequest({action:'files-list',processId:'ficticio'})
 assert.match(standard.calls.at(-1).url,/functions\/v1\/sispro-drive-documentos$/)
 const pgm=fixture('admin')
 pgm.reply[1]=ok([{user_id:uid,role:'admin',active:true,platform_role:'ceo'}])
 pgm.reply.splice(2);pgm.reply.push(ok([{user_id:uid,active:true}]),ok(pgmScope),ok([]))
 await pgm.c.signIn('a','b')
 await assert.rejects(pgm.c.driveRequest({action:'files-list'}),{status:403})
 await pgm.c.switchProfile('pgm')
 await pgm.c.driveRequest({action:'files-list',processId:'ficticio'})
 assert.match(pgm.calls.at(-1).url,/functions\/v1\/sispro-drive-test$/)
 await assert.rejects(pgm.c.productivity({action:'drive-disconnect'}),{status:403})
})
