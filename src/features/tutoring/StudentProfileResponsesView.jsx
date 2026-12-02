import { useMemo, useState } from 'react'
import { CalendarClock, Eye, Loader2, RefreshCw, UserRoundCheck, UsersRound } from 'lucide-react'

function submissionDate(value) {
  const date = value && new Date(value)
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('ca', { dateStyle: 'medium' }).format(date) : ''
}

export function StudentProfileResponsesView({ students, responses, onOpenResponse, onRefresh, refreshing = false }) {
  const [filter, setFilter] = useState('all')
  const matched = useMemo(() => new Map(responses.map(response => [response.studentId, response])), [responses])
  const rows = students.map(student => ({ student, response: matched.get(student.id) }))
  const submitted = rows.filter(row => row.response)
  const reviewed = submitted.filter(row => row.response.reviewedAt).length
  const visible = rows.filter(({ response }) => filter === 'all' || (filter === 'missing' && !response) ||
    (filter === 'reviewed' && response?.reviewedAt) || (filter === 'awaiting' && response && !response.reviewedAt))
  return <section className="student-profile-response-roster">
    <header><div><UsersRound size={21} aria-hidden="true" /><h3>Respostes de l’alumnat</h3></div>
      {onRefresh && <button className="secondary-action compact" disabled={refreshing} onClick={onRefresh} type="button">
        {refreshing ? <Loader2 className="spin-icon" size={16} /> : <RefreshCw size={16} />} Actualitzar
      </button>}
    </header>
    <p>{submitted.length} de {students.length} alumnes han respost · {reviewed} fitxes revisades</p>
    <label>Mostrar <select value={filter} onChange={event => setFilter(event.target.value)}>
      <option value="all">Tot l’alumnat</option><option value="awaiting">Pendents de revisar ({submitted.length - reviewed})</option>
      <option value="missing">Sense resposta ({rows.length - submitted.length})</option><option value="reviewed">Revisades ({reviewed})</option>
    </select></label>
    {visible.length === 0 && <p role="status">{students.length ? 'Cap alumne en aquest estat.' : 'Aquest formulari encara no té alumnat.'}</p>}
    <div>{visible.map(({ student, response }) => <article className={response ? 'submitted' : 'pending'} key={student.id}>
      <span className="student-profile-roster-icon">{response ? <UserRoundCheck size={19} /> : <CalendarClock size={19} />}</span>
      <div><strong>{student.name}</strong><small>{response
        ? [response.reviewedAt ? 'Revisada' : 'Pendent de revisar', submissionDate(response.submittedAt)].filter(Boolean).join(' · ')
        : 'Encara no ha respost'}</small></div>
      {response && <button className="secondary-action compact" aria-label={`Veure fitxa de ${student.name}`}
        onClick={() => onOpenResponse(response.id || response.studentId)} type="button"><Eye size={16} />Veure fitxa</button>}
    </article>)}</div>
  </section>
}
