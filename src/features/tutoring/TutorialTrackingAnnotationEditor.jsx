import { useRef, useState } from 'react'
import { ClipboardList, HeartHandshake } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { buildFamilyInterviewNote, createFamilyInterviewDraft, FAMILY_INTERVIEW_TOPICS } from '../../lib/familyInterview'
import { createStudentInterviewDraft, prepareStudentInterview } from '../../lib/studentInterviewTemplate'
import { StudentInterviewForm } from './StudentInterviewForm'
import { FAMILY_CONTACT_CHANNELS, FAMILY_CONTACT_OUTCOMES, getRecordTypeMeta, isTutorialRegistryRecord, TUTORING_AGENDA_NOTE_TYPES, TUTORING_RECORD_TYPES, TUTORING_REGISTRY_TYPES } from './tutorialTracking.js'
import './TutorialTracking.css'

const FAMILY_INTERVIEW_FIELD_LIMIT = 1400
const TUTORING_TEXT_LIMIT = 700

function FamilyInterviewTemplate({ draft, onChange, onToggleTopic }) {
  return (
    <section className="family-interview-template">
      <header>
        <HeartHandshake size={21} />
        <div>
          <strong>Guió de l’entrevista</strong>
          <span>Comença pel que funciona, escolta la família i acaba amb acords concrets.</span>
        </div>
      </header>

      <fieldset className="family-interview-topics">
        <legend>Temes que tractareu</legend>
        <div>{FAMILY_INTERVIEW_TOPICS.map((topic) => (
          <button
            aria-pressed={draft.topics.includes(topic.id)}
            className={draft.topics.includes(topic.id) ? 'active' : ''}
            key={topic.id}
            onClick={() => onToggleTopic(topic.id)}
            type="button"
          >{topic.label}</button>
        ))}</div>
      </fieldset>

      <div className="family-interview-fields">
        <label className="full">
          Motiu i objectiu de la reunió
          <textarea
            maxLength={FAMILY_INTERVIEW_FIELD_LIMIT}
            onChange={(event) => onChange('objective', event.target.value)}
            placeholder="Què volem entendre, compartir o acordar avui?"
            required
            value={draft.objective}
          />
        </label>
        <label>
          Fortaleses i evolució positiva
          <textarea
            maxLength={FAMILY_INTERVIEW_FIELD_LIMIT}
            onChange={(event) => onChange('strengths', event.target.value)}
            placeholder="Què està funcionant i quins progressos volem reconèixer?"
            value={draft.strengths}
          />
        </label>
        <label>
          Mirada del centre
          <textarea
            maxLength={FAMILY_INTERVIEW_FIELD_LIMIT}
            onChange={(event) => onChange('schoolView', event.target.value)}
            placeholder="Aprenentatge, hàbits, assistència, benestar, convivència o suports."
            value={draft.schoolView}
          />
        </label>
        <label>
          Aportacions de la família
          <textarea
            maxLength={FAMILY_INTERVIEW_FIELD_LIMIT}
            onChange={(event) => onChange('familyView', event.target.value)}
            placeholder="Què observa la família? Què li preocupa i què creu que ajuda?"
            value={draft.familyView}
          />
        </label>
        <label>
          Veu de l’alumne · si participa
          <textarea
            maxLength={FAMILY_INTERVIEW_FIELD_LIMIT}
            onChange={(event) => onChange('studentVoice', event.target.value)}
            placeholder="Com valora la situació i què es proposa?"
            value={draft.studentVoice}
          />
        </label>
      </div>

      <div className="family-interview-agreements">
        <header><ClipboardList size={17} /><div><strong>Acords i responsables</strong><span>Escriu accions petites, concretes i revisables.</span></div></header>
        <label>
          Tutor o centre
          <textarea maxLength={FAMILY_INTERVIEW_FIELD_LIMIT} onChange={(event) => onChange('schoolCommitments', event.target.value)} placeholder="Què farem des del centre?" value={draft.schoolCommitments} />
        </label>
        <label>
          Família
          <textarea maxLength={FAMILY_INTERVIEW_FIELD_LIMIT} onChange={(event) => onChange('familyCommitments', event.target.value)} placeholder="Què farà la família?" value={draft.familyCommitments} />
        </label>
        <label>
          Alumne
          <textarea maxLength={FAMILY_INTERVIEW_FIELD_LIMIT} onChange={(event) => onChange('studentCommitments', event.target.value)} placeholder="Què provarà o farà l’alumne?" value={draft.studentCommitments} />
        </label>
      </div>

      <label className="full family-interview-other">
        Altres informacions rellevants · opcional
        <textarea
          maxLength={FAMILY_INTERVIEW_FIELD_LIMIT}
          onChange={(event) => onChange('other', event.target.value)}
          placeholder="Anota només la informació educativa necessària per al seguiment."
          value={draft.other}
        />
      </label>
    </section>
  )
}

