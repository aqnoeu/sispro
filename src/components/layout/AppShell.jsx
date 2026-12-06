import { MinutasPage } from '../../pages/MinutasPage'
import { canOpenRoute } from '../../utils/mechanicAccess.js'
import { CeoPanel } from '../../pages/CeoPanel'
import { AutosPage } from '../../pages/AutosPage'
import { useDeferredValue, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { AppearanceProvider, useAppearance } from './AppearanceContext'
import { SettingsPage } from '../../pages/SettingsPage'
import { Topbar } from './Topbar'
import { useAuth } from '../../contexts/useAuth'
import { PageSearchProvider } from '../../contexts/PageSearchContext'
import { navigationItems, adminNavigationItems } from '../../data/mockData'
import { AgendaPage } from '../../pages/AgendaPage'
import { DashboardPage } from '../../pages/DashboardPage'
import { JurisprudenciaCadastroPage } from '../../pages/JurisprudenciaCadastroPage'
import { JurisprudenciaDetailPage } from '../../pages/JurisprudenciaDetailPage'
import { JurisprudenciaPage } from '../../pages/JurisprudenciaPage'
import { PerfilPage } from '../../pages/PerfilPage'
import { PrazosBatchPage } from '../../pages/PrazosBatchPage'
import { ProcessoDetailPage } from '../../pages/ProcessoDetailPage'
import { ProcessosPage } from '../../pages/ProcessosPage'

export function AppShell() {
 const { currentUser } = useAuth()
 return <AppearanceProvider key={currentUser?.uid+':'+(currentUser?.profileMode||'')} userId={currentUser?.uid}><Workspace key={(currentUser?.communicationSession??JSON.stringify(currentUser?.levels||{}))+':'+(currentUser?.productivity?.scopeVersion||'')} /></AppearanceProvider>
}
function Workspace() {
  const { currentUser, CommunicationsPage, communicationProfiles } = useAuth()
  const { appearance } = useAppearance()
  const location = useLocation()
  const [searchTerm, setSearchTerm] = useState('')
  const deferredSearch = useDeferredValue(searchTerm)
  const isAdmin = currentUser?.isAdmin
  const isCeo=currentUser?.profileMode==='ceo'
  const distributor=Boolean(CommunicationsPage&&communicationProfiles&&currentUser?.communicationRole==='distributor')
  const communicationItem={path:'/comunicacoes',label:'Comunicações'}
  const triageItem={path:'/triagem',label:'Triagem'}
  const operationalItems=CommunicationsPage?navigationItems.flatMap(item=>item.path==='/processos'?[item,communicationItem,...(communicationProfiles?[]:[triageItem])]:[item]):navigationItems
  const baseItems=distributor?[communicationItem]:isCeo ? [{path:'/',label:'Gestão da plataforma'},{path:'/usuarios',label:'Administração interna'},{path:'/setores',label:'Instituições'}] : isAdmin ? [...adminNavigationItems, ...operationalItems.filter(item => item.path !== '/')] : operationalItems
  const items=!distributor&&!isCeo&&(currentUser?.productivityMenu||currentUser?.productivity)?[...baseItems,{path:'/produtividade',label:'Produtividade',description:'Lançamentos e relatórios do gabinete'}]:baseItems
  const isReadOnlyJurisprudenciaRoute = location.pathname === '/jurisprudencia' || /^\/jurisprudencia\/(precedentes|pareceres|teses|referencias)\//.test(location.pathname)
  const isAutosRoute=/^\/processos\/[^/]+\/autos$/.test(location.pathname)&&canOpenRoute(currentUser,location.pathname)&&!isCeo
  const shouldShowTopbar = location.pathname === '/perfil'

  function renderUserContent() {
    if (location.pathname === '/configuracoes') return <SettingsPage />
    if (location.pathname === '/perfil') {
      return <PerfilPage />
    }

    if (location.pathname === '/jurisprudencia') {
      return <JurisprudenciaPage />
    }

    if (location.pathname === '/jurisprudencia/cadastro') {
      return <JurisprudenciaCadastroPage />
    }

    if (/^\/jurisprudencia\/(precedentes|pareceres|teses|referencias)\//.test(location.pathname)) {
      return <JurisprudenciaDetailPage />
    }

    if (location.pathname === '/processos') {
      return <ProcessosPage />
    }

    if (/^\/processos\/[^/]+\/autos$/.test(location.pathname)) return <AutosPage />
    if (location.pathname.startsWith('/processos/')) {
      return <ProcessoDetailPage />
    }

    if (CommunicationsPage&&['/comunicacoes','/triagem'].includes(location.pathname)) return <CommunicationsPage />
    if (location.pathname === '/produtividade') return <Outlet />
    if (location.pathname === '/minutas') return <MinutasPage />

    if (location.pathname === '/minutas/lote') {
      return <PrazosBatchPage />
    }

    if (location.pathname === '/agenda') {
      return <AgendaPage />
    }

    if (location.pathname === '/setores' || location.pathname === '/usuarios') {
      return <Navigate to="/" replace />
    }

    return <DashboardPage />
  }

  return (
    <div className={`app-shell${isAutosRoute?' app-shell--autos':''} nav-${appearance.menu}${appearance.expanded ? ' nav-wide' : ' nav-compact'}${appearance.motion ? '' : ' motion-off'}`}>
      <a className="skip-workspace" href="#workspace" onClick={event => { event.preventDefault(); document.getElementById('workspace')?.focus() }}>Ir para área de trabalho</a>
      <Sidebar restricted={distributor} items={items.filter(item=>canOpenRoute(currentUser,item.path))} />
      {currentUser?.isDemo && <div className="demo-session-banner">Demonstração · Dados temporários · Sem acesso aos registros reais</div>}
      <div className="app-shell__body" id="workspace" tabIndex={-1}>
        {shouldShowTopbar ? (
          <Topbar
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            showSearch={!isReadOnlyJurisprudenciaRoute}
          />
        ) : null}
        <PageSearchProvider searchTerm={deferredSearch}>
          <main key={location.pathname + location.hash} className="app-shell__content">
            {!canOpenRoute(currentUser,location.pathname) ? <Navigate to="/" replace/> : isCeo ? (['/','/usuarios','/setores','/configuracoes'].includes(location.pathname) ? <CeoPanel/> : ['/perfil'].includes(location.pathname) ? <Outlet/> : <Navigate to="/" replace/>) : isAdmin ? <Outlet /> : renderUserContent()}
          </main>
        </PageSearchProvider>
      </div>
    </div>
  )
}
