import { useState } from 'react'
import { Loader2, Plus } from 'lucide-react'

export function AgendaSessionActivityPicker({ choices, freeMinutes, customCapacity = freeMinutes, busy, onAdd, onPreview, onConfirm, onClose }) {
  const [source, setSource] = useState('planning')
  const [fixed, setFixed] = useState(false)
  const [customText, setCustomText] = useState('')
  const [selections, setSelections] = useState([])
  const [minutes, setMinutes] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const custom = source === 'custom'
  const pendingChoices = choices.filter((choice) => !choice.completed)
  const outsideChoices = pendingChoices.filter((choice) => choice.available && (choice.remainingMinutes > 0 || !Number(choice.plannedMinutes) && !choice.isScheduled))
  const visibleChoices = source === 'outside' ? outsideChoices : pendingChoices
  const total = selections.reduce((sum, selection) => sum + Number(selection.plannedMinutes || 0), 0)
  const invalidSelections = !selections.length || (total > freeMinutes && !onPreview) || selections.some((selection) => {
    const choice = choices.find((candidate) => candidate.id === selection.id)
    return !choice?.available || (Number(choice.plannedMinutes) > 0
      && (!Number.isFinite(Number(selection.plannedMinutes)) || Number(selection.plannedMinutes) <= 0
        || Number(selection.plannedMinutes) > choice.availableMinutes))
  })
  const toggle = (choice, checked) => {
    setSelections(checked ? [...selections, { id: choice.id,
      plannedMinutes: Number(choice.plannedMinutes) > 0 ? choice.availableMinutes || '' : null,
    }] : selections.filter((selection) => selection.id !== choice.id))
    setError('')
    setPreview(null)
  }
  const submit = async (event) => {
    event.preventDefault()
    setError('')
    try {
      const selected = selections.map((selection) => ({ ...selection,
        plannedMinutes: selection.plannedMinutes === null ? null : Number(selection.plannedMinutes),
      }))
      if (!custom && total > freeMinutes) {
        if (preview) await onConfirm(preview)
        else setPreview(await onPreview(selected))
      } else await onAdd(custom ? { title: customText, fixedToSession: fixed } : selected, custom ? Number(minutes) : undefined)
    } catch (failure) {
      setPreview(null)
      setError(failure.message || 'No s’han pogut afegir les activitats.')
    }
  }

  return <form className="agenda-session-item-editor agenda-session-activity-picker" onSubmit={submit}>
    <label>Mostrar activitats<select name="activitySource" disabled={busy} value={source} onChange={(event) => {
      setSource(event.target.value); setSelections([]); setError(''); setPreview(null)
      if (event.target.value === 'custom') setMinutes(Math.min(15, customCapacity) || '')
    }}>
      <option value="outside">Fora del calendari ({outsideChoices.length})</option>
      <option value="planning">Pendents de fer d’aquesta UP</option>
      <option value="custom">Activitat pròpia · només en aquesta sessió</option>
    </select></label>
    {custom ? <label>Què faràs a classe?<textarea autoFocus name="customActivityText" required disabled={busy} value={customText} onChange={(event) => setCustomText(event.target.value)} /></label> : <>
      <div className="agenda-multi-activities" role="group" aria-label="Activitats per afegir">{visibleChoices.map((choice) => {
        const selected = selections.find((selection) => selection.id === choice.id)
        const timed = Number(choice.plannedMinutes) > 0
        return <div className="agenda-multi-activity" key={choice.id}>
          <label><input type="checkbox" disabled={busy || !choice.available} checked={Boolean(selected)} onChange={(event) => toggle(choice, event.target.checked)} />
            <span>{choice.code} · {choice.title}<small>{choice.calendarLabel}{!timed ? ' · Sense temps assignat' : ''}</small></span>
          </label>
          {selected && timed && <label className="agenda-multi-minutes"><span>{selections.indexOf(selected) + 1}. · Minuts</span><input aria-label={`Minuts de ${choice.title}`} type="number" min="1" max={choice.availableMinutes} required disabled={busy} value={selected.plannedMinutes} onChange={(event) => { setSelections(selections.map((selection) => selection.id === choice.id ? { ...selection, plannedMinutes: event.target.value } : selection)); setPreview(null) }} /></label>}
        </div>
      })}</div>
      <p>{selections.length} activitats seleccionades · {total} / {freeMinutes} min lliures. S’afegiran en l’ordre de selecció.</p>
      {!visibleChoices.length && <p>No hi ha activitats disponibles amb aquest filtre.</p>}
      {total > freeMinutes && <p role="alert">La selecció supera els minuts lliures. Previsualitza com es desplaçaran les activitats previstes a les sessions següents. Les activitats fixades conserven el seu lloc.</p>}
      {freeMinutes === 0 && <p>La sessió és plena. Pots afegir activitats previsualitzant primer l’efecte dominó.</p>}
    </>}
    {custom && <>
      <label><input type="checkbox" checked={fixed} disabled={busy} onChange={(event) => setFixed(event.target.checked)} />Fixar al dia i l’hora d’aquesta sessió</label>
      <label>Minuts en aquesta sessió<input name="plannedMinutes" type="number" min="1" max={customCapacity} required disabled={busy} value={minutes} onChange={(event) => setMinutes(event.target.value)} /><small>{customCapacity} min disponibles · {freeMinutes} min lliures en aquesta sessió.</small></label>
    </>}
    {custom ? <p>Les activitats programades es desplaçaran en efecte dominó per fer-li lloc. Si la fixes, els reajustaments no la traslladaran. No modifica la Programació.</p> : <p>Les activitats retirades continuen disponibles aquí. Pots afegir només una part dels minuts pendents. Si ja estan programades en una altra sessió, es traslladen sense duplicar-les. La programació original es conserva.</p>}
    {preview && <section className="agenda-continuation-preview" aria-label="Previsualització de l’efecte dominó"><header><strong>{preview.sessions.length} sessions afectades</strong></header>{preview.sessions.map((candidate) => <div key={candidate.session.id}><span>{new Intl.DateTimeFormat('ca-AD', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(candidate.session.startsAt))}</span><strong>{candidate.items.map((item) => `${item.title}${item.plannedMinutes ? ` · ${item.plannedMinutes} min` : ''}`).join(' · ')}</strong><small>{candidate.isExisting ? 'Sessió reajustada' : 'Nova sessió necessària'}</small></div>)}</section>}
    <div><button className="primary-action compact" disabled={busy || (custom ? !customText.trim() || !Number.isFinite(Number(minutes)) || Number(minutes) <= 0 || Number(minutes) > customCapacity : invalidSelections)} type="submit">{busy ? <Loader2 className="spin" size={15} /> : <Plus size={15} />}{!custom && total > freeMinutes ? preview ? 'Confirmar l’efecte dominó' : 'Previsualitzar l’efecte dominó' : 'Afegir a la sessió'}</button><button className="secondary-action compact" disabled={busy} onClick={onClose} type="button">Cancel·lar</button></div>
    {error && <p role="alert">{error}</p>}
  </form>
}
