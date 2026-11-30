import { useId, useState } from 'react'
import { NotebookPen, Save } from 'lucide-react'
import './SeatingNextNotes.css'

export function SeatingNextNotes({ value = '', onSave }) {
  const inputId = useId()
  const [draft, setDraft] = useState(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const text = draft ?? value
  const dirty = text.trim() !== value
  const busy = status === 'saving'

  async function save() {
    setStatus('saving')
    setError('')
    try {
      await onSave(text.trim())
      setDraft(null)
      setStatus('saved')
    } catch {
      setError('No s’han pogut desar les notes. Torna-ho a provar.')
      setStatus('')
    }
  }

  return (
    <details className="seating-next-notes">
      <summary>
        <NotebookPen aria-hidden="true" size={18} />
        <strong>Notes per a la propera disposició</strong>
        <span>{dirty || error ? 'Canvis pendents de desar' : value ? 'Hi ha notes desades' : 'Afegir notes'}</span>
      </summary>
      <div className="seating-next-notes-editor">
        <p>Apunta què vols tenir en compte quan reorganitzis l’aula. Les notes es conserven per a aquesta classe encara que canviïs de disposició.</p>
        <label htmlFor={inputId}>Què cal tenir en compte?</label>
        <textarea
          disabled={busy}
          id={inputId}
          onChange={(event) => {
            setDraft(event.target.value)
            setStatus('')
            setError('')
          }}
          placeholder="Proximitats que cal revisar, canvis que vols provar, aspectes que han funcionat…"
          rows={4}
          value={text}
        />
        <div className="seating-next-notes-actions">
          <button disabled={busy || (!dirty && !error)} onClick={save} type="button">
            <Save aria-hidden="true" size={16} />
            {busy ? 'Desant…' : 'Desar notes'}
          </button>
          <span aria-live="polite">{status === 'saved' ? 'Notes desades' : dirty ? 'Canvis pendents de desar' : ''}</span>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  )
}
