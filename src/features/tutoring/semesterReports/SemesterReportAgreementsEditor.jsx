import { useRef, useState } from 'react'
import { Save } from 'lucide-react'
import { Modal } from '../../../components/Modal'

export function SemesterReportAgreementsEditor({ report, onSave, onClose }) {
  const [agreements, setAgreements] = useState(report.agreements || '')
  const [reviewDate, setReviewDate] = useState(report.reviewDate || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inProgress = useRef(false)
  const unchanged = agreements.trim() === (report.agreements || '').trim() && reviewDate === (report.reviewDate || '')

  async function submit(event) {
    event.preventDefault()
    if (inProgress.current || unchanged) return
    inProgress.current = true
    setBusy(true)
    setError('')
    try {
      await onSave({ agreements: agreements.trim(), reviewDate })
    } catch (cause) {
      setError(cause.message || 'No s’han pogut desar els acords. Torna-ho a provar.')
    } finally {
      inProgress.current = false
      setBusy(false)
    }
  }

  return <Modal title={`Acords i resposta · ${report.studentName}`} onClose={() => { if (!inProgress.current) onClose() }}>
    <form className="semester-editor" onSubmit={submit}>
      <label>Acords i resposta de l’alumne
        <textarea autoFocus disabled={busy} maxLength={5000} rows={7} value={agreements}
          onChange={event => setAgreements(event.target.value)}
          placeholder="Què s’ha acordat i quina resposta ha donat l’alumne?" />
      </label>
      <label>Data de revisió dels acords
        <input disabled={busy} type="date" value={reviewDate} onChange={event => setReviewDate(event.target.value)} />
      </label>
      <p className="semester-muted">Es crearà una nova versió de l’informe de {report.studentName} amb el text complet dels acords.</p>
      <div className="semester-actions">
        <button type="button" className="secondary-action" disabled={busy} onClick={onClose}>Cancel·lar</button>
        <button type="submit" className="primary-action" disabled={busy || unchanged}><Save size={16} />{busy ? 'Desant…' : 'Desar acords'}</button>
      </div>
      {error && <p className="semester-error" role="alert">{error}</p>}
    </form>
  </Modal>
}
