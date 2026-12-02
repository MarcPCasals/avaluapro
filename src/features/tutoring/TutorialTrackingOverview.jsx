import { useMemo, useState } from 'react'
import { CalendarClock, NotebookPen, Search, Star } from 'lucide-react'
import { formatAbsenceHours } from '../../lib/attendance.js'
import { getRecordTypeMeta, isTutorialRegistryRecord, formatTrackingDate } from './tutorialTracking.js'
import './TutorialTracking.css'

const normalizeName = value => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('ca').trim()

export function TutorialTrackingOverview({ rows, today, onOpenStudent, onAnnotate }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [showAll, setShowAll] = useState(false)
  const students = useMemo(() => rows.map(row => {
    const registry = row.records.filter(isTutorialRegistryRecord)
    return {
      ...row,
      pendingRecords: registry.filter(record => record.followUpDate && record.followUpStatus !== 'done'),
      importantRecords: registry.filter(record => record.isImportant && record.followUpStatus !== 'done'),
    }
  }).sort((a, b) => a.student.name.localeCompare(b.student.name, 'ca')), [rows])
  const actions = useMemo(() => students.flatMap(row =>
    [...row.pendingRecords, ...row.importantRecords.filter(record => !record.followUpDate)]
      .map(record => ({ student: row.student, record }))
  ).sort((a, b) => {
    const due = String(a.record.followUpDate || '9999').localeCompare(b.record.followUpDate || '9999')
    return due || String(b.record.date || '').localeCompare(a.record.date || '') || a.student.name.localeCompare(b.student.name, 'ca')
  }), [students])
  const words = normalizeName(search).split(/\s+/).filter(Boolean)
  const matches = students.filter(row => words.every(word => normalizeName(row.student.name).includes(word)) && (
    filter === 'all' || (filter === 'pending' && row.pendingRecords.length) ||
    (filter === 'important' && row.importantRecords.length) || (filter === 'recorded' && row.records.length) ||
    (filter === 'absent' && row.absenceHours > 0)
  ))

  return <div className="tutorial-tracking-overview">
    <section className="tracking-task-list">
      <h3>Actuacions pendents i destacades <small>{actions.length}</small></h3>
      <div className="tracking-followup-scroll" role="region" aria-label="Llista d’actuacions pendents i destacades" tabIndex={0}>
        {actions.length === 0 && <p>Cap seguiment pendent ni cap anotació destacada.</p>}
        {(showAll ? actions : actions.slice(0, 4)).map(({ student, record }) =>
          <button className="tracking-followup" type="button" key={record.id} onClick={() => onOpenStudent(student.id, record.id)}>
            {record.followUpDate ? <CalendarClock size={18} aria-hidden="true" /> : <Star size={18} aria-hidden="true" />}
            <span><strong>{student.name}</strong><small>{getRecordTypeMeta(record.type).label}</small></span>
            {record.followUpDate && <span className={record.followUpDate < today ? 'tracking-due overdue' : 'tracking-due'}>
              {record.followUpDate < today ? 'Vençut · ' : record.followUpDate === today ? 'Avui · ' : ''}{formatTrackingDate(record.followUpDate)}
            </span>}
            {record.isImportant && <span className="tracking-important">Destacat</span>}
          </button>)}
      </div>
      {actions.length > 4 && <button className="tracking-show-all" type="button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
        {showAll ? 'Mostrar-ne menys' : `Veure les ${actions.length} actuacions`}
      </button>}
    </section>
    <section className="tracking-roster" aria-label="Registre per alumne" data-tour="tutorial-registry">
      <h3>Registre per alumne</h3>
      <div className="tracking-roster-controls">
        <label><span><Search size={15} aria-hidden="true" /> Cerca per nom</span>
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <label><span>Mostrar</span><select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">Tot l’alumnat</option><option value="pending">Amb seguiment pendent</option>
          <option value="important">Amb anotacions destacades</option><option value="recorded">Amb registres</option>
          <option value="absent">Amb absències</option>
        </select></label>
      </div>
      <p className="tracking-match-count" role="status">{matches.length} de {students.length} alumnes</p>
      <div className="tracking-roster-scroll" role="region" aria-label="Llista d’alumnes" tabIndex={0}>
        {matches.length === 0 && <p>{!students.length ? 'Aquesta classe encara no té alumnes vinculats.' : 'Cap alumne coincideix amb la cerca i el filtre.'}</p>}
        <ul>{matches.map(row => <li key={row.student.id}>
          <button type="button" className="tracking-student-access" onClick={() => onOpenStudent(row.student.id)}>
            <span><strong>{row.student.name}</strong>{row.student.halfGroup && <small>{row.student.halfGroup}</small>}</span>
            <span className="tracking-student-facts">
              {row.pendingRecords.length > 0 && <span>{row.pendingRecords.length} pendent{row.pendingRecords.length > 1 ? 's' : ''}</span>}
              {row.importantRecords.length > 0 && <span className="tracking-important">Destacat</span>}
              {row.absenceHours > 0 && <span>{formatAbsenceHours(row.absenceHours)} d’absència</span>}
              <span>{row.records.length ? `${row.records.length} registre${row.records.length === 1 ? '' : 's'}` : 'Sense registres'}</span>
            </span>
          </button>
          <button type="button" className="tracking-annotate" onClick={() => onAnnotate(row.student.id)} aria-label={`Nova anotació per a ${row.student.name}`}>
            <NotebookPen aria-hidden="true" size={17} /> Anotar
          </button>
        </li>)}</ul>
      </div>
    </section>
  </div>
}
