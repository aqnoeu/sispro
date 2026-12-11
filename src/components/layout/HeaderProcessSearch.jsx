import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { database, collection, getDocs } from '../../services/local/database'
import { canAccessOwnedRow } from '../../utils/accessScope'
import { findWorkspaceProcess, normalizeProcessQuery } from '../../utils/headerProcessSearch.mjs'
import '../../styles/header-process-search.css'

export function HeaderProcessSearch({ user, pinned }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useState(null)
  const host = useRef(null), input = useRef(null), trigger = useRef(null)
  const sequence = useRef(0)
  const active = pinned || open

  useEffect(() => () => { sequence.current += 1 }, [])
  useEffect(() => { if (!pinned && open) input.current?.focus() }, [open, pinned])
  useEffect(() => {
    if (!active) return
    const dismiss = (restoreFocus = false) => {
      sequence.current += 1
      setFeedback(null)
      if (!pinned) {
        setOpen(false)
        setQuery('')
        if (restoreFocus) trigger.current?.focus()
      }
    }
    const outside = event => { if (!host.current?.contains(event.target)) dismiss() }
    const escape = event => {
      if (event.key === 'Escape' && (host.current?.contains(event.target) || (!pinned && open))) {
        event.preventDefault()
        dismiss(true)
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [active, open, pinned])

  function toggle() {
    if (open) {
      sequence.current += 1
      setFeedback(null)
      setQuery('')
      setOpen(false)
    } else {
      setOpen(true)
    }
  }

  async function submit(event) {
    event.preventDefault()
    const id = ++sequence.current
    const digits = normalizeProcessQuery(query)
    if (!digits) {
      setFeedback({ status: 'Informe os 20 dígitos do número CNJ.' })
      return
    }
    setFeedback({ status: 'Buscando…' })
    try {
      const snapshot = await getDocs(collection(database, 'processos'))
      if (id !== sequence.current) return
      const rows = snapshot.docs.map(entry => entry.data()).filter(row => canAccessOwnedRow(row, user))
      const result = findWorkspaceProcess(rows, digits)
      setFeedback(result ? { result } : { status: 'Nenhum processo disponível para esse número.' })
    } catch {
      if (id === sequence.current) setFeedback({ status: 'Não foi possível buscar agora. Tente novamente.' })
    }
  }

  return <div ref={host} className={'header-case-search' + (pinned ? ' header-case-search--pinned' : ' header-case-search--expandable') + (active ? ' is-open' : '')}>
    {!pinned && <button ref={trigger} type="button" className="header-case-search__trigger" aria-label="Buscar processos" aria-expanded={open} aria-controls="header-process-search-form" title="Buscar processos" onClick={toggle}>
      <Search size={19} aria-hidden="true"/>
    </button>}
    <form id="header-process-search-form" className="header-case-search__form" role="search" aria-label="Busca de processos" inert={!active} onSubmit={submit}>
      <div className="header-case-search__field">
        <Search size={17} aria-hidden="true"/>
        <input ref={input} aria-label="Número do processo" placeholder="Buscar pelo número do processo" value={query} inputMode="numeric" autoComplete="off" maxLength={40} onChange={event => {
          sequence.current += 1
          setFeedback(null)
          setQuery(event.target.value)
        }}/>
      </div>
      <button type="submit" className="header-case-search__submit">Buscar</button>
    </form>
    {active && feedback && <div className="header-case-search__result">
      <div role="status" aria-live="polite">
        {feedback.result ? <><strong>{feedback.result.number}</strong><small>{feedback.result.responsible || 'Responsável não informado'}{feedback.result.cabinet ? ' · ' + feedback.result.cabinet : ''}</small></> : feedback.status}
      </div>
      {feedback.result && <Link to={'/processos/' + encodeURIComponent(feedback.result.number)} onClick={() => {
        sequence.current += 1
        setOpen(false)
        setFeedback(null)
      }}>Abrir processo</Link>}
    </div>}
  </div>
}
