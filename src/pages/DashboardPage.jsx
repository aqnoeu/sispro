import { canAccess } from '../utils/mechanicAccess.js'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { agenda, precedentes, processos, prazos, setores, usuarios } from '../data/mockData'
import { CollectionStatus } from '../components/ui/CollectionStatus'
import { useAuth } from '../contexts/useAuth'
import { useCollectionData } from '../services/local/useCollectionData'
import { canAccessOwnedRow } from '../utils/accessScope'
import { compareByDateDesc, formatDateLabel } from '../utils/dates'
import { dashboardItems } from '../utils/dashboard.mjs'
import { CalendarDays, ChevronLeft, ChevronRight, ArrowUpRight, Plus, CalendarCheck, Clock3, FilePenLine } from 'lucide-react'
import '../styles/dashboard.css'
import { rowBelongsToSector } from '../utils/sectorScope'
import { usePageSearch } from './usePageSearch'

export function DashboardPage() {
  const { currentUser } = useAuth()
  const isAdmin = currentUser?.isAdmin
  const ownedRowsFilter = useMemo(
    () => (isAdmin ? null : (item) => canAccessOwnedRow(item, currentUser)),
    [currentUser, isAdmin],
  )
  const processosCollection = useCollectionData({
    collectionName: 'processos',
    fallbackData: processos,
    orderByField: 'assunto',
    clientFilter: ownedRowsFilter,
  })
  const prazosCollection = useCollectionData({
    collectionName: 'prazos',
    fallbackData: prazos,
    orderByField: 'vencimento',
    clientFilter: ownedRowsFilter,
  })
  const agendaCollection = useCollectionData({
    collectionName: 'agenda',
    fallbackData: agenda,
    orderByField: 'horario',
    clientFilter: ownedRowsFilter,
  })
  const usuariosCollection = useCollectionData({
    collectionName: 'usuarios',
    fallbackData: usuarios,
    orderByField: 'nome',
  })
  const setoresCollection = useCollectionData({
    collectionName: 'setores',
    fallbackData: setores,
    orderByField: 'nome',
  })
  const latestPrecedentCollection = useCollectionData({
    collectionName: 'precedentes',
    fallbackData: precedentes,
    orderByField: 'createdAtTs',
    orderDirection: 'desc',
    limitCount: 1,
    clientFilter: isAdmin ? null : (item) => rowBelongsToSector(item, currentUser?.sectorId),
  })
  const filteredProcessos = usePageSearch(processosCollection.rows)
  const searchedPrazos = usePageSearch(prazosCollection.rows)
  const filteredPrazos = useMemo(
    () => [...searchedPrazos].sort((left, right) => compareByDateDesc(left.vencimento, right.vencimento)),
    [searchedPrazos],
  )
  const filteredAgenda = usePageSearch(agendaCollection.rows)

  const loading =
    processosCollection.loading ||
    prazosCollection.loading ||
    agendaCollection.loading ||
    usuariosCollection.loading ||
    setoresCollection.loading
  const error =
    processosCollection.error ||
    prazosCollection.error ||
    agendaCollection.error ||
    usuariosCollection.error ||
    setoresCollection.error
  const source =
    processosCollection.source === 'local' &&
    prazosCollection.source === 'local' &&
    agendaCollection.source === 'local' &&
    usuariosCollection.source === 'local' &&
    setoresCollection.source === 'local'
      ? 'local'
      : 'remote'

  if (isAdmin) {
    return (
      <AdminDashboard
        currentUser={currentUser}
        usuariosRows={usuariosCollection.rows}
        setoresRows={setoresCollection.rows}
        processosRows={filteredProcessos}
        prazosRows={filteredPrazos}
        agendaRows={filteredAgenda}
        loading={loading}
        error={error}
        source={source}
      />
    )
  }

  return (
    <ProcuradorDashboard
      currentUser={currentUser}
      latestPrecedent={latestPrecedentCollection.rows[0] ?? null}
      filteredProcessos={filteredProcessos}
      filteredPrazos={filteredPrazos}
      filteredAgenda={filteredAgenda}
    />
  )
}

