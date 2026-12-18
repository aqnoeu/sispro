import { useCallback, useEffect, useState } from 'react'
import { AuthContext } from './auth-context'
import { setDemoMode, initializePreview, configureCloud } from '../services/local/database'
import { ComunicacoesPage } from '../features/comunicacoes/ComunicacoesPage'
import { isCloud, isPreview, createPreviewData } from '../data/preview'
import { CloudClient } from '../services/cloud/client.js'
function tabStorage(){try{return globalThis.sessionStorage}catch{return null}}
const cloud = isCloud ? new CloudClient({url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,storage:tabStorage(),productivityEnabled:import.meta.env.VITE_PRODUCTIVITY_ENABLED==='approved',mfaEnabled:import.meta.env.VITE_MFA_POLICY_ENABLED==='approved'}) : null
const headerProcessSearch=cloud&&import.meta.env.VITE_HEADER_PROCESS_SEARCH==='approved'?
 digits=>cloud.headerProcessSearch(digits):undefined
const mniCase=cloud&&import.meta.env.VITE_MNI_AUTOS_ENABLED==='approved'?
 number=>cloud.mniCase(number):undefined
const readMniPdf=mniCase?(...args)=>cloud.readMniPdf(...args):undefined
let restoring=null
function restoreOnce(){if(!restoring)restoring=cloud.restoreSession().finally(()=>{restoring=null});return restoring}
if (cloud) configureCloud(cloud)
const processHistory=cloud&&import.meta.env.VITE_PROCESS_HISTORY_ENABLED==='approved'?
 (...args)=>cloud.processHistory(...args):undefined
if (isPreview) initializePreview(createPreviewData())

const localUser = Object.freeze({ uid: 'sipro-local', displayName: 'Usuário local', role: 'Procurador', workspace: 'Procuradoria', sectorId: 'local', sectorName: 'Procuradoria', sectorSigla: 'PGM', isAdmin: false })
const demoUser = Object.freeze({ ...localUser, uid: 'sipro-demo-user', email: 'usuario@sipro.local', displayName: 'Usuário de demonstração', workspace: 'Setor de demonstração', sectorId: 'demo', sectorName: 'Setor de demonstração', sectorSigla: 'DEMO', isDemo: true })
const demoAdmin = Object.freeze({ ...localUser, uid: 'sipro-demo-admin', email: 'admin@sipro.local', displayName: 'Administrador de demonstração', role: 'Administrador', workspace: 'Administração da Procuradoria', sectorId: 'pgm', sectorName: 'PGM', isAdmin: true, isDemo: true })

export function AuthProvider({ children, fixture }) {
  const [mfaPending,setMfaPending]=useState(null)
  const [currentUser, setCurrentUser] = useState(()=>fixture?.user('distribuidor')??null)
  // Menus describe available tools; the database decides which institutional records and actions the session can access.
  const allowed=isCloud&&import.meta.env.VITE_COMMUNICATIONS_ENABLED==='true'&&
    (currentUser?.profileMode==='standard'||(currentUser?.profileMode==='pgm'&&currentUser?.isTestPgm===true))
  const serverCommunication=useCallback((op,entry)=>cloud.communication(op,entry),[])
  const productionRequest=useCallback(body=>cloud.productivity(body),[])
  const [authReady,setAuthReady]=useState(!cloud),[restoreError,setRestoreError]=useState(''),[restoreAttempt,setRestoreAttempt]=useState(0)
  useEffect(()=>{if(!cloud)return;let live=true;restoreOnce().then(user=>{if(live){setCurrentUser(user);setAuthReady(true);setRestoreError('')}}).catch(()=>{if(live)setRestoreError('Não foi possível verificar sua sessão. Confira a conexão e tente novamente.')});return()=>{live=false}},[restoreAttempt])
  function retryRestore(){setRestoreError('');setRestoreAttempt(n=>n+1)}
  function discardRestore(){cloud?.clearSavedSession();setRestoreError('');setAuthReady(true)}
  useEffect(() => {
    if (!cloud || !currentUser) return
    const timer=setTimeout(() => { cloud.signOut().catch(()=>{}); setCurrentUser(null) }, Math.max(0,cloud.session.expires-Date.now()))
    let running=false,stopped=false
    const refresh=async()=>{if(running||stopped)return;running=true;const session=cloud.session;try{const user=await cloud.refreshAccess();if(!stopped&&cloud.session===session&&user)setCurrentUser(user)}catch(e){if(!stopped&&cloud.session===session&&(e.status===401||e.status===403)){cloud.signOut().catch(()=>{});setCurrentUser(null)}}finally{running=false}}
    const interval=setInterval(refresh,30000)
    return () => {stopped=true;clearTimeout(timer);clearInterval(interval)}
  }, [currentUser])
  async function signIn(email,password) { if (!cloud) throw new Error('Login web indisponível.'); const user=await cloud.signIn(email,password);setMfaPending(cloud.pendingMfa?.view??null);setCurrentUser(user);return Boolean(user) }
  async function beginMfa(){const view=await cloud.startMfaStepUp();setMfaPending(view);setCurrentUser(null)}
  async function finishMfa(code,factorId){try{const user=await cloud.verifyMfa(code,factorId);setMfaPending(null);setCurrentUser(user)}catch(e){setMfaPending(cloud.pendingMfa?.view??null);throw e}}
  async function cancelMfa(){setMfaPending(null);await cloud.cancelMfa()}
  async function switchProfile(mode) { if (!cloud) throw new Error('Subperfil indisponível.'); const user=await cloud.switchProfile(mode); setCurrentUser(user) }
  function enter(mode) {
    if(fixture){const user=fixture.user(mode);if(user)setCurrentUser(user);return}
    if (isCloud) return
    const user = { local: localUser, user: demoUser, admin: demoAdmin }[mode]
    if (!user || (isPreview && mode === 'local')) return
    setDemoMode(Boolean(user.isDemo))
    setCurrentUser(user)
  }
  function signOut() {
    if (cloud) cloud.signOut().catch(()=>{})
    setMfaPending(null);setCurrentUser(null)
  }
  return <AuthContext.Provider value={{ currentUser, mniCase, readMniPdf, processHistory, headerProcessSearch, CommunicationsPage:fixture?.page||(allowed?ComunicacoesPage:null), communicationService:fixture?.service||(allowed?serverCommunication:null), communicationProfiles:fixture?.profiles, authReady, restoreError, retryRestore, discardRestore, isLocalEnabled: !isCloud, cloudReady:cloud?.configured ?? false,mfaEnabled:cloud?.mfaEnabled??false,mfaPending,beginMfa,finishMfa,cancelMfa,mfaPolicy:(...args)=>cloud.mfaPolicy(...args), enter, signIn, signOut, switchProfile, changePassword:async(...args)=>{try{await cloud.changePassword(...args)}finally{if(!cloud.session)setCurrentUser(null)}}, manageAccount:(body)=>cloud.manageAccount(body), judicialGrants:(...args)=>cloud.judicialGrants(...args), adminTable:(...args)=>cloud.adminTable(...args), driveRequest:(body)=>cloud.driveRequest(body), productivityRequest:cloud?productionRequest:undefined, searchJurisprudencia:(params)=>cloud.searchJurisprudencia(params), savePermissions:(changes)=>cloud.savePermissions(changes), listProfiles:()=>cloud.listProfiles() }}>{children}</AuthContext.Provider>
}
