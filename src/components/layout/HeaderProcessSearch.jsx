import { useEffect, useRef, useState } from 'react'
import { FolderOpen, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { normalizeProcessQuery } from '../../utils/headerProcessSearch.mjs'
import '../../styles/header-process-search.css'

export function HeaderProcessSearch({ lookup, pinned }) {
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
      const result = await lookup(digits)
      if (id !== sequence.current) return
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
        <input ref={input} aria-label="Número do processo para busca" placeholder="Buscar pelo número do processo" value={query} inputMode="numeric" autoComplete="off" maxLength={40} onChange={event => {
          sequence.current += 1
          setFeedback(null)
          setQuery(event.target.value)
        }}/>
      </div>
      <button type="submit" className="header-case-search__submit">Buscar</button>
    </form>
    {active && feedback && <div className="header-case-search__result">
      {feedback.result ? <ResultCard result={feedback.result} onOpen={() => {
        sequence.current += 1
        setOpen(false)
        setFeedback(null)
      }} /> : <div role="status">{feedback.status}</div>}
    </div>}
  </div>
}

function ResultCard({ result, onOpen }) {
  const full = result.kind === 'full'
  return <article className="header-search-card" aria-label="Resultado da busca">
    <div role="status">
      <strong className="header-search-card__number">{result.number}</strong>
      <p>Procurador responsável: <strong>{result.responsible || 'Não informado'}</strong></p>
    </div>
    {full && <dl>
      <div><dt>Parte</dt><dd>{result.party || 'Não informada'}</dd></div>
      <div><dt>Classe</dt><dd>{result.caseClass || 'Não informada'}</dd></div>
      <div><dt>Valor da causa</dt><dd>{result.caseValue || 'Não informado'}</dd></div>
    </dl>}
    <footer>
      {full ? <Link to={'/processos/' + encodeURIComponent(result.routeNumber) + '/autos'} onClick={onOpen}>
        <FolderOpen size={16} aria-hidden="true"/> Abrir autos
      </Link> : <span>Autos restritos</span>}
    </footer>
  </article>
}