function ProcuradorDashboard({currentUser,latestPrecedent,filteredProcessos,filteredPrazos,filteredAgenda}) {
  const navigate=useNavigate()
  const todayKey=getTodayKey()
  const [selectedDateKey,setSelectedDateKey]=useState(todayKey)
  const [visibleMonthDate,setVisibleMonthDate]=useState(getDateFromKey(todayKey))
  const [showQuickCreate,setShowQuickCreate]=useState(false)
  const [showPrecedentNotice,setShowPrecedentNotice]=useState(Boolean(latestPrecedent))
  const calendarItems=dashboardItems(filteredPrazos,filteredAgenda,filteredProcessos,currentUser,todayKey)
  const dayItems=calendarItems.filter(x=>x.dateKey===selectedDateKey)
  const calendarMonth=useMemo(()=>buildCalendarMonth(visibleMonthDate),[visibleMonthDate])
  const selectedDateLabel=formatDateLabel(selectedDateKey)
  const quickActions=buildQuickActions(selectedDateKey).filter(a=>{const root=a.href.split('?')[0].slice(1);return root==='minutas'?canAccess(currentUser,'prazos',2)&&canAccess(currentUser,'processos',2):canAccess(currentUser,root,2)})
  const pending=calendarItems.filter(x=>x.type==='Prazo')
  const dashboardStats=[
    {label:'Processos cadastrados',value:filteredProcessos.length,trend:'Acompanhamentos registrados'},
    {label:'Prazos pendentes',value:pending.length,trend:'Aguardando atendimento ou protocolo'},
    {label:'Vencidos sem protocolo',value:pending.filter(x=>x.overdue).length,trend:'Exigem acompanhamento'},
    {label:'Compromissos',value:filteredAgenda.length,trend:'Agenda operacional'},
  ]
  useEffect(()=>{setShowPrecedentNotice(Boolean(latestPrecedent));if(!latestPrecedent)return;const timer=window.setTimeout(()=>setShowPrecedentNotice(false),12000);return()=>window.clearTimeout(timer)},[latestPrecedent?.documentId,latestPrecedent?.id])
  function selectDate(key){setSelectedDateKey(key);setVisibleMonthDate(getDateFromKey(key));setShowQuickCreate(false)}
  function openItem(item){if(item.href)navigate(item.href)}
  return <div className="page-stack operational-dashboard">
    {latestPrecedent&&showPrecedentNotice&&<button type="button" className="precedent-notice" onClick={()=>navigate('/jurisprudencia/precedentes/'+(latestPrecedent.documentId??latestPrecedent.id))}><div><span className="precedent-notice__eyebrow">Novo precedente favorável</span><strong>{truncateText(latestPrecedent.ementa,200)||'Novo precedente favorável cadastrado'}</strong></div><span className="precedent-notice__cta">Abrir</span></button>}
    <section className="showcase-grid dashboard-workspace">
      <article className="schedule-card dashboard-panel">
        <header className="dashboard-panel-heading"><div className="dashboard-heading-icon"><Clock3 size={21}/></div><div><h4>Prazos e reuniões</h4><small>{selectedDateLabel}</small></div><span className="dashboard-count">{dayItems.length} {dayItems.length===1?'item':'itens'}</span></header>
        <div className="dashboard-day-tools"><button type="button" className="dashboard-icon" aria-label="Dia anterior" onClick={()=>selectDate(getRelativeDateKey(selectedDateKey,-1))}><ChevronLeft size={19}/></button><button type="button" className="dashboard-quiet" onClick={()=>selectDate(todayKey)}>Hoje</button><button type="button" className="dashboard-icon" aria-label="Próximo dia" onClick={()=>selectDate(getRelativeDateKey(selectedDateKey,1))}><ChevronRight size={19}/></button>{quickActions.length>0&&<button type="button" className="dashboard-quiet dashboard-new" aria-expanded={showQuickCreate} onClick={()=>setShowQuickCreate(v=>!v)}><Plus size={17}/> Novo</button>}</div>
        {showQuickCreate&&<div className="dashboard-quick">{quickActions.map(a=><button type="button" key={a.label} className="secondary-button" onClick={()=>navigate(a.href)}>{a.label}</button>)}</div>}
        <div className="schedule-list dashboard-list">{dayItems.length?dayItems.map(item=><button key={item.id} type="button" className="dashboard-task" disabled={!item.href} onClick={()=>openItem(item)}><span className="dashboard-task-icon">{item.type==='Prazo'?<FilePenLine size={20}/>:<CalendarDays size={20}/>}</span><span className="dashboard-task-copy"><strong>{item.title}</strong><small>{item.subtitle}</small><span className={'dashboard-task-status'+(item.overdue?' dashboard-task-status--late':'')}>{item.status}</span></span><ArrowUpRight size={19} className="dashboard-task-arrow" aria-hidden="true"/></button>):<div className="dashboard-empty"><CalendarCheck size={32} strokeWidth={1.5}/><strong>Sem compromissos pendentes</strong><small>Nenhum prazo ou reunião nesta data.</small></div>}</div>
      </article>
      <article className="calendar-card dashboard-panel">
        <header className="dashboard-panel-heading"><div className="dashboard-heading-icon"><CalendarDays size={21}/></div><div><h4>Agenda institucional</h4><small>Selecione uma data para acompanhar</small></div></header>
        <div className="calendar-card__toolbar dashboard-month"><button type="button" className="dashboard-icon" aria-label="Mês anterior" onClick={()=>setVisibleMonthDate(getShiftedMonthDate(visibleMonthDate,-1))}><ChevronLeft size={21}/></button><strong>{calendarMonth.monthLabel}</strong><button type="button" className="dashboard-icon" aria-label="Próximo mês" onClick={()=>setVisibleMonthDate(getShiftedMonthDate(visibleMonthDate,1))}><ChevronRight size={21}/></button></div>
        <div className="calendar-grid dashboard-calendar" aria-label={'Calendário de '+calendarMonth.monthLabel}>
          {calendarMonth.weekdays.map(day=><div key={day} className="calendar-grid__weekday">{day}</div>)}
          {calendarMonth.days.map(day=>{const items=calendarItems.filter(x=>x.dateKey===day.dateKey);return <div key={day.dateKey} className={'dashboard-day'+(!day.isCurrentMonth?' dashboard-day--muted':'')+(day.dateKey===selectedDateKey?' dashboard-day--selected':'')+(day.dateKey===todayKey?' dashboard-day--today':'')}><button type="button" className="dashboard-day-number" aria-pressed={day.dateKey===selectedDateKey} aria-label={formatDateLabel(day.dateKey)+' · '+items.length+' itens'} onClick={()=>selectDate(day.dateKey)}>{day.dayNumber}</button><div className="dashboard-markers">{items.slice(0,3).map(item=><button key={item.id} type="button" className={'dashboard-marker'+(item.type==='Prazo'?' dashboard-marker--deadline':'')+(item.overdue?' dashboard-marker--late':'')} aria-label={'Abrir '+item.type+': '+item.title+' · '+item.timeLabel} title={item.title+' · '+item.status} onClick={()=>item.href?openItem(item):selectDate(day.dateKey)}/>)}{items.length>3&&<button type="button" className="dashboard-more" aria-label={'Ver todos os '+items.length+' itens'} onClick={()=>selectDate(day.dateKey)}>+{items.length-3}</button>}</div></div>})}
        </div>
        <footer className="dashboard-legend"><span><i/> Prazo</span><span><i/> Compromisso</span><span><i/> Vencido</span></footer>
      </article>
    </section>
    <section className="stats-strip dashboard-stats">{dashboardStats.map(item=><article key={item.label} className="metric-card"><strong>{item.value}</strong><span>{item.label}</span><small>{item.trend}</small></article>)}</section>
  </div>
}