export function TutorialTrackingAnnotationEditor({ students: classStudents, studentId = '', today, onSave, onClose }) {
  const [recordForm, setRecordForm] = useState(() => ({
    agendaKind: 'work',
    contactChannel: 'phone',
    contactOutcome: 'contacted',
    contactPerson: '',
    followUpDate: '',
    familyInterview: createFamilyInterviewDraft(),
    familyInterviewEnabled: false,
    studentInterviewEnabled: false,
    studentInterviewQuestions: createStudentInterviewDraft(),
    isImportant: false,
    studentId,
    type: 'family-contact',
    date: today,
    note: '',
  }))
  const selectedRecordType = getRecordTypeMeta(recordForm.type)
  const familyInterviewActive = recordForm.type === 'family-contact' && recordForm.familyInterviewEnabled
  const studentInterviewActive = recordForm.type === 'student-interview' && recordForm.studentInterviewEnabled
  const preparedStudentInterview = studentInterviewActive
    ? prepareStudentInterview(recordForm.studentInterviewQuestions, recordForm.note)
    : null
  const preparedRecordNote = familyInterviewActive
    ? buildFamilyInterviewNote(recordForm.familyInterview)
    : preparedStudentInterview?.note || recordForm.note

  const recipient = classStudents.find(student => student.id === recordForm.studentId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const savingRef = useRef(false)
  const handleSubmitTutorialRecord = async event => {
    event.preventDefault()
    if (!recipient || !recordForm.date || savingRef.current || (isTutorialRegistryRecord(recordForm) && !preparedRecordNote.trim())) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      await onSave({
        studentId: recipient.id,
        type: recordForm.type,
        date: recordForm.date,
        note: preparedRecordNote,
        studentInterview: preparedStudentInterview?.studentInterview,
        agendaKind: recordForm.agendaKind,
        contactChannel: recordForm.type === 'family-contact' ? recordForm.contactChannel : '',
        contactOutcome: recordForm.type === 'family-contact' ? recordForm.contactOutcome : '',
        contactPerson: recordForm.type === 'family-contact' ? recordForm.contactPerson : '',
        followUpDate: isTutorialRegistryRecord(recordForm) ? recordForm.followUpDate : '',
        isImportant: isTutorialRegistryRecord(recordForm) && recordForm.isImportant,
      })
    } catch (failure) {
      setError(failure?.message || 'No s’ha pogut desar l’anotació.')
      savingRef.current = false
      setSaving(false)
      return
    }
    savingRef.current = false
    onClose()
  }

  return <Modal onClose={() => { if (!savingRef.current) onClose() }} panelClassName="tracking-annotation-dialog" title={recipient ? `Nova anotació · ${recipient.name}` : 'Nova anotació tutorial'} size="lg">
    <form className="tutorial-record-form" data-tour="tutorial-new-annotation" onSubmit={handleSubmitTutorialRecord}>
      <fieldset className="tracking-editor-fields" disabled={saving}>
        <label>
          Alumne destinatari
          <select
            onChange={(event) => setRecordForm((current) => ({ ...current, studentId: event.target.value }))}
            value={recordForm.studentId}
            required
            disabled={Boolean(studentId)}
          >
            <option value="">Tria un alumne</option>
            {classStudents.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Tipus
          <select
            className={`tutorial-record-type-select ${selectedRecordType.tone}`}
            onChange={(event) =>
              setRecordForm((current) => ({
                ...current,
                type: event.target.value,
                agendaKind: event.target.value === 'agenda' ? current.agendaKind || 'work' : current.agendaKind,
              }))
            }
            value={recordForm.type}
          >
            <optgroup label="Registre tutorial">
              {TUTORING_REGISTRY_TYPES.map((type) => (
                <option key={type.id} value={type.id}>{type.label}</option>
              ))}
            </optgroup>
            <optgroup label="Incidències i altres registres">
              {TUTORING_RECORD_TYPES.filter((type) => type.id !== 'doip').map((type) => (
                <option key={type.id} value={type.id}>{type.label}</option>
              ))}
            </optgroup>
          </select>
        </label>

        {recordForm.type === 'family-contact' && (
          <>
            <div className="family-interview-mode">
              <span>Format del registre</span>
              <div>
                <button aria-pressed={!recordForm.familyInterviewEnabled} className={!recordForm.familyInterviewEnabled ? 'active' : ''} onClick={() => setRecordForm((current) => ({ ...current, familyInterviewEnabled: false }))} type="button">Anotació breu</button>
                <button aria-pressed={recordForm.familyInterviewEnabled} className={recordForm.familyInterviewEnabled ? 'active' : ''} onClick={() => setRecordForm((current) => ({ ...current, contactChannel: 'meeting', contactOutcome: 'contacted', familyInterviewEnabled: true }))} type="button">Entrevista completa</button>
              </div>
            </div>
            <label>
              Canal
              <select
                onChange={(event) => setRecordForm((current) => ({ ...current, contactChannel: event.target.value }))}
                value={recordForm.contactChannel}
              >
                {FAMILY_CONTACT_CHANNELS.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label>
              Resultat
              <select
                onChange={(event) => setRecordForm((current) => ({ ...current, contactOutcome: event.target.value }))}
                value={recordForm.contactOutcome}
              >
                {FAMILY_CONTACT_OUTCOMES.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="full">
              {familyInterviewActive ? 'Assistents · opcional' : 'Persona de contacte · opcional'}
              <input
                onChange={(event) => setRecordForm((current) => ({ ...current, contactPerson: event.target.value }))}
                placeholder="Ex: mare, pare, tutor legal..."
                value={recordForm.contactPerson}
              />
            </label>
          </>
        )}

        {familyInterviewActive && (
          <FamilyInterviewTemplate
            draft={recordForm.familyInterview}
            onChange={(field, value) => setRecordForm((current) => ({
              ...current,
              familyInterview: { ...current.familyInterview, [field]: value },
            }))}
            onToggleTopic={(topicId) => setRecordForm((current) => ({
              ...current,
              familyInterview: {
                ...current.familyInterview,
                topics: current.familyInterview.topics.includes(topicId)
                  ? current.familyInterview.topics.filter((id) => id !== topicId)
                  : [...current.familyInterview.topics, topicId],
              },
            }))}
          />
        )}

        {recordForm.type === 'agenda' && (
          <div className="tutorial-agenda-kind-toggle">
            <span>Tipus de nota</span>
            <div>
              {TUTORING_AGENDA_NOTE_TYPES.map((type) => (
                <button
                  aria-pressed={recordForm.agendaKind === type.id}
                          className={recordForm.agendaKind === type.id ? 'active' : ''}
                  key={type.id}
                  onClick={() => setRecordForm((current) => ({ ...current, agendaKind: type.id }))}
                  type="button"
                >
                  {type.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <label>
          Data
          <input
            onChange={(event) => setRecordForm((current) => ({ ...current, date: event.target.value }))}
            type="date"
            value={recordForm.date}
            required
          />
        </label>

        {recordForm.type === 'student-interview' && (
          <button
            aria-pressed={studentInterviewActive}
            className="student-interview-template-button"
            onClick={() => setRecordForm((current) => ({ ...current, studentInterviewEnabled: !current.studentInterviewEnabled }))}
            type="button"
          >{studentInterviewActive ? 'Anotació lliure' : 'Usar plantilla'}</button>
        )}
        {studentInterviewActive && (
          <StudentInterviewForm
            additionalNote={recordForm.note}
            onAdditionalNoteChange={(note) => setRecordForm((current) => ({ ...current, note }))}
            onChange={(studentInterviewQuestions) => setRecordForm((current) => ({ ...current, studentInterviewQuestions }))}
            questions={recordForm.studentInterviewQuestions}
          />
        )}
        {!familyInterviewActive && !studentInterviewActive && <label className="full">
          Resum
          <textarea
            maxLength={TUTORING_TEXT_LIMIT}
            onChange={(event) => setRecordForm((current) => ({ ...current, note: event.target.value }))}
            placeholder={
              isTutorialRegistryRecord(recordForm)
                ? 'Què ha passat, què cal tenir present i quin acord s’ha pres?'
                : 'Motiu o observació del registre...'
            }
            required={isTutorialRegistryRecord(recordForm)}
            value={recordForm.note}
          />
        </label>}

        {isTutorialRegistryRecord(recordForm) && (
          <>
            <label>
              Proper seguiment · opcional
              <input
                min={recordForm.date}
                onInput={(event) => {
                  const followUpDate = event.currentTarget.value
                  setRecordForm((current) => ({ ...current, followUpDate }))
                }}
                type="date"
                value={recordForm.followUpDate}
              />
            </label>
            <label className="tutorial-important-toggle">
              <input
                checked={recordForm.isImportant}
                onChange={(event) => setRecordForm((current) => ({ ...current, isImportant: event.target.checked }))}
                type="checkbox"
              />
              <span>
                <strong>Destacar a «A tenir en compte»</strong>
                <small>Per a informació vigent que no s’ha de perdre dins l’historial.</small>
              </span>
            </label>
          </>
        )}

        <button className="primary-action" disabled={saving || !recipient || (isTutorialRegistryRecord(recordForm) && !preparedRecordNote.trim())} type="submit">
          {saving ? 'Desant…' : recipient ? `Desar anotació per a ${recipient.name}` : 'Desar anotació'}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  </Modal>
}
