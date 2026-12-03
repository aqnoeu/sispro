// Lab browser adapter: same UI, no access token, no local/session storage.
const BLOCK=256*1024
const to64=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)}
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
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
 async minutaLibrary(action,entry={}){const s=this.session;if(!s||!['list','save','delete'].includes(action)||action==='list'&&Object.keys(entry).length)throw denied();const r=await this.request(action==='list'?'library-list':'library-copy',action==='list'?{}:{action,entry});if(this.session!==s)throw denied();return r}
 async productivity(body){
  const s=this.session;if(!s?.user?.productivityFixture)throw denied();
  const r=await this.request('productivity',body);if(this.session!==s)throw denied();return r
 }
 async adminTable(){throw denied()}
 async listProfiles(){throw denied()}
 async manageAccount(){throw denied()}
 async savePermissions(){throw denied()}
 async driveRequest(b){
  const s=this.session;if(!s||!b)throw denied();const call=async(op,body)=>{if(this.session!==s)throw denied();const r=await this.request(op,body);if(this.session!==s)throw denied();return r}
  const priv=b=>call('private-file',b),official=b=>call('drive-read',b),p=b.processId;
  if(b.action==='autos-status')return priv({action:'status'});
  if(b.action==='status')return s.user.profileMode==='pgm'?official(b):{configured:false,connected:false,busy:false,account:''}
  if(b.action==='files-list'||b.action==='files-search'){
   const rows=await priv({action:'list',processId:p}),local=b.action==='files-list'?rows:rows.filter(r=>r.name.toLowerCase().includes(String(b.term||'').toLowerCase()));
   if(s.user.profileMode!=='pgm')return local;
   const capability=await priv({action:'status'});if(!capability.driveAvailable)return local;const status=await official({action:'status'});if(!status.connected)return local;return [...await official(b),...local]
  }
  if(b.action==='files-upload'||b.action==='files-upload-start'){
   const data=b.action==='files-upload'?from64(b.data):null;
   let r=await priv({action:'start',processId:p,name:b.name,total:data?data.length:b.total,versionOf:String(b.versionOf||'').startsWith('private:')?b.versionOf:''});
   if(!data)return r;const handle=r.handle;
   for(let i=0;i<data.length;i+=BLOCK)r=await priv({action:'chunk',processId:p,handle,offset:i,data:to64(data.subarray(i,i+BLOCK))});
   return r.file
  }
  if(b.action==='files-upload-status')return priv({action:'status',processId:p,handle:b.handle});
  if(b.action==='files-upload-chunk'){
   const data=from64(b.data);let r;
   for(let i=0;i<data.length;i+=BLOCK)r=await priv({action:'chunk',processId:p,handle:b.handle,offset:b.offset+i,data:to64(data.subarray(i,i+BLOCK))});return r
  }
  if(['files-read','files-read-block'].includes(b.action)){
   if(!String(b.fileId||'').startsWith('private:'))return official(b);
   const chunks=[];let total,offset=b.offset||0,initial=offset,limit=b.action==='files-read'?5*1024*1024:2*1024*1024;
   do{const r=await priv({action:'read',processId:p,fileId:b.fileId,offset}),part=from64(r.data);if(!part.length||r.next!==offset+part.length||r.next>r.total||total!==undefined&&r.total!==total)throw denied();total=r.total;if(b.action==='files-read'&&total>limit)throw denied();chunks.push(part);offset=r.next}while(offset<total&&offset-initial<limit);
   const bytes=new Uint8Array(offset-initial);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length}return {data:to64(bytes),total,next:offset}
  }
  throw denied()
 }
 async searchJurisprudencia(){throw denied()}
 async changePassword(){throw denied()}
}
