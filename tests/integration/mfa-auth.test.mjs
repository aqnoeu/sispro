import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHmac,randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {CloudClient} from '../../src/services/cloud/client.js'

const auth='http://127.0.0.1:9999'
const rest='http://127.0.0.1:3100'
const fixtureUrl='https://fixture.supabase.co'
const scope='00000000-0000-0000-0000-000000000011'
const otherScope='00000000-0000-0000-0000-000000000012'
const jwtSecret=process.env.SISPRO_MFA_FIXTURE_JWT
const pw='Fixture!'+randomUUID()
const email=name=>name+'@example.test'

function adminJwt(){
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
 const data=encode({typ:'JWT',alg:'HS256'})+'.'+encode({role:'service_role',aud:'authenticated',iss:auth,exp:Math.floor(Date.now()/1000)+600})
 return data+'.'+createHmac('sha256',jwtSecret).update(data).digest('base64url')
}

// A local authenticator for the disposable fixture account's own enrollment.
function currentTotp(secret){
 let bits=0, value=0
 const bytes=[]
 for(const ch of secret.toUpperCase().replace(/=+$/,'')){
  const i='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch)
  assert.ok(i>=0,'invalid fixture secret encoding')
  value=(value<<5)|i;bits+=5
  if(bits>=8){bits-=8;bytes.push((value>>>bits)&255)}
 }
 const counter=Buffer.alloc(8)
 counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)))
 const mac=createHmac('sha1',Buffer.from(bytes)).update(counter).digest()
 return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
}

async function withCheck(url,options,label){
 const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)})
 assert.ok(r.ok,label+' returned HTTP '+r.status)
 return r
}
async function createFakeUser(name){
 const r=await withCheck(auth+'/admin/users',{method:'POST',headers:{Authorization:'Bearer '+adminJwt(),'Content-Type':'application/json'},
  body:JSON.stringify({email:email(name),password:pw,email_confirm:true})},'create fixture account')
 const {id}=await r.json()
 assert.match(id,/^[a-f0-9-]{36}$/)
 return id
}
function client(storage=null){
 return new CloudClient({url:fixtureUrl,key:'sb_publishable_fixture',mfaEnabled:true,storage,fetcher(url,options){
  const u=new URL(url)
  assert.equal(u.origin,fixtureUrl)
  const prefix=u.pathname.startsWith('/auth/v1/')?'/auth/v1':'/rest/v1'
  assert.ok(u.pathname.startsWith(prefix+'/'))
  return fetch((prefix==='/auth/v1'?auth:rest)+u.pathname.slice(prefix.length)+u.search,options)
 }})
}
function seedProfiles(ceo,member,other){
 // IDs came from the disposable Auth instance. All statements and values are fixtures.
 execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-v','ceo='+ceo,'-v','member='+member,'-v','other='+other,'-v','scope='+scope,'-v','other_scope='+otherScope],{input:`
 insert into public.sispro_profiles (user_id,display_name,role,platform_role,active) values
 (:'ceo','CEO de teste','admin','ceo',true),(:'member','Procurador de teste','user',null,true),(:'other','Outra procuradoria de teste','user',null,true);
 insert into public.sispro_members values
 (:'member',:'scope','00000000-0000-0000-0000-000000000021',true),
 (:'other',:'other_scope','00000000-0000-0000-0000-000000000022',true);
 `})
}
async function complete(client,view){
 assert.ok(typeof view?.secret==='string'&&view.secret.length>0,'fixture enrollment returned no secret')
 assert.match(view.qr??'',/^data:image\/svg\+xml(?:;charset=utf-8,|;base64,)/,'Auth must return a usable local QR image')
 const windowLeft=30000-Date.now()%30000
 if(windowLeft<3000)await delay(windowLeft+100)
 return client.verifyMfa(currentTotp(view.secret),view.factors[0].id)
}

test('Supabase Auth + Data API: política por procuradoria, TOTP, sessão e recuperação assistida',async(t)=>{
 assert.ok(jwtSecret?.length>=32,'requires a disposable fixture signing key')
 assert.equal(process.env.PGHOST,'127.0.0.1','fixture database must be local')
 const ceoId=await createFakeUser('ceo'),memberId=await createFakeUser('member'),otherId=await createFakeUser('other')
 seedProfiles(ceoId,memberId,otherId)
 const ceo=client(), member=client(), other=client()
 await t.test('CEO confirma identidade e exige MFA somente na procuradoria escolhida',async()=>{
  assert.equal((await ceo.signIn(email('ceo'),pw)).role,'CEO')
  assert.equal((await ceo.mfaPolicy()).administration,false)
  assert.equal((await complete(ceo,await ceo.startMfaStepUp())).role,'CEO')
  const policy=await ceo.mfaPolicy('set',scope,true)
  assert.equal(policy.aal2,true)
  assert.equal(policy.administration,false)
  assert.equal(policy.institutions[scope],true)
  assert.notEqual(policy.institutions[otherScope],true)
  assert.equal((await other.signIn(email('other'),pw)).uid,otherId)
 })
 let factorId, oldToken
 await t.test('membro confirma TOTP; o perfil não é carregado antes do código',async()=>{
  assert.equal(await member.signIn(email('member'),pw),null)
  assert.equal(member.session,null)
  const {view}=member.pendingMfa
  factorId=view.factors[0].id
  assert.equal((await complete(member,view)).uid,memberId)
  oldToken=member.session.token
  const claims=JSON.parse(Buffer.from(oldToken.split('.')[1],'base64url').toString())
  assert.equal(claims.aal,'aal2')
  const saved=new Map()
  const storage={getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)}
  const restored=client(storage)
  storage.setItem(restored.storageKey,JSON.stringify({token:oldToken,uid:memberId,mode:'standard',expires:Date.now()+60000}))
  assert.equal((await restored.restoreSession()).uid,memberId)
 })
 await t.test('perda do autenticador: exclusão assistida revoga a sessão e exige novo fator',async()=>{
  assert.ok(factorId&&oldToken,'first enrollment must succeed')
  await withCheck(auth+'/admin/users/'+memberId+'/factors/'+factorId,{method:'DELETE',headers:{Authorization:'Bearer '+adminJwt()}},'remove fixture factor')
  const profile=await withCheck(rest+'/sispro_profiles?select=user_id',{headers:{Authorization:'Bearer '+oldToken}},'read own fixture profile after revocation')
  assert.deepEqual(await profile.json(),[],'old session must not read the profile')
  const resumed=client()
  assert.equal(await resumed.signIn(email('member'),pw),null)
  const {view}=resumed.pendingMfa
  assert.notEqual(view.factors[0].id,factorId)
  assert.equal((await complete(resumed,view)).uid,memberId)
 })
})
