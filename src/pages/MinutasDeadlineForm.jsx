import { useState } from 'react'
import { useAuth } from '../contexts/useAuth'
import { canAccess } from '../utils/mechanicAccess.js'
import { WORKFLOW } from '../utils/labels'
import { hasLocalDatabase } from '../services/local/client'
import { createPrazoWithProcessSync } from '../services/local/processoPrazoSync'
import { buildUserAccessContext } from '../utils/accessScope'

const EMPTY_FORM = {
  processo: '',
  parte: '',
  item: '',
  setor: 'Contencioso',
  orgao: '',
  assunto: '',
  fase: '',
  prioridade: 'Média',
  vencimento: '',
  status: 'Planejado',
  andamentoIntimacao: 'Nova intimação',
  observacoes: '',
  anexo: '',
  anexoUrl: '',
}

export function MinutasDeadlineForm({vencimento=''}) {
  const {currentUser}=useAuth()
  const canWrite=canAccess(currentUser,'prazos',2)&&canAccess(currentUser,'processos',2)
  const localEnabled=hasLocalDatabase()
  const [submitting,setSubmitting]=useState(false)
  const [feedback,setFeedback]=useState({type:'',message:''})
  const [formValues,setFormValues]=useState({...EMPTY_FORM,vencimento})
  async function handleSubmit(event) {
    event.preventDefault()
    if(!canWrite)return
    setSubmitting(true)
    setFeedback({ type: '', message: '' })

    try {
      const accessContext = buildUserAccessContext(currentUser)
      const result = await createPrazoWithProcessSync({
        prazoValues: formValues,
        context: accessContext,
      })

      setFeedback({
        type: 'success',
        message:
          result.processAction === 'created'
            ? 'Prazo salvo e processo criado automaticamente.'
            : 'Prazo salvo e adicionado como nova demanda ao processo existente.',
      })
      setFormValues(EMPTY_FORM)
    } catch (saveError) {
      setFeedback({
        type: 'error',
        message: saveError.message || 'Falha ao salvar o prazo.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  if(!canWrite)return null
  return (
        <section id="cadastro-prazos" className="form-panel">
          <div className="form-panel__header">
            <div>
              <h4>Cadastrar prazo</h4>
              <p>Se o processo já existir, o sistema cria apenas uma nova demanda dentro dele. Se não existir, cria o processo e o prazo juntos.</p>
              <small className="form-panel__scope">
                Novo prazo vinculado automaticamente a {currentUser?.displayName ?? 'usuário ativo'}.
              </small>
            </div>
          </div>

          <form className="record-form" onSubmit={handleSubmit}>
            <div className="record-form__grid">
              <Field label="Número do processo" value={formValues.processo} onChange={(value) => setFormValues((current) => ({ ...current, processo: value }))} required />
              <Field label="Parte" value={formValues.parte} onChange={(value) => setFormValues((current) => ({ ...current, parte: value }))} required />
              <Field label="Descrição do prazo" value={formValues.item} onChange={(value) => setFormValues((current) => ({ ...current, item: value }))} required />
              <Field label="Setor" value={formValues.setor} onChange={(value) => setFormValues((current) => ({ ...current, setor: value }))} required />
              <Field label="Órgão" value={formValues.orgao} onChange={(value) => setFormValues((current) => ({ ...current, orgao: value }))} />
              <Field label="Assunto do processo" value={formValues.assunto} onChange={(value) => setFormValues((current) => ({ ...current, assunto: value }))} />
              <Field label="Fase do processo" value={formValues.fase} onChange={(value) => setFormValues((current) => ({ ...current, fase: value }))} />
              <label className="form-field">
                <span>Prioridade</span>
                <select
                  value={formValues.prioridade}
                  onChange={(event) => setFormValues((current) => ({ ...current, prioridade: event.target.value }))}
                >
                  <option value="Crítica">Crítica</option>
                  <option value="Alta">Alta</option>
                  <option value="Média">Média</option>
                  <option value="Baixa">Baixa</option>
                </select>
              </label>
              <Field label="Vencimento" value={formValues.vencimento} onChange={(value) => setFormValues((current) => ({ ...current, vencimento: value }))} placeholder="Sem vencimento" />
              <label className="form-field">
                <span>Status</span>
                <select
                  value={formValues.status}
                  onChange={(event) => setFormValues((current) => ({ ...current, status: event.target.value }))}
                >
                  <option value="Hoje">Hoje</option>
                  <option value="A vencer">A vencer</option>
                  <option value="Planejado">Planejado</option>
                  <option value="Concluído">Concluído</option>
                </select>
              </label>
              <label className="form-field"><span>Andamento da intimação</span><select value={formValues.andamentoIntimacao} onChange={e=>setFormValues(c=>({...c,andamentoIntimacao:e.target.value}))}>{WORKFLOW.map(v=><option key={v}>{v}</option>)}</select></label>
              <Field label="Nome da petição" value={formValues.anexo} onChange={(value) => setFormValues((current) => ({ ...current, anexo: value }))} />
              <Field label="Link da petição" value={formValues.anexoUrl} onChange={(value) => setFormValues((current) => ({ ...current, anexoUrl: value }))} />
              <label className="form-field form-field--full">
                <span>Observações</span>
                <textarea
                  rows={4}
                  value={formValues.observacoes}
                  onChange={(event) => setFormValues((current) => ({ ...current, observacoes: event.target.value }))}
                  placeholder="Contexto do prazo, urgência e anotações complementares."
                />
              </label>
            </div>

            <div className="record-form__actions">
              <button type="submit" className="primary-button" disabled={!canWrite || submitting || !localEnabled}>
                {submitting ? 'Salvando...' : 'Salvar prazo'}
              </button>
            </div>

            {feedback.message ? (
              <div className={`form-feedback${feedback.type === 'error' ? ' form-feedback--error' : ' form-feedback--success'}`}>
                {feedback.message}
              </div>
            ) : null}
          </form>
        </section>
  )
}

function Field({ label, value, onChange, placeholder = '', required = false }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
      />
    </label>
  )
}
