// Lab browser adapter: same UI, no access token, no local/session storage.
const denied=()=>Object.assign(new Error('Operação não autorizada.'),{status:403})
export class LabClient {
 constructor({fetcher=(...a)=>globalThis.fetch(...a)}={}){this.fetcher=fetcher;this.session=null;this.tail=Promise.resolve()}
 get configured(){return true}
 async request(op,body={}){
  const r=await this.fetcher('/api/lab/'+op,{method:'POST',headers:{'Content-Type':'application/json','X-Sispro-Lab':'1'},body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(op==='drive-read'?120000:30000)})
  if(!r.ok){const e=new Error(r.status===401||r.status===403?'Acesso não autorizado ou sessão expirada.':r.status===429?'Muitas tentativas. Tente novamente mais tarde.':'Não foi possível concluir a operação no servidor.');e.status=r.status;throw e}
  return r.json()
 }
 serial(fn){const p=this.tail.then(fn,fn);this.tail=p.catch(()=>{});return p}
 accept(r){if(!r?.user?.uid||!Number.isFinite(r.expires)||r.expires<=Date.now())throw denied();this.session={user:r.user,expires:r.expires};return r.user}
 signIn(email,password){return this.serial(async()=>{this.session=null;return this.accept(await this.request('login',{email,password}))})}
 restoreSession(){return this.serial(async()=>{try{return this.accept(await this.request('session'))}catch(e){this.session=null;if([401,403].includes(e.status))return null;throw e}})}
 switchProfile(mode){return this.serial(async()=>this.accept(await this.request('profile',{mode})))}
 refreshAccess(){return this.serial(async()=>{if(!this.session)throw denied();const r=await this.request('session');if(r.user.uid!==this.session.user.uid||r.user.profileMode!==this.session.user.profileMode)throw denied();if(JSON.stringify(r.user)===JSON.stringify(this.session.user))return null;this.session.user=r.user;return r.user})}
 signOut(){this.session=null;return this.serial(async()=>{try{await this.request('logout')}catch(e){if(e.status!==401)throw e}finally{this.session=null}})}
 clearSavedSession(){this.signOut().catch(()=>{})}
 async read(){const s=this.session;if(!s)throw denied();const r=await this.request('workspace');if(this.session!==s)throw denied();return {...r,original:structuredClone(r.data),session:s}}
 async write(state,data){const s=this.session;if(!s||state?.session!==s)throw denied();const changes=Object.fromEntries(Object.entries(data).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(state.original?.[k])));if(!Object.keys(changes).length)return;await this.request('workspace-copy',{expected:state.revision,changes});if(this.session!==s)throw denied()}
 async minutaLibrary(action,entry={}){if(action!=='list'||Object.keys(entry).length)throw denied();return this.request('library-list')}
 async adminTable(){throw denied()}
 async listProfiles(){throw denied()}
 async manageAccount(){throw denied()}
 async savePermissions(){throw denied()}
 async driveRequest(body){if(!['status','files-list','files-search','files-read','files-read-block'].includes(body?.action))throw denied();const s=this.session;if(!s)throw denied();const result=await this.request('drive-read',body);if(this.session!==s)throw denied();return result}
 async searchJurisprudencia(){throw denied()}
 async changePassword(){throw denied()}
}