function AdminDashboard({
  currentUser,
  usuariosRows,
  setoresRows,
  processosRows,
  prazosRows,
  agendaRows,
  loading,
  error,
  source,
}) {
  const usersByProfile = useMemo(() => {
    const counters = {
      Administrador: 0,
      Procurador: 0,
      Assessoria: 0,
      Estágio: 0,
    }

    usuariosRows.forEach((item) => {
      const perfil = String(item.perfil ?? '').toLowerCase()
      if (perfil.includes('admin')) counters.Administrador += 1
      else if (perfil.includes('procurador')) counters.Procurador += 1
      else if (perfil.includes('assessor')) counters.Assessoria += 1
      else if (perfil.includes('estagi')) counters.Estágio += 1
    })

    return counters
  }, [usuariosRows])

  const accessStatus = useMemo(() => {
    const counters = {
      ativos: 0,
      pendentes: 0,
      bloqueados: 0,
    }

    usuariosRows.forEach((item) => {
      const status = String(item.status ?? '').toLowerCase()
      if (status.includes('ativo')) counters.ativos += 1
      else if (status.includes('pendente')) counters.pendentes += 1
      else if (status.includes('bloque')) counters.bloqueados += 1
    })

    return counters
  }, [usuariosRows])

  const adminStats = [
    { label: 'Setores cadastrados', value: String(setoresRows.length), trend: 'Ambientes independentes configurados' },
    { label: 'Usuários cadastrados', value: String(usuariosRows.length), trend: 'Base total de acessos' },
    { label: 'Processos cadastrados', value: String(processosRows.length), trend: 'Registros operacionais acompanhados' },
    { label: 'Prazos cadastrados', value: String(prazosRows.length), trend: 'Controle institucional de vencimentos' },
  ]

  return (
    <div className="page-stack">
      <section className="hero-panel hero-panel--admin">
        <div className="hero-panel__content">
          <span className="hero-panel__eyebrow">Painel administrativo PGM</span>
          <h3>Governança de setores, usuários e bases institucionais da Procuradoria.</h3>
          <p>
            O acesso atual está autenticado para {currentUser?.displayName ?? 'o administrador ativo'}.
            Esta área foi estruturada para gestão administrativa da Procuradoria, com foco em
            ambientes setoriais independentes, usuários, permissões e acompanhamento geral das operações.
          </p>

          <div className="hero-actions">
            <Link className="hero-action hero-action--blue" to="/setores">
              Gerenciar setores
            </Link>
            <Link className="hero-action hero-action--green" to="/usuarios">
              Gerenciar usuários
            </Link>
            <Link className="hero-action hero-action--gold" to="/">
              Visão geral
            </Link>
          </div>
        </div>

        <div className="hero-panel__aside">
          <div className="hero-badge">ADM</div>
          <strong>Central da PGM</strong>
          <p>{currentUser?.workspace ?? 'Administração da Procuradoria'}.</p>
        </div>
      </section>

      <CollectionStatus
        loading={loading}
        error={error}
        source={source}
        empty={!usuariosRows.length && !setoresRows.length && !processosRows.length && !prazosRows.length && !agendaRows.length}
        label="painel administrativo"
      />

      <section className="stats-strip">
        {adminStats.map((item) => (
          <article key={item.label} className="metric-card">
            <strong>{item.value}</strong>
            <span>{item.label}</span>
            <small>{item.trend}</small>
          </article>
        ))}
      </section>

      <section className="feature-grid">
        <article className="feature-card feature-card--blue">
          <div className="feature-card__icon">U</div>
          <div>
            <h4>Cadastro de usuários</h4>
            <p>Crie procuradores, administradores, assessores e estagiários com lotação e gestor responsável.</p>
          </div>
          <Link className="feature-card__link" to="/usuarios">
            Abrir usuários
          </Link>
        </article>

        <article className="feature-card feature-card--green">
          <div className="feature-card__icon">E</div>
          <div>
            <h4>Cadastro de setores</h4>
            <p>Defina nome, sigla e funções de cada ambiente da Procuradoria sem misturar os dados operacionais.</p>
          </div>
          <Link className="feature-card__link" to="/setores">
            Ver setores
          </Link>
        </article>

        <article className="feature-card feature-card--gold">
          <div className="feature-card__icon">D</div>
          <div>
            <h4>Visão operacional</h4>
            <p>Acompanhe os volumes de processos, prazos e compromissos cadastrados nos ambientes da Procuradoria.</p>
          </div>
          <Link className="feature-card__link" to="/">
            Ver painel
          </Link>
        </article>
      </section>

      <section className="content-grid">
        <article className="calendar-card">
          <div className="panel-card__header">
            <h4>Governança de perfis e setores</h4>
            <span>Panorama atual de acessos</span>
          </div>

          <div className="document-grid">
            <article className="document-card">
              <strong>Setores ativos</strong>
              <p>{setoresRows.filter((item) => String(item.status ?? '').toLowerCase() === 'ativo').length} ambientes em operação.</p>
            </article>
            {Object.entries(usersByProfile).map(([label, value]) => (
              <article key={label} className="document-card">
                <strong>{label}</strong>
                <p>{value} usuários neste grupo.</p>
              </article>
            ))}
            <article className="document-card">
              <strong>Acessos ativos</strong>
              <p>{accessStatus.ativos} ativos, {accessStatus.pendentes} pendentes e {accessStatus.bloqueados} bloqueados.</p>
            </article>
          </div>
        </article>

        <article className="panel-card">
          <div className="panel-card__header">
            <h4>Informações gerais do sistema</h4>
            <span>Leitura executiva</span>
          </div>

          <div className="process-list">
            <div className="process-list__item">
              <strong>Processos</strong>
              <p>{processosRows.length} processos cadastrados nos ambientes ativos.</p>
            </div>
            <div className="process-list__item">
              <strong>Prazos e agenda</strong>
              <p>{prazosRows.length} prazos e {agendaRows.length} compromissos registrados para acompanhamento geral.</p>
            </div>
            <div className="process-list__item">
              <strong>Governança operacional</strong>
              <p>A administração central pode criar setores, distribuir acessos e acompanhar dados gerais da PGM.</p>
            </div>
          </div>
        </article>
      </section>
    </div>
  )
}

