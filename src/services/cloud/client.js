import {formatCase} from '../../utils/mniCaseView.mjs'
// Supabase Auth and Data API. Per-tab access-token restoration, never passwords or refresh tokens.
import { parseHeaderSearchResult } from '../../utils/headerProcessSearch.mjs'
import {readMfaStatus,prepareMfa,verifyMfa,discardMfa} from './mfa.mjs'
const unauthorized=message=>Object.assign(new Error(message),{status:403})
export class CloudClient {
  constructor({ url, key, fetcher = (...args) => globalThis.fetch(...args), storage = null, productivityEnabled = false, mfaEnabled = false }) {
    this.url = String(url || '').replace(/\/$/, '')
    this.key = String(key || '')
    this.fetcher = (...args) => fetcher(...args)
    this.session = null
    this.mfaEnabled=mfaEnabled
    this.pendingMfa=null
    this.storage=storage
    this.productivityEnabled=productivityEnabled
    this.storageKey='sispro-web-session-v1:'+this.url
  }
  clearSavedSession(){try{this.storage?.removeItem(this.storageKey)}catch{/* storage blocked */}}
  saveSession(){const s=this.session;if(!s)return;try{this.storage?.setItem(this.storageKey,JSON.stringify({token:s.token,uid:s.uid,expires:s.expires,mode:s.mode}))}catch{/* storage blocked; session remains in memory */}}
  async restoreSession(){
    if(this.session)return this.session.mode==='pgm'?this.pgmUser(this.session):this.session.user
    let saved;try{saved=JSON.parse(this.storage?.getItem(this.storageKey)||'null')}catch{this.clearSavedSession();return null}
    if(!saved)return null
    if(typeof saved.token!=='string'||!saved.token||typeof saved.uid!=='string'||!Number.isFinite(saved.expires)||saved.expires<=Date.now()){this.clearSavedSession();return null}
    try {
      const authUser=await this.request('/auth/v1/user',{token:saved.token})
      if(authUser?.id!==saved.uid||authUser.is_anonymous)throw unauthorized('Sessão não autorizada.')
      if(this.mfaEnabled){
        const status=await readMfaStatus(this,saved.token)
        // Start MFA only after a fresh sign-in. Restoring an old tab must not enroll a factor.
        if(status.required&&!status.aal2)throw unauthorized('Entre novamente para confirmar sua identidade.')
      }
      const user=await this.authorizeSession({token:saved.token,uid:authUser.id,expires:saved.expires},authUser)
      if(saved.mode==='pgm'&&user.canTestPgm)return await this.switchProfile('pgm')
      return user
    }catch(e){
      this.session=null
      if(e.status===401||e.status===403){this.clearSavedSession();return null}
      throw e
    }
  }
  pgmUser(session){
    const {user,institutional,pgmProductivity}=session
    const {institutionName,institutionId,roleName,cabinetId,acronym,levels}=institutional
    return {...user,productivityMenu:this.productivityEnabled,productivity:pgmProductivity??null,
      role:roleName,isAdmin:false,workspace:institutionName+' · '+roleName,
      sectorId:cabinetId??institutionId,sectorName:institutionName,sectorSigla:acronym,
      profileMode:'pgm',levels,isTestPgm:true}
  }
  async operationalContext(session){
    const c=await this.request('/rest/v1/rpc/sispro_institutional_context',{
      token:session.token,method:'POST',body:{target_mode:'pgm'}})
    if(!c||typeof c.institutionId!=='string'||!c.institutionId||typeof c.institutionName!=='string'||
      typeof c.roleName!=='string'||typeof c.acronym!=='string'||!c.levels||typeof c.levels!=='object'||
      Array.isArray(c.levels))throw unauthorized('Vínculo institucional não autorizado.')
    return c
  }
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
    await discardMfa(this)
    this.session = null
    this.clearSavedSession()
    const auth = await this.request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })
    if (!auth?.access_token || !auth?.user?.id || !Number.isFinite(auth.expires_in) || auth.expires_in <= 0) throw new Error('Sessão inválida.')
    const s = { token: auth.access_token, uid: auth.user.id, expires: Date.now() + auth.expires_in * 1000 }
    try{if(this.mfaEnabled){const status=await readMfaStatus(this,s.token);if(status.required&&!status.aal2){await prepareMfa(this,s);return null}}return await this.authorizeSession(s,auth.user)}catch(e){try{await this.request('/auth/v1/logout?scope=local',{token:s.token,method:'POST'})}catch{/* session discarded */}throw e}
  }
  async startMfaStepUp(){
    const s=this.requireSession()
    if(!this.mfaEnabled||s.mode!=='ceo')throw unauthorized('Acesso não autorizado.')
    await prepareMfa(this,s)
    this.assertSession(s)
    this.session=null;this.clearSavedSession()
    return this.pendingMfa.view
  }
  async verifyMfa(code,factorId){return verifyMfa(this,code,factorId)}
  async cancelMfa(){await discardMfa(this)}
  async mfaPolicy(action='list',scope=null,required=null){
    const s=this.requireSession()
    if(!this.mfaEnabled||s.mode!=='ceo')throw unauthorized('Acesso não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_mfa_policy',{token:s.token,method:'POST',body:{action_arg:action,scope_arg:scope,required_arg:required}})
    this.assertSession(s);return result
  }
  async authorizeSession(s,authUser){
      const rows = await this.request('/rest/v1/sispro_profiles?select=user_id,display_name,role,active,platform_role&user_id=eq.' + encodeURIComponent(s.uid), { token:s.token })
      const p = rows?.[0]
      if (!p || p.user_id !== s.uid || !p.active || !['user','admin'].includes(p.role)) throw unauthorized('Conta sem autorização no CIP.')
      const ceo=p.role==='admin'&&p.platform_role==='ceo'
      const grants=ceo?await this.request('/rest/v1/sispro_test_pgm_workspaces?select=user_id,active&user_id=eq.'+encodeURIComponent(s.uid),{token:s.token}):[]
      const canTestPgm=grants?.some(g=>g.user_id===s.uid&&g.active===true)===true
      const user={uid:s.uid,email:authUser.email,displayName:p.display_name,isAdmin:p.role==='admin',role:ceo?'CEO':p.role==='admin'?'Administrador':'Usuário',workspace:ceo?'CIP · CEO':'CIP Web',sectorId:'web',sectorName:ceo?'CIP':'Ambiente individual',sectorSigla:'WEB',isCloud:true,profileMode:ceo?'ceo':'standard',canTestPgm}
      if(!ceo){
        user.productivityMenu=this.productivityEnabled
        const access=await this.request('/rest/v1/rpc/sispro_read_workspace',{token:s.token,method:'POST',body:{}})
        user.levels=access.levels||{}
        // Optional on older deployments; the server remains the authority for permissions.
        const office=await this.request('/rest/v1/rpc/sispro_office_identity_v1',{token:s.token,method:'POST',body:{}}).catch(()=>null)
        if(typeof office?.name==='string'&&['Titular do escritório','Assessor','Estagiário'].includes(office.role)){
          user.role=office.role;user.workspace=office.name+' · '+office.role;user.sectorName=office.name;user.sectorSigla='ESC'
        }
        const productivity=await this.readProductivityCapability(s.token,()=>{user.productivityMenu=false})
        if(productivity)user.productivity=productivity
      }
      if(s.expires<=Date.now())throw unauthorized('Sessão expirada.')
      this.session={...s,user,mode:user.profileMode}
      this.saveSession()
      return user
  }
  requireSession() { const s=this.session; if (!s || s.expires <= Date.now()) throw new Error('Sessão expirada. Entre novamente.'); return s }
  assertSession(s) { if (this.requireSession() !== s) throw new Error('Sessão encerrada.') }
  async searchJurisprudencia(params){
    const s=this.requireSession()
    const response=await this.fetcher('/api/jurisprudencia',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify(params),credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)})
    this.assertSession(s)
    let payload;try{payload=await response.json()}catch{throw Error('O serviço de jurisprudência do CIP não retornou JSON (HTTP '+response.status+').')}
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
  async readProductivityCapability(token,onDenied,mode='standard'){
    if(!this.productivityEnabled)return null
    try{
      const cap=await this.requestProductivity(token,{action:'capability',...(mode==='pgm'?{mode}:{} )})
      if(cap?.available===true&&typeof cap.scopeVersion==='string'&&cap.scopeVersion.length<=260&&
         typeof cap.canAccessCabinet==='boolean'&&typeof cap.institutionReports==='boolean')return cap
    }catch(error){if(error.status===403||error.status===401)onDenied?.()}
    return null
  }
  async productivity({action,month,mode:ignoredMode,...payload}={}){
    const s=this.requireSession()
    const pgm=s.mode==='pgm'&&s.user.profileMode==='ceo'&&s.user.canTestPgm&&s.institutional
    const cap=pgm?s.pgmProductivity:s.user.productivity
    if(!this.productivityEnabled||(!pgm&&s.mode!=='standard'))throw unauthorized('Produtividade indisponível.')
    if(['drive-status','drive-start','drive-complete','drive-check','drive-disconnect'].includes(action)){
      if(pgm){
        if(!['PGM','Procurador-Geral'].includes(s.institutional.roleName))throw unauthorized('A coordenação da procuradoria gerencia o Drive.')
        const r=await this.driveRequest({...payload,action:action.slice(6)})
        if(action!=='drive-check')return r
        return this.driveRequest({action:'status'})
      }
      const r=await this.requestProductivity(s.token,{action,...payload})
      this.assertSession(s)
      return r
    }
    if(!cap||!['list','save','remove','import','close','suggest','capture','institution'].includes(action)||
       (action==='institution'?!cap.institutionReports:!cap.canAccessCabinet))throw unauthorized('Produtividade indisponível.')
    const result=await this.requestProductivity(s.token,{action,month,...payload,scopeVersion:cap.scopeVersion,...(pgm?{mode:'pgm'}:{})})
    this.assertSession(s)
    if((pgm?s.pgmProductivity:s.user.productivity)?.scopeVersion!==cap.scopeVersion)throw unauthorized('Lotação alterada.')
    return result
  }
  async signOut() { await discardMfa(this); const s=this.session; this.session=null; this.clearSavedSession(); if (s) await this.request('/auth/v1/logout?scope=local',{token:s.token,method:'POST'}) }
  async switchProfile(mode) {
    const s=this.requireSession()
    if (!['ceo','pgm'].includes(mode)||s.user.profileMode!=='ceo'||!s.user.canTestPgm) throw new Error('Subperfil não autorizado.')
    const institutional=mode==='pgm'?await this.operationalContext(s):null
    const pgmProductivity=mode==='pgm'?await this.readProductivityCapability(s.token,null,'pgm'):null
    this.assertSession(s)
    this.session={...s,mode,institutional,pgmProductivity}
    this.saveSession()
    return mode==='ceo'?s.user:this.pgmUser(this.session)
  }
  async read() {
    const s=this.requireSession()
    const rpc=s.mode==='pgm'?'sispro_pgm_read_workspace':'sispro_read_workspace'
    const result=await this.request('/rest/v1/rpc/'+rpc,{token:s.token,method:'POST',body:{}})
    this.assertSession(s)
    return {data:result.data,original:JSON.parse(JSON.stringify(result.data)),revision:result.revision,levels:result.levels,session:s}
  }
  async write(state, data) {
    const s=state.session; this.assertSession(s)
    const changes=Object.fromEntries(Object.entries(data).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(state.original?.[key])))
    const rpc=s.mode==='pgm'?'sispro_pgm_write_workspace':'sispro_write_workspace'
    if(Object.keys(changes).length)await this.request('/rest/v1/rpc/'+rpc,{token:s.token,method:'POST',body:{expected_revision:state.revision,changes}})
    this.assertSession(s)
  }
  async headerProcessSearch(digits) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode)||!/^\d{20}$/.test(digits))throw Error('Busca indisponível.')
    const result=await this.request('/rest/v1/rpc/sispro_header_process_search',{token:s.token,method:'POST',
      body:{mode_arg:s.mode,digits_arg:digits}})
    this.assertSession(s)
    const parsed=parseHeaderSearchResult(result,digits)
    if(parsed?.kind==='full'||import.meta.env?.VITE_MNI_AUTOS_ENABLED!=='approved')return parsed
    try{
      const c=await this.mniCase(digits)
      this.assertSession(s)
      if(c)return parseHeaderSearchResult({kind:'full',number:formatCase(digits),routeNumber:formatCase(digits),
       responsible:parsed?.responsible??null,party:null,caseClass:'Código CNJ '+c.classCode,caseValue:null},digits)
    }catch{this.assertSession(s)}
    return parsed
  }
  async processHistory(processId,operation,{opening=null,before=null,filter=null}={}) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode)||!['open','list'].includes(operation))throw Error('Histórico não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_process_history',{token:s.token,method:'POST',
      body:{mode_arg:s.mode,process_arg:processId,operation_arg:operation,opening_arg:opening,before_arg:before,filter_arg:filter}})
    this.assertSession(s)
    if(operation==='list'&&(!Array.isArray(result)||result.length>51||result.some(r=>typeof r?.id!=='string'||!/^\d+$/.test(r.id)||
      typeof r.name!=='string'||typeof r.action!=='string'||typeof r.date!=='string'||!Number.isFinite(Date.parse(r.date)))))throw Error('Histórico indisponível.')
    if(operation==='open'&&result?.recorded!==true)throw Error('Abertura não registrada.')
    return result
  }
  async judicialGrants(member,action,entry={}) {
    const s=this.requireSession()
    if(s.mode!=='ceo')throw Error('Acesso administrativo não autorizado.')
    const result=await this.request('/rest/v1/rpc/sispro_judicial_grants',{token:s.token,method:'POST',body:{member_arg:member,action_arg:action,entry_arg:entry}})
    this.assertSession(s);return result
  }
  async mniCatalog() {
    const s=this.requireSession(), rows=[]
    if(!['standard','pgm'].includes(s.mode))return {rows,uid:s.uid}
    let after=''
    for(let i=0;i<10;i++){
      const batch=await this.request('/rest/v1/rpc/sispro_mni_catalog_v1',{token:s.token,method:'POST',body:{mode_arg:s.mode,after_arg:after}})
      this.assertSession(s)
      if(!Array.isArray(batch)||batch.length>200||batch.some((b,k)=>!/^\d{20}$/.test(b.number)||b.number<=(batch[k-1]?.number??after)))throw Error('Catálogo MNI indisponível.')
      rows.push(...batch)
      if(batch.length<200)break
      after=batch.at(-1).number
    }
    return {rows,uid:s.uid}
  }
  async mniCase(number) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode)||!/^\d{20}$/.test(number))return null
    const r=await this.request('/rest/v1/rpc/sispro_mni_case_read_v1',{token:s.token,method:'POST',body:{mode_arg:s.mode,number_arg:number}})
    this.assertSession(s)
    return r?.number===number?r:null
  }
  async readMniPdf(number,fileId,size) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode)||!/^\d{20}$/.test(number)||!/^drive:[A-Za-z0-9_-]{1,150}$/.test(fileId)||
       !Number.isSafeInteger(size)||size<5||size>5*1024*1024)throw Error('Documento MNI indisponível.')
    const data=new Uint8Array(size)
    for(let offset=0;offset<size;){
      this.assertSession(s)
      const response=await this.fetcher('/api/mni-avisos',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},
       body:JSON.stringify({action:'pdf',mode:s.mode,number,fileId,offset}),cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10000)})
      this.assertSession(s)
      if(!response.ok)throw Error('Documento MNI indisponível.')
      const part=await response.json(),bytes=Uint8Array.from(atob(part.data),c=>c.charCodeAt(0))
      if(part.total!==size||!bytes.length||bytes.length>2*1024*1024||part.next!==offset+bytes.length||part.next>size)throw Error('Documento MNI incompleto.')
      data.set(bytes,offset);offset=part.next
    }
    return data
  }
  async communication(operation,entry={}) {
    const s=this.requireSession()
    if((s.mode!=='standard'&&!(s.mode==='pgm'&&s.user.profileMode==='ceo'&&s.user.canTestPgm))||!['access','list','assign','receive','return','register','triage','sync-mni','assign-mni','receive-mni'].includes(operation))throw Error('Acesso a comunicações não autorizado.')
    if(operation==='sync-mni'){
      const response=await this.fetcher('/api/mni-avisos',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:JSON.stringify({institution:entry.institution,mode:s.mode}),cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(53000)})
      this.assertSession(s)
      const result=await response.json()
      if(!response.ok)throw Error(result.error||'Não foi possível sincronizar os avisos.')
      return result
    }
    const result=operation==='assign-mni'||operation==='receive-mni'
      ? await this.request('/rest/v1/rpc/sispro_mni_notice_'+(operation==='assign-mni'?'assign':'receive')+'_v1',{token:s.token,method:'POST',body:{mode_arg:s.mode,entry_arg:entry}})
      : await this.request('/rest/v1/rpc/sispro_communication_v3',{token:s.token,method:'POST',body:{operation,entry,mode_arg:s.mode}})
    this.assertSession(s);return result
  }
  async searchDjen({from,to,page}) {
    const s=this.requireSession()
    if(!['standard','pgm'].includes(s.mode))throw Error('Consulta ao DJEN não autorizada.')
    const response=await this.fetcher('/api/djen',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},
     body:JSON.stringify({mode:s.mode,from,to,page}),cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(16500)})
    this.assertSession(s)
    const result=await response.json()
    if(!response.ok)throw Error(result?.error||'Não foi possível consultar o DJEN.')
    if(!Array.isArray(result?.rows)||result.rows.length>20||!Number.isSafeInteger(result.count)||result.page!==page||
      !/^[0-9]{1,12}[A-Z]?$/.test(result.oab)||!/^[A-Z]{2}$/.test(result.uf))throw Error('Resposta do DJEN indisponível.')
    return result
  }
  async mniConnection(action,entry={}) {
    const s=this.requireSession()
    if(s.mode!=='standard'||!['status','connect','revoke'].includes(action))throw Error('Conexão MNI não autorizada.')
    const body={action,mode:s.mode,court:'TJES',degree:entry.degree}
    if(action!=='status')body.revision=entry.revision
    if(action==='connect'){body.login=entry.login;body.password=entry.password}
    const response=await this.fetcher('/api/mni-conexao',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},
     body:JSON.stringify(body),cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(27000)})
    this.assertSession(s)
    const result=await response.json()
    if(!response.ok)throw Error(result.error||'Não foi possível acessar a conexão.')
    if(typeof result.connected!=='boolean'||(result.connected?(typeof result.revision!=='string'||typeof result.verifiedAt!=='string'):
     (result.revision!==null||result.verifiedAt!==null)))throw Error('Estado da conexão indisponível.')
    return result
  }
  async mniPollGrant(action,entry={}) {
    const s=this.requireSession()
    const {degree,owner,distributor,recipient,grant,revision}=entry
    if(s.mode!=='standard'||!['1','2'].includes(degree)||!['options','status','nominate','consent','revoke'].includes(action))
      throw Error('Autorização de avisos indisponível.')
    const body={action_arg:action,degree_arg:degree}
    if(action==='nominate')Object.assign(body,{owner_arg:owner,distributor_arg:distributor,recipient_arg:recipient,revision_arg:revision})
    if(action==='consent'||action==='revoke')Object.assign(body,{grant_arg:grant,revision_arg:revision})
    const result=await this.request('/rest/v1/rpc/sispro_mni_poll_grant_v1',{token:s.token,method:'POST',body})
    this.assertSession(s)
    return result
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
    const files=['files-list','files-search','files-upload','files-read','files-upload-start','files-upload-chunk','files-upload-status','files-read-block']
    const pgm=s.mode==='pgm'&&s.user.canTestPgm&&s.institutional
    const standard=s.mode==='standard'&&files.includes(body?.action)
    if(!pgm&&!standard)throw unauthorized('Acesso institucional ao Drive não autorizado.')
    const functionName=pgm?'sispro-drive-test':'sispro-drive-documentos'
    const r=await this.request('/functions/v1/'+functionName,{token:s.token,method:'POST',body,timeout:120000})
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
      const institutional=await this.operationalContext(s)
      const pgmProductivity=await this.readProductivityCapability(s.token,null,'pgm')
      this.assertSession(s)
      if(JSON.stringify(institutional)===JSON.stringify(s.institutional)&&JSON.stringify(pgmProductivity)===JSON.stringify(s.pgmProductivity))return null
      s.institutional=institutional;s.pgmProductivity=pgmProductivity
      return this.pgmUser(s)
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
