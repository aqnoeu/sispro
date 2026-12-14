import {lazy, Suspense} from 'react'
import { MinutaEditorPage } from '../pages/MinutaEditorPage'
import { MinutasPage } from '../pages/MinutasPage'
import { AutosPage } from '../pages/AutosPage'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/useAuth'
import { LoginPage } from '../pages/LoginPage'
import { AdminPreviewPage } from '../pages/AdminPreviewPage'
import { ProcessoDetailPage } from '../pages/ProcessoDetailPage'
import { AppShell } from '../components/layout/AppShell'
import { AgendaPage } from '../pages/AgendaPage'
import { DashboardPage } from '../pages/DashboardPage'
import { JurisprudenciaCadastroPage } from '../pages/JurisprudenciaCadastroPage'
import { JurisprudenciaDetailPage } from '../pages/JurisprudenciaDetailPage'
import { JurisprudenciaPage } from '../pages/JurisprudenciaPage'
import { SettingsPage } from '../pages/SettingsPage'
import { PerfilPage } from '../pages/PerfilPage'
import { PrazosBatchPage } from '../pages/PrazosBatchPage'
import { ProcessosPage } from '../pages/ProcessosPage'

const ProductivityPage=lazy(()=>import('../pages/ProductivityPage.jsx').then(module=>({default:module.ProductivityPage})))
export function AppRouter() {
  const location = useLocation()
  const {authReady,restoreError,retryRestore,discardRestore,CommunicationsPage,communicationProfiles}=useAuth()
  if(!authReady)return <main className="page-stack" style={{maxWidth:480,margin:'12vh auto',padding:20}}><section className="panel-card" aria-live="polite"><h2>Central Inteligente de Processos</h2><p>{restoreError||'Restaurando sua sessão…'}</p>{restoreError&&<div className="record-form__actions"><button className="primary-button" onClick={retryRestore}>Tentar novamente</button><button className="secondary-button" onClick={discardRestore}>Entrar novamente</button></div>}</section></main>

  return (
    <Routes location={location} key={location.pathname}>

      <Route path="/login" element={communicationProfiles?<FixtureLogin/>:<LoginPage />} />
      <Route path="/" element={<ProtectedRoute />}>
        <Route path="minutas/:prazoId/editor" element={<MinutaEditorPage />} />
        <Route path="prazos" element={<LegacyDeadlineRedirect />} />
        <Route path="prazos/lote" element={<Navigate to="/minutas/lote" replace />} />
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="perfil" element={<PerfilPage />} />
          <Route path="configuracoes" element={<SettingsPage />} />
          <Route path="jurisprudencia" element={<JurisprudenciaPage />} />
          <Route path="jurisprudencia/cadastro" element={<JurisprudenciaCadastroPage />} />
          <Route path="jurisprudencia/:tab/:documentId" element={<JurisprudenciaDetailPage />} />


          <Route path="processos" element={<ProcessosPage />} />
          {CommunicationsPage&&<Route path="comunicacoes" element={<CommunicationsPage />} />}
          {CommunicationsPage&&<Route path="triagem" element={null} />}
          <Route path="processos/:numero/autos" element={<AutosPage />} />
          <Route path="processos/:numero" element={<ProcessoDetailPage />} />
          <Route path="usuarios" element={<AdminPreviewPage kind="users" />} />
          <Route path="setores" element={<AdminPreviewPage kind="sectors" />} />
          <Route path="minutas" element={<MinutasPage />} />
          <Route path="minutas/lote" element={<PrazosBatchPage />} />
          <Route path="produtividade" element={<Suspense fallback={<p role="status">Carregando produtividade…</p>}><ProductivityPage /></Suspense>} />
          <Route path="agenda" element={<AgendaPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function ProtectedRoute() {
  const {currentUser,CommunicationsPage,communicationProfiles}=useAuth(),{pathname}=useLocation()
  if(!currentUser)return <Navigate to="/login" replace/>
  if(CommunicationsPage&&pathname==='/triagem')return <Navigate to="/comunicacoes" replace/>
  if(CommunicationsPage&&communicationProfiles&&currentUser.communicationRole==='distributor'&&pathname!=='/comunicacoes')return <Navigate to="/comunicacoes" replace/>
  return <Outlet/>
}

function LegacyDeadlineRedirect() {
  const {search,hash}=useLocation()
  const params=new URLSearchParams(search)
  if(hash==='#cadastro-prazos'||params.has('vencimento'))params.set('cadastro','1')
  return <Navigate to={{pathname:'/minutas',search:params.toString()}} replace/>
}

function FixtureLogin(){
 const {enter,currentUser}=useAuth()
 if(currentUser)return <Navigate to="/comunicacoes" replace/>
 return <main className="panel-card" style={{maxWidth:480,margin:'12vh auto',padding:24}}>
   <h1>Comunicações</h1><p>Somente dados fictícios.</p><button type="button" className="primary-button" onClick={()=>enter('distribuidor')}>Acessar como distribuidor</button>
 </main>
}
