import { useMemo, useRef, useState } from 'react'
import { FileDown, Save, Plus, X } from 'lucide-react'
import {
  buildSemesterAudienceReports, defaultReportConfig, detectReportCycle, getSemesterReportTutors,
  RECORD_LABELS, reportDateLabel,
} from './semesterReport.js'
import { SemesterReportDocument } from './SemesterReportDocument.jsx'
import { SemesterReportAgreementsEditor } from './SemesterReportAgreementsEditor.jsx'
import { SemesterReportStudentPicker } from './SemesterReportStudentPicker.jsx'
import { compactReportLayout, downloadSemesterReportsPdf } from './semesterReportPdf.js'
import './semesterReports.css'

export function SemesterReportsWorkspace({ data, tutorialClass, students, reports = [], onSaveReports, initialStudentId = '', getData }) {
  const [audience, setAudience] = useState('student')
  const [chosenStudentId, setStudentId] = useState(initialStudentId)
  // Una cerca pendent (null) no ha de seleccionar automàticament el primer alumne.
  const studentId = chosenStudentId === null ? ''
    : students.some(person => person.id === chosenStudentId) ? chosenStudentId : students[0]?.id || ''
  const [config, setConfig] = useState(() => ({ ...defaultReportConfig(), tutors: null }))
  const [individualContent, setIndividualContent] = useState({})
  const [groupContent, setGroupContent] = useState({})
  const nextTopicId = useRef(0)
  const baseTopics = useMemo(() => config.meetingTopics.map((text, id) => ({ id: 'base-' + id, text })), [config.meetingTopics])
  const [savedId, setSavedId] = useState('')
  const [savedVersions, setSavedVersions] = useState([])
  const [prepared, setPrepared] = useState([])
  const inProgress = useRef(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [agreementTarget, setAgreementTarget] = useState(null)
  const group = audience === 'group'
  const automaticTutors = getSemesterReportTutors(data, tutorialClass)
  const classCycle = config.classCycle ?? detectReportCycle(tutorialClass, data.classes)
  const student = students.find(item => item.id === studentId)
  const history = reports.filter(item => item.classId === tutorialClass.id && item.studentId === studentId)
    .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
  const historical = history.find(item => item.id === savedId)
  const visiblePeople = group ? students : [student].filter(Boolean)
  const matchesAudience = versions => versions.length === visiblePeople.length &&
    versions.every(version => visiblePeople.some(person => person.id === version.studentId))
  const currentSaved = matchesAudience(savedVersions) ? savedVersions : []
  const currentPrepared = matchesAudience(prepared) ? prepared : []
  const downloads = historical ? [historical] : currentSaved
  const report = (downloads.length ? downloads : currentPrepared).find(item => item.studentId === studentId)
  const fields = { ...config, ...(group ? groupContent : individualContent[studentId]) }
  const topicRows = fields.topicRows ?? baseTopics
  const selectedRecordIds = individualContent[studentId]?.selectedRecordIds || []
  const availableRecords = useMemo(() => (data.tutorialRecords || [])
    .filter(item => item.classId === tutorialClass.id && item.studentId === studentId && item.date >= config.startDate && item.date <= config.endDate)
    .sort((a, b) => b.date.localeCompare(a.date)), [data.tutorialRecords, tutorialClass.id, studentId, config.startDate, config.endDate])

  function resetOutput() {
    setPrepared([])
    setSavedVersions([])
    setSavedId('')
    setNotice('')
    setError('')
  }

  function change(key, value) {
    setConfig(current => ({ ...current, [key]: value }))
    resetOutput()
  }

  function changeContent(key, value) {
    if (group && key !== 'selectedRecordIds') {
      setGroupContent(current => ({ ...current, [key]: value }))
    } else {
      setIndividualContent(current => ({ ...current, [studentId]: { ...current[studentId], [key]: value } }))
    }
    resetOutput()
  }

  function chooseStudent(id) {
    setStudentId(id)
    if (!group && id !== studentId) resetOutput()
  }

  function changeStudentAgreement(key, value) {
    setIndividualContent(current => ({ ...current, [studentId]: { ...current[studentId], [key]: value } }))
    resetOutput()
  }

  async function saveAgreements(changes) {
    const [saved] = await onSaveReports([{ ...agreementTarget, ...changes }])
    if (!saved) throw new Error('No s’han pogut desar els acords.')
    setSavedVersions(current => current.length
      ? current.map(version => version.studentId === saved.studentId ? saved : version)
      : [saved])
    setPrepared([])
    setSavedId(group ? '' : saved.id)
    setIndividualContent(current => ({ ...current, [saved.studentId]: { ...current[saved.studentId], ...changes } }))
    setAgreementTarget(null)
    setError('')
    setNotice(`Acords de ${saved.studentName} desats a la versió ${saved.version}.`)
  }

  function makeReports() {
    const currentData = { ...(getData ? getData() : data), tutorialSemesterReports: reports }
    const drafts = buildSemesterAudienceReports({
      data: currentData, tutorialClass, people: visiblePeople, config,
      commonContent: group ? groupContent : {}, individualContent,
      tutors: config.tutors ?? automaticTutors,
    })
    drafts.forEach(draft => compactReportLayout(draft))
    return drafts
  }

  function preview() {
    try {
      setPrepared(makeReports())
      setSavedVersions([])
      setSavedId('')
      setError('')
      setNotice('Vista prèvia preparada. Encara no s’ha desat cap versió.')
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function saveReports(download) {
    if (inProgress.current) return
    inProgress.current = true
    setBusy(true)
    setError('')
    setNotice('')
    let versions = downloads
    try {
      if (!versions.length) {
        versions = await onSaveReports(currentPrepared.length ? currentPrepared : makeReports())
        setSavedVersions(versions)
        setPrepared([])
        setNotice(versions.length === 1 ? 'Versió desada.' : `${versions.length} versions desades.`)
      }
      if (download) await downloadSemesterReportsPdf(versions)
    } catch (cause) {
      setError(versions.length
        ? 'Les versions estan desades. Torna a descarregar el PDF.'
        : cause.message || 'No s’han pogut desar les versions.')
    } finally {
      inProgress.current = false
      setBusy(false)
    }
  }

  const groupLabel = `Tot el grup (${students.length})`
  const canPrepare = Boolean(student && classCycle)
  const pdfLabel = downloads.length ? 'Descarregar PDF' : 'Desar i descarregar PDF'

  return (
    <div className="semester-workspace">
      <fieldset className="semester-editor semester-editor-fields" disabled={busy}>
        <label>Per a qui prepares l’informe?
          <select value={audience} onChange={event => { setAudience(event.target.value); resetOutput() }}>
            <option value="student">Un alumne</option>
            <option value="group">{groupLabel}</option>
          </select>
        </label>
        <SemesterReportStudentPicker students={students} value={studentId} onChange={chooseStudent}
          label={group ? 'Informe que vols revisar' : 'Alumne'} />

        {!group && history.length > 0 && (
          <label>Versió de l’informe
            <select value={savedId} onChange={event => { resetOutput(); setSavedId(event.target.value) }}>
              <option value="">Nova versió amb dades actuals</option>
              {history.map(item => <option key={item.id} value={item.id}>
                {item.schoolYear} · S{item.semester} · {item.moment === 'end' ? 'Tancament' : 'Mitjan semestre'} · v{item.version} · {reportDateLabel(item.endDate)}
              </option>)}
            </select>
          </label>
        )}

        {historical ? (
          <p className="semester-muted">Versió {historical.version} · Reunió del {reportDateLabel(historical.meetingDate)} · Seguiment del {reportDateLabel(historical.startDate)} al {reportDateLabel(historical.endDate)}.</p>
        ) : (
          <>
            <div className="semester-fields" role="group" aria-label="Període de l’informe">
              <label>Curs<input value={config.schoolYear} onChange={event => change('schoolYear', event.target.value)} placeholder="2026-2027" /></label>
              <label>Semestre<select value={config.semester} onChange={event => change('semester', Number(event.target.value))}><option value={1}>Primer semestre</option><option value={2}>Segon semestre</option></select></label>
              <label>Moment<select value={config.moment} onChange={event => change('moment', event.target.value)}><option value="mid">Mitjan semestre</option><option value="end">Tancament de semestre</option></select></label>
              <label>Cicle de la tutoria
                <select value={classCycle ?? ''} onChange={event => change('classCycle', Number(event.target.value))}>
                  <option value="" disabled>Tria el cicle</option><option value={1}>1r cicle (SG)</option><option value={2}>2n cicle (PI)</option>
                </select>
              </label>
              <label>Inici del seguiment<input type="date" value={config.startDate} onChange={event => change('startDate', event.target.value)} /></label>
              <label>Data de tall<input type="date" value={config.endDate} onChange={event => change('endDate', event.target.value)} /></label>
              <label>Data de la reunió<input type="date" value={config.meetingDate} onChange={event => change('meetingDate', event.target.value)} /></label>
            </div>
            <p className="semester-muted">Les dates delimiten el seguiment. Les notes són les disponibles ara. Les versions desades conserven les dades de cada reunió.</p>
            <details className="semester-customize">
              <summary>{group ? 'Textos comuns i contingut per a les famílies' : 'Contingut per a la família'}</summary>
              <div>
                {group && <p className="semester-muted">Els textos comuns s’apliquen als {students.length} informes. Si has personalitzat un camp per a un alumne, el seu informe conserva el text individual.</p>}
                <label>Tutors del centre<input value={config.tutors ?? automaticTutors} maxLength={400} onChange={event => change('tutors', event.target.value)} /></label>
                <label>{group ? 'Valoració comuna del tutor' : 'Valoració del tutor'} · opcional<textarea value={fields.comment} maxLength={360} onChange={event => changeContent('comment', event.target.value)} /></label>
                <label>Font del resum social
                  <select value={fields.socialMomentId || 'current'} onChange={event => changeContent('socialMomentId', event.target.value)}>
                    <option value="current">Relacions actuals disponibles</option>
                    {(data.tutorialSociometricMoments || []).filter(item => item.classId === tutorialClass.id && item.capturedAt?.slice(0, 10) <= config.endDate).map(item =>
                      <option key={item.id} value={item.id}>{item.label} · {reportDateLabel(item.capturedAt.slice(0, 10))}</option>)}
                  </select>
                </label>
                <label>{group ? 'Resum social comú' : 'Resum social propi'} · opcional<textarea value={fields.socialComment || ''} maxLength={280} onChange={event => changeContent('socialComment', event.target.value)} placeholder="En blanc, s’utilitza la síntesi dels vincles de cada alumne." /></label>
                <label className="semester-check"><input type="checkbox" checked={fields.showPositiveNames} onChange={event => changeContent('showPositiveNames', event.target.checked)} />Incloure els noms dels companys amb vincles positius de treball o afinitat.</label>
                <label className="semester-check"><input type="checkbox" checked={fields.showSupportNames} onChange={event => changeContent('showSupportNames', event.target.checked)} />Incloure els noms dels companys amb vincles per acompanyar.</label>
                <details>
                  <summary>Comentaris que vols compartir amb la família de {student?.name} ({availableRecords.filter(item => selectedRecordIds.includes(item.id)).length})</summary>
                  <p className="semester-muted">Els recomptes del període s’inclouen automàticament. Tria quins comentaris hi vols afegir.</p>
                  {availableRecords.length ? availableRecords.map(item => (
                    <label key={item.id} className="semester-evidence">
                      <input type="checkbox" checked={selectedRecordIds.includes(item.id)} onChange={event => changeContent('selectedRecordIds', event.target.checked ? [...selectedRecordIds, item.id] : selectedRecordIds.filter(id => id !== item.id))} />
                      <span><strong>{reportDateLabel(item.date)} · {RECORD_LABELS[item.type] || 'Seguiment'}</strong><small>{item.note || 'Sense comentari'}</small></span>
                    </label>
                  )) : <p>No hi ha registres en aquest període.</p>}
                </details>
                <fieldset className="semester-topics" disabled={!student}>
                  <legend>{group ? 'Punts comuns a tractar' : 'Punts a tractar'}</legend>
                  {topicRows.map((row, index) => (
                    <div className="semester-topic-row" key={row.id}>
                      <input aria-label={`Punt ${index + 1}`} maxLength={240} value={row.text} onChange={event => changeContent('topicRows', topicRows.map(item => item.id === row.id ? { ...item, text: event.target.value } : item))} />
                      <button type="button" className="secondary-action" aria-label={`Treu el punt ${index + 1}`} onClick={() => changeContent('topicRows', topicRows.filter(item => item.id !== row.id))}><X size={15} /></button>
                    </div>
                  ))}
                  <button type="button" className="secondary-action" onClick={() => changeContent('topicRows', [...topicRows, { id: ++nextTopicId.current, text: '' }])}><Plus size={15} />Afegeix un punt</button>
                </fieldset>
              </div>
            </details>
            {config.semester === 2 && <p className="semester-muted">Es compara amb l’últim tancament desat del primer semestre o, si no n’hi ha, amb l’últim seguiment.</p>}
          </>
        )}

        {downloads.length > 0 && report ? (
          <section className="semester-agreements-entry" aria-label={`Acords de ${student?.name}`}>
            <h3>Acords i resposta de {student?.name}</h3>
            <p className="semester-agreements-text">{report.agreements || 'Encara no hi ha acords registrats en aquesta versió.'}</p>
            <button className="secondary-action" type="button" onClick={() => setAgreementTarget(report)}>
              {report.agreements?.trim() ? 'Editar acords i resposta' : 'Registrar acords i resposta'}
            </button>
          </section>
        ) : (
          <section className="semester-agreements-entry">
            <label>Acords i resposta de {student?.name || 'l’alumne'}
              <textarea disabled={!student} maxLength={5000} rows={5} value={individualContent[studentId]?.agreements || ''}
                onChange={event => changeStudentAgreement('agreements', event.target.value)}
                placeholder="Què s’ha acordat i quina resposta ha donat l’alumne?" />
            </label>
            <label>Data de revisió dels acords<input disabled={!student} type="date" value={individualContent[studentId]?.reviewDate || ''}
              onChange={event => changeStudentAgreement('reviewDate', event.target.value)} /></label>
            <p className="semester-muted">El text queda desat amb l’informe de {student?.name || 'l’alumne'}.</p>
          </section>
        )}

        {group && <p className="semester-batch-count">{students.length} informes · Un PDF conjunt amb una pàgina per alumne.</p>}
        <div className="semester-actions">
          {!historical && <>
            <button type="button" className="secondary-action" disabled={!canPrepare} onClick={preview}>{currentSaved.length ? 'Preparar nova versió' : 'Preparar vista prèvia'}</button>
            <button type="button" className="secondary-action" disabled={!canPrepare || currentSaved.length > 0} onClick={() => saveReports(false)}>
              <Save size={16} />{group ? `Desar ${students.length} versions` : 'Desar versió'}
            </button>
          </>}
          <button type="button" className="primary-action" disabled={!student || (!downloads.length && !canPrepare)} onClick={() => saveReports(true)}>
            <FileDown size={16} />{busy ? 'Preparant…' : pdfLabel}
          </button>
        </div>
        {notice && <p role="status" className="semester-notice">{notice}</p>}
        {error && <p role="alert" className="semester-error">{error}</p>}
      </fieldset>
      <div className="semester-preview">
        {report ? <SemesterReportDocument report={report} /> : (
          <div className="semester-empty">
            <FileDown size={28} aria-hidden="true" />
            <h3>Vista prèvia de l’informe</h3>
            <p>Revisa les notes, el seguiment, els acords i les signatures abans de desar. Els textos llargs s’abreugen al PDF d’una pàgina i es conserven sencers a la versió desada.</p>
          </div>
        )}
      </div>
      {agreementTarget && <SemesterReportAgreementsEditor report={agreementTarget} onSave={saveAgreements} onClose={() => setAgreementTarget(null)} />}
    </div>
  )
}