function getTodayKey() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getDateFromKey(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function buildCalendarMonth(baseDate) {
  const year = baseDate.getFullYear()
  const month = baseDate.getMonth()
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const startOffset = (firstDay.getDay() + 6) % 7
  const days = []

  for (let index = startOffset; index > 0; index -= 1) {
    const day = new Date(year, month, 1 - index)
    days.push(getCalendarDay(day, month))
  }

  for (let dayNumber = 1; dayNumber <= lastDay.getDate(); dayNumber += 1) {
    days.push(getCalendarDay(new Date(year, month, dayNumber), month))
  }

  let trailingDay = 1

  while (days.length % 7 !== 0) {
    const nextDay = new Date(year, month + 1, trailingDay)
    days.push(getCalendarDay(nextDay, month))
    trailingDay += 1
  }

  return {
    monthLabel: baseDate.toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    }),
    weekdays: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'],
    days,
  }
}

function getCalendarDay(date, currentMonth) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return {
    dateKey: `${year}-${month}-${day}`,
    dayNumber: date.getDate(),
    isCurrentMonth: date.getMonth() === currentMonth,
  }
}

function getRelativeDateKey(dateKey, offsetDays) {
  const nextDate = getDateFromKey(dateKey)
  nextDate.setDate(nextDate.getDate() + offsetDays)

  const year = nextDate.getFullYear()
  const month = String(nextDate.getMonth() + 1).padStart(2, '0')
  const day = String(nextDate.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function getShiftedMonthDate(baseDate, offsetMonths) {
  return new Date(baseDate.getFullYear(), baseDate.getMonth() + offsetMonths, 1)
}

function buildQuickActions(dateKey) {
  const formattedDate = formatDateForForms(dateKey)

  return [
    { label: 'Evento', href: `/agenda?data=${formattedDate}&tipo=Reuniao#cadastro-agenda` },
    { label: 'Prazo', href: `/minutas?cadastro=1&vencimento=${formattedDate}` },
    { label: 'Processo', href: `/processos?prazo=${formattedDate}#cadastro-processos` },
  ]
}

function formatDateForForms(dateKey) {
  const [year, month, day] = dateKey.split('-')
  return `${day}/${month}/${year}`
}

function truncateText(value, maxLength) {
  const text = String(value ?? '').trim()

  if (text.length <= maxLength) {
    return text
  }

  return `${text.slice(0, maxLength - 3).trim()}...`
}
