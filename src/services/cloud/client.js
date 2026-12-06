import { createTestProductivity } from '../../utils/productivity-test.mjs'

// Supabase Auth and Data API. Per-tab access-token restoration, never passwords or refresh tokens.
const unauthorized=message=>Object.assign(new Error(message),{status:403})
export class CloudClient {
  constructor({ url, key, fetcher = (...args) => globalThis.fetch(...args), storage = null, productivityEnabled = false }) {
    this.url = String(url || '').replace(/\/$/, '')
    this.key = String(key || '')
    this.fetcher = (...args) => fetcher(...args)
    this.session = null
    this.storage=storage
    this.productivityEnabled=productivityEnabled
    this.storageKey='sispro-web-session-v1:'+this.url
  }
  clearSavedSession(){try{this.storage?.removeItem(this.storageKey)}catch{/* storage blocked */}}
  saveSession(){const s=this.session;if(!s)return;try{this.storage?.setItem(this.storageKey,JSON.stringify({token:s.token,uid:s.uid,expires:s.expires,mode:s.mode}))}catch{/* storage blocked; session remains in memory */}}
  async restoreSession(){
    if(this.session)return this.session.mode==='pgm'?this.pgmUser(this.session.user,this.session.testProductivity):this.session.user
    let saved;try{saved=JSON.parse(this.storage?.getItem(this.storageKey)||'null')}catch{this.clearSavedSession();return null}
    if(!saved)return null
    if(typeof saved.token!=='string'||!saved.token||typeof saved.uid!=='string'||!Number.isFinite(saved.expires)||saved.expires<=Date.now()){this.clearSavedSession();return null}
    try{const authUser=await this.request('/auth/v1/user',{token:saved.token});if(authUser?.id!==saved.uid||authUser.is_anonymous)throw unauthorized('Sessão não autorizada.');const user=await this.authorizeSession({token:saved.token,uid:authUser.id,expires:saved.expires},authUser);if(saved.mode==='pgm'&&user.canTestPgm)return await this.switchProfile('pgm');return user}catch(e){this.session=null;if(e.status===401||e.status===403){this.clearSavedSession();return null}throw e}
  }
  pgmUser(user,testProductivity){return {...user,productivityMenu:this.productivityEnabled,productivity:testProductivity?.capability??null,role:'Procurador',isAdmin:false,workspace:'Procuradoria de teste · Procurador',sectorId:'pgm-test',sectorName:'Procuradoria de teste',sectorSigla:'PGM',profileMode:'pgm',accessLevel:3,isTestPgm:true}}
  get configured() { return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(this.url) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(this.key) }
  async request(path, { token, method = 'GET', body, prefer, timeout = 20000 } = {}) {
    if (!this.configured) throw new Error('Servidor ainda não configurado.')
    const headers = { apikey: this.key, 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    if (prefer) headers.Prefer = prefer
    let response
    try { response = await this.fetcher(this.url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout) }) }
    catch { throw new Error('Não foi possível conectar ao Supabase. Verifique sua internet e tente novamente.') }
    if (!response.ok) {
      let code; try { const payload = await response.json(); code = payload?.error_code ?? payload?.code } catch { /* no response body */ }
      const passwordGrant = path === '/auth/v1/token?grant_type=password'
      const message = passwordGrant && code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : passwordGrant && code === 'email_not_confirmed' ? 'Confirme seu e-mail antes de entrar.' : response.status === 429 ? 'Muitas tentativas. Aguarde alguns instantes e tente novamente.' : code === '23505' ? 'Já existe um registro com esses dados. Edite o registro existente.' : code === '23503' ? 'O registro está vinculado a outro cadastro ou pertence a outro ambiente.' : response.status === 409 ? 'Conflito de gravação. Recarregue e tente novamente.' : response.status === 401 || response.status === 403 ? 'Acesso não autorizado ou sessão expirada.' : 'Não foi possível concluir a operação no servidor.'
      const error = new Error(message); error.status = response.status; throw error
    }
    return response.status === 204 ? null : response.json()
  }
  async signIn(email, password) {
    this.session = null
    this.clearSavedSession()
    const auth = await this.request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })
    if (!auth?.access_token || !auth?.user?.id || !Number.isFinite(auth.expires_in) || auth.expires_in <= 0) throw new Error('Sessão inválida.')
    const s = { token: auth.access_token, uid: auth.user.id, expires: Date.now() + auth.expires_in * 1000 }
    try{return await this.authorizeSession(s,auth.user)}catch(e){try{await this.request('/auth/v1/logout?scope=local',{token:s.token,method:'POST'})}catch{/* session discarded */}throw e}
  }
  async authorizeSession(s,authUser){
      const rows = await this.request('/rest/v1/sispro_profiles?select=user_id,display_name,role,active,platform_role&user_id=eq.' + encodeURIComponent(s.uid), { token:s.token })
      const p = rows?.[0]
      if (!p || p.user_id !== s.uid || !p.active || !['user','admin'].includes(p.role)) throw unauthorized('Conta sem autorização no Sispro.')
      const ceo=p.role==='admin'&&p.platform_role==='ceo'
      const grants=ceo?await this.request('/rest/v1/sispro_test_pgm_workspaces?select=user_id,active&user_id=eq.'+encodeURIComponent(s.uid),{token:s.token}):[]
      const canTestPgm=grants?.some(g=>g.user_id===s.uid&&g.active===true)===true
      const user={uid:s.uid,email:authUser.email,displayName:p.display_name,isAdmin:p.role==='admin',role:ceo?'CEO':p.role==='admin'?'Administrador':'Usuário',workspace:ceo?'SISPRO · CEO':'Sispro Web',sectorId:'web',sectorName:ceo?'SISPRO':'Ambiente individual',sectorSigla:'WEB',isCloud:true,profileMode:ceo?'ceo':'standard',canTestPgm}
      if(!ceo){
        user.productivityMenu=this.productivityEnabled
        const access=await this.request('/rest/v1/rpc/sispro_read_workspace',{token:s.token,method:'POST',body:{}})
        user.levels=access.levels||{}
        const productivity=await this.readProductivityCapability(s.token,()=>{user.productivityMenu=false})
        if(productivity)user.productivity=productivity
      }
      if(s.expires<=Date.now())throw unauthorized('Sessão expirada.')
      this.session={...s,user,mode:user.profileMode,
        testProductivity:user.productivity?.testInstitution===true?createTestProductivity(user.productivity):null}
      this.saveSession()
      return user
  }
  requireSession() { const s=this.session; if (!s || s.expires <= Date.now()) throw new Error('Sessão expirada. Entre novamente.'); return s }
  assertSession(s) { if (this.requireSession() !== s) throw new Error('Sessão encerrada.') }
  async searchJurisprudencia(params){
    const s=this.requireSession()
    const response=await this.fetcher('/api/jurisprudencia',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify(params),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)})
    this.assertSession(s)
    let payload;try{payload=await response.json()}catch{throw Error('O serviço de jurisprudência do Sispro não retornou JSON (HTTP '+response.status+').')}
    if(!response.ok)throw Error(payload?.error||'Serviço de jurisprudência indisponível (HTTP '+response.status+').')
    if(!Array.isArray(payload?.rows))throw Error('Resposta inválida do serviço de jurisprudência.')
    return payload
  }
  async requestProductivity(token,body){
    let response
    try{
      response=await this.fetcher('/api/produtividade',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',
       headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)})
    }catch{throw new Error('O serviço de Produtividade não respondeu. Confira a conexão ou tente novamente.')}
    if(!response.ok){
      let message='Não foi possível concluir a operação de Produtividade.'
      try{const body=await response.json();if(typeof body?.error==='string'&&body.error.length<=200)message=body.error}catch{/* resposta sem JSON */}
      throw Object.assign(new Error(message),{status:response.status})
    }
    return response.json()
  }
  async readProductivityCapability(token,onDenied){
    if(!this.productivityEnabled)return null
    try{
      const cap=await this.requestProductivity(token,{action:'capability'})
      if(cap?.available===true&&typeof cap.scopeVersion==='string'&&cap.scopeVersion.length<=260&&
         typeof cap.canAccessCabinet==='boolean'&&typeof cap.institutionReports==='boolean')return cap
    }catch(error){if(error.status===403||error.status===401)onDenied?.()}
    return null
  }
  async productivity({action,month,...payload}={}){
    const s=this.requireSession(), cap=s.user.productivity
    const testMode=(s.mode==='pgm'&&s.user.profileMode==='ceo'&&s.user.canTestPgm)||(s.mode==='standard'&&cap?.testInstitution===true)
    if(this.productivityEnabled&&testMode&&s.testProductivity){
      const result=await s.testProductivity.execute({action,month,...payload})
      this.assertSession(s)
      return result
    }
    if(testMode)throw unauthorized('Produtividade de teste indisponível.')
    if(['drive-status','drive-start','drive-complete','drive-check','drive-disconnect'].includes(action)){
      if(!this.productivityEnabled||s.mode!=='standard')throw unauthorized('Drive institucional indisponível.')
      const r=await this.requestProductivity(s.token,{action,...payload})
      this.assertSession(s)
      return r
    }
    if(!this.productivityEnabled||s.mode!=='standard'||!cap||
       !['list','save','remove','import','close','suggest','capture','institution'].includes(action)||
       (action==='institution'?!cap.institutionReports:!cap.canAccessCabinet))throw unauthorized('Produtividade indisponível.')
    const result=await this.requestProductivity(s.token,{action,month,...payload,scopeVersion:cap.scopeVersion})
    this.assertSession(s)
    if(s.user.productivity?.scopeVersion!==cap.scopeVersion)throw unauthorized('Lotação alterada.')
    return result
  }
  async signOut() { const s=this.session; this.session=null; this.clearSavedSession(); if (s) await this.request('/auth/v1/logout?scope=local',{token:s.token,method:'POST'}) }
  async switchProfile(mode) {
    const s=this.requireSession()
    if (!['ceo','pgm'].includes(mode)||s.user.profileMode!=='ceo'||!s.user.canTestPgm) throw new Error('Subperfil não autorizado.')
    if (mode==='pgm') {
      const rows=await this.request('/rest/v1/sispro_test_pgm_workspaces?select=user_id,active&user_id=eq.'+encodeURIComponent(s.uid),{token:s.token})
      this.assertSession(s)
      if (!rows?.some(g=>g.user_id===s.uid&&g.active===true)) throw unauthorized('Subperfil PGM revogado.')
    }
    this.assertSession(s)
    this.session={...s,mode,testProductivity:mode==='pgm'&&this.productivityEnabled?createTestProductivity():null}
    this.saveSession()
    return mode==='ceo'?s.user:this.pgmUser(s.user,this.session.testProductivity)
  }
  workspaceTable(s) { return s.mode==='pgm'?'sispro_test_pgm_workspaces':'sispro_workspaces' }
  async read() {
    const s=this.requireSession()
    if(s.mode!=='pgm'){
      const result=await this.request('/rest/v1/rpc/sispro_read_workspace',{token:s.token,method:'POST',body:{}})
      this.assertSession(s)
      return {data:result.data,original:JSON.parse(JSON.stringify(result.data)),revision:result.revision,levels:result.levels,session:s}
    }
    const rows=await this.request('/rest/v1/'+this.workspaceTable(s)+'?select=data,revision&user_id=eq.'+encodeURIComponent(s.uid),{token:s.token})
    this.assertSession(s)
    if (s.mode==='pgm'&&!rows?.length) throw new Error('Subperfil PGM revogado.')
    return { data:rows[0]?.data ?? {}, revision:rows[0]?.revision ?? null, session:s }
  }
  async write(state, data) {
    const s=state.session; this.assertSession(s)
    if(s.mode!=='pgm'){
      const changes=Object.fromEntries(Object.entries(data).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(state.original?.[k])))
      if(Object.keys(changes).length)await this.request('/rest/v1/rpc/sispro_write_workspace',{token:s.token,method:'POST',body:{expected_revision:state.revision,changes}})
      this.assertSession(s);return
    }
    const initial=state.revision===null
    if (s.mode==='pgm'&&initial) throw new Error('Subperfil PGM não autorizado.')
    const body=initial?{user_id:s.uid,data,revision:1}:{data,revision:state.revision+1}
    const path='/rest/v1/'+this.workspaceTable(s)+(initial?'':'?user_id=eq.'+encodeURIComponent(s.uid)+'&revision=eq.'+state.revision)
    const rows=await this.request(path,{token:s.token,method:initial?'POST':'PATCH',body,prefer:'return=representation'})
    this.assertSession(s)
    if (!Array.isArray(rows)||rows.length!==1) throw new Error('Conflito de gravação ou acesso negado. Recarregue e tente novamente.')
  }
  async judicialGrants(member,action,entry={}) {
    const s=this.requireSession()
    if(s.mode!=='ceo')throw Error('Acesso administrativo não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_judicial_grants',{token:s.token,method:'POST',body:{member_arg:member,action_arg:action,entry_arg:entry}})
    this.assertSession(s);return result
  }
  async communication(operation,entry={}) {
    const s=this.requireSession()
    if((s.mode!=='standard'&&!(s.mode==='pgm'&&s.user.profileMode==='ceo'&&s.user.canTestPgm))||!['access','list','assign','receive','return','register','triage','triage-roster'].includes(operation))throw Error('Acesso a comunicações não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_communication_v2',{token:s.token,method:'POST',body:{operation,entry,mode_arg:s.mode}})
    this.assertSession(s);return result
  }
  async professionalProfile(action,entry={}) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode))throw new Error('Perfil profissional não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_professional_profile',{token:s.token,method:'POST',body:{mode_arg:s.mode,action_arg:action,entry_arg:entry}})
    this.assertSession(s)
    if(!result||typeof result.contextKey!=='string'||!result.profile||typeof result.profile!=='object'||Array.isArray(result.profile)||result.operationsEnabled!==false)throw Error('Resposta inválida do perfil profissional.')
    return result
  }
  async minutaLibrary(action,entry={}) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode))throw new Error('Acesso à biblioteca não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_minuta_library',{token:s.token,method:'POST',body:{mode_arg:s.mode,action_arg:action,entry_arg:entry}})
    this.assertSession(s);return result
  }
  async savePermissions(changes) {
    const s=this.requireSession()
    if(s.mode!=='ceo') throw new Error('Acesso administrativo não autorizado.')
    if(!Array.isArray(changes)||!changes.length||changes.length>500||changes.some(p=>!p.role_id||!p.mechanic_id||!Number.isInteger(p.access_level)||p.access_level<0||p.access_level>3)) throw new Error('Permissões inválidas.')
    const body=changes.map(({role_id,mechanic_id,access_level})=>({role_id,mechanic_id,access_level}))
    const rows=await this.request('/rest/v1/sispro_permissions?on_conflict=role_id,mechanic_id',{token:s.token,method:'POST',body,prefer:'resolution=merge-duplicates,return=representation,missing=default'})
    this.assertSession(s)
    if(!Array.isArray(rows)||rows.length!==body.length) throw new Error('Não foi possível confirmar todas as permissões gravadas. Atualize a página.')
    return rows
  }
  async driveRequest(body) {
    const s=this.requireSession()
    if(s.mode!=='pgm'||!s.user.canTestPgm)throw new Error('Acesso restrito ao PGM de teste.')
    const r=await this.request('/functions/v1/sispro-drive-test',{token:s.token,method:'POST',body,timeout:120000})
    this.assertSession(s)
    return r
  }
  async adminTable(table, row, id) {
    const s=this.requireSession()
    const allowed=['institutions','roles','sectors','cabinets','members','mechanics','permissions','institution_mechanics']
    if(s.mode!=='ceo'||!allowed.includes(table)) throw new Error('Acesso administrativo não autorizado.')
    const path='/rest/v1/sispro_'+table+(row?(id?'?id=eq.'+encodeURIComponent(id):''):'?select=*')
    const rows=await this.request(path,{token:s.token,method:row?(id?'PATCH':'POST'):'GET',body:row,prefer:row?'return=representation':undefined})
    this.assertSession(s)
    if(row&&rows?.length!==1) throw new Error('Gravação não autorizada.')
    return rows
  }
  async refreshAccess() {
    const s=this.requireSession()
    const profiles=await this.request('/rest/v1/sispro_profiles?select=user_id,active,role,platform_role&user_id=eq.'+encodeURIComponent(s.uid),{token:s.token})
    this.assertSession(s)
    const p=profiles?.[0]
    if(!p?.active||(s.user.profileMode==='ceo'&&(p.role!=='admin'||p.platform_role!=='ceo'))) {const e=new Error('Sessão revogada.');e.status=403;throw e}
    if(s.mode==='pgm'){
      const rows=await this.request('/rest/v1/sispro_test_pgm_workspaces?select=user_id,active&user_id=eq.'+encodeURIComponent(s.uid),{token:s.token})
      this.assertSession(s)
      if(!rows?.some(r=>r.active&&r.user_id===s.uid)){const e=new Error('Subperfil revogado.');e.status=403;throw e}
      return null
    }
    if(s.mode==='ceo')return null
    const result=await this.request('/rest/v1/rpc/sispro_read_workspace',{token:s.token,method:'POST',body:{}})
    this.assertSession(s)
    const levels=result.levels||{}
    let productivityDenied=false
    const productivity=await this.readProductivityCapability(s.token,()=>{productivityDenied=true})
    this.assertSession(s)
    const productivityMenu=Boolean(this.productivityEnabled&&!productivityDenied&&(productivity||s.user.productivityMenu))
    if(JSON.stringify(levels)===JSON.stringify(s.user.levels)&&JSON.stringify(productivity)===JSON.stringify(s.user.productivity??null)&&productivityMenu===Boolean(s.user.productivityMenu))return null
    if(productivity?.testInstitution!==true)s.testProductivity=null
    else if(!s.testProductivity||productivity.scopeVersion!==s.user.productivity?.scopeVersion)
      s.testProductivity=createTestProductivity(productivity)
    s.user={...s.user,levels,productivity,productivityMenu}
    return s.user
  }
  async changePassword(currentPassword,newPassword) {
    const s=this.requireSession()
    if(typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128||newPassword===currentPassword) throw new Error('Escolha uma nova senha de 12 a 128 caracteres.')
    const verified=await this.request('/auth/v1/token?grant_type=password',{method:'POST',body:{email:s.user.email,password:currentPassword}})
    if(verified?.user?.id!==s.uid||!verified.access_token) throw new Error('Não foi possível confirmar a identidade.')
    try {
      this.assertSession(s)
      await this.request('/auth/v1/user',{token:verified.access_token,method:'PUT',body:{password:newPassword}})
    } finally {
      this.session=null
      this.clearSavedSession()
      await this.request('/auth/v1/logout?scope=global',{token:verified.access_token,method:'POST'}).catch(()=>{})
    }
  }
  async manageAccount(body) {
    const s=this.requireSession()
    if(s.mode!=='ceo') throw new Error('Acesso administrativo não autorizado.')
    const result=await this.request('/functions/v1/sispro-ceo-accounts',{token:s.token,method:'POST',body})
    this.assertSession(s); return result
  }
  async listProfiles() {
    const s=this.requireSession()
    if(s.mode==='pgm') throw new Error('A gestão de contas institucionais ainda não está habilitada no teste PGM.')
    const rows=await this.request('/rest/v1/sispro_profiles?select=user_id,display_name,role,active,platform_role&order=display_name',{token:s.token})
    this.assertSession(s); return rows
  }
}
