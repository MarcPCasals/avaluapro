import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Star, Trash2 } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { formatAbsenceDateTime, formatAbsenceHours } from '../../lib/attendance.js'
import { StudentInterviewAnswers } from './StudentInterviewForm'
import { FAMILY_CONTACT_CHANNELS, FAMILY_CONTACT_OUTCOMES, formatTrackingDate, getRecordTypeMeta, isTutorialRegistryRecord } from './tutorialTracking.js'
import './TutorialTracking.css'

export function TutorialTrackingStudentDetail({ focusRecordId, onAnnotate, onClose, onDelete, onDoip, onExemptions, onModified, onReport, onUpdate, row }) {
  const [filter, setFilter] = useState('')
  const focusedRecord = useRef(null)
  useEffect(() => {
    if (!focusRecordId) return
    const frame = requestAnimationFrame(() => focusedRecord.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [focusRecordId])
  const records = [...row.records].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  const visible = records.filter(record => !filter ||
    (filter === 'pending' && record.followUpDate && record.followUpStatus !== 'done') ||
    (filter === 'important' && record.isImportant && record.followUpStatus !== 'done') ||
    (filter === 'discipline' && !isTutorialRegistryRecord(record)))
  return (
    <Modal onClose={onClose} size="lg" title={`Seguiment de ${row.student.name}`}>
      <div className="tutorial-record-modal tracking-student-detail">
        <div className="tracking-detail-links">
          <button type="button" className="tutoring-tool-primary" onClick={() => onAnnotate(row.student.id)}>Nova anotació per a {row.student.name}</button>
          {onDoip && <button type="button" onClick={() => onDoip(row.student.id)}>DOIPs de {row.student.name}</button>}
        </div>
        {(onModified || onExemptions || onReport) && <details>
          <summary>Adaptacions i informe individual</summary>
          <div className="tracking-detail-links">
            {onModified && <button type="button" onClick={() => onModified(row.student.id)}>Competències modificades</button>}
            {onExemptions && <button type="button" onClick={() => onExemptions(row.student.id)}>Exempcions</button>}
            {onReport && <button type="button" onClick={() => onReport(row.student.id)}>Informe tutorial</button>}
          </div>
        </details>}
        <details>
          <summary>Absències registrades · {formatAbsenceHours(row.absenceHours)}</summary>
          {row.absenceRecords?.length ? <ul className="tracking-absence-history">{row.absenceRecords.map(record =>
            <li key={record.id}>{formatAbsenceDateTime(record)} · {formatAbsenceHours(Number(record.hours) || 1)}</li>)}</ul> : <p>Cap absència registrada.</p>}
        </details>
        <label>Historial de {row.student.name} <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">Tots els registres ({records.length})</option><option value="pending">Seguiments pendents</option>
          <option value="important">Anotacions destacades</option><option value="discipline">Incidències i altres registres</option>
        </select></label>
        {visible.length === 0 ? <div className="empty-state compact">{records.length ? 'Cap registre coincideix amb el filtre.' : 'Encara no hi ha registres per a aquest alumne.'}</div> :
          <div className="tutorial-record-history">{visible.map(record => {
            const typeMeta = getRecordTypeMeta(record.type)
            const channel = record.type === 'family-contact' && FAMILY_CONTACT_CHANNELS.find((item) => item.id === record.contactChannel)?.label
            const outcome = record.type === 'family-contact' && FAMILY_CONTACT_OUTCOMES.find((item) => item.id === record.contactOutcome)?.label
            return (
              <article className={`tutorial-record-entry ${typeMeta.tone}`} data-search-record={record.id} tabIndex={-1} ref={record.id === focusRecordId ? focusedRecord : undefined} key={record.id}>
                <div>
                  <strong>{typeMeta.label}</strong>
                  <span>
                    {formatTrackingDate(record.date)}
                    {channel ? ` · ${channel}` : ''}
                    {record.type === 'family-contact' && record.contactPerson ? ` · ${record.contactPerson}` : ''}
                    {outcome ? ` · ${outcome}` : ''}
                  </span>
                  {record.studentInterview ? <StudentInterviewAnswers interview={record.studentInterview} /> : <p>{record.note || 'Sense comentari afegit.'}</p>}
                  {record.followUpDate && (
                    <span className={`tutorial-follow-up ${record.followUpStatus === 'done' ? 'done' : ''}`}>
                      {record.followUpStatus === 'done' ? 'Seguiment completat' : `Seguiment: ${formatTrackingDate(record.followUpDate)}`}
                    </span>
                  )}
                  {record.authorName && <small>Registrat per {record.authorName}</small>}
                </div>
                <div className="tutorial-record-entry-actions">
                  {onUpdate && isTutorialRegistryRecord(record) && <button
                    className={`icon-button subtle ${record.isImportant ? 'active' : ''}`}
                    onClick={() => onUpdate(record.id, { isImportant: !record.isImportant })}
                    aria-pressed={Boolean(record.isImportant)}
                    title={record.isImportant ? 'Deixar de destacar' : 'Destacar com a informació important'}
                    type="button"
                  >
                    <Star size={16} />
                  </button>}
                  {onUpdate && record.followUpDate && (
                    <button
                      className={`icon-button subtle ${record.followUpStatus === 'done' ? 'active' : ''}`}
                      onClick={() =>
                        onUpdate(record.id, {
                          followUpStatus: record.followUpStatus === 'done' ? 'pending' : 'done',
                        })
                      }
                      title={record.followUpStatus === 'done' ? 'Reobrir seguiment' : 'Marcar seguiment com a completat'}
                      type="button"
                    >
                      <CheckCircle2 size={16} />
                    </button>
                  )}
                  {onDelete && <button
                    className="icon-button danger subtle"
                    onClick={() => onDelete(record.id)}
                    title="Eliminar registre"
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>}
                </div>
              </article>
            )
          })}</div>}
      </div>
    </Modal>
  )
}
