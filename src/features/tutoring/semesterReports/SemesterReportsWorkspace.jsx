import { useMemo, useRef, useState } from 'react'
import { FileDown, Save, History, RefreshCw, Plus, X } from 'lucide-react'
import { buildSemesterReport, defaultReportConfig, detectReportCycle, getSemesterReportTutors, RECORD_LABELS, reportDateLabel } from './semesterReport.js'
import { SemesterReportDocument } from './SemesterReportDocument.jsx'
import { compactReportLayout, downloadSemesterReportsPdf } from './semesterReportPdf.js'
import './semesterReports.css'

export function SemesterReportsWorkspace({ data, tutorialClass, students, reports = [], onSaveReports, initialStudentId = '', getData }) {
  const [studentId, setStudentId] = useState(initialStudentId || students[0]?.id || '')
  const [config, setConfig] = useState(() => ({ ...defaultReportConfig(), tutors: null }))
  const [topicsByStudent, setTopicsByStudent] = useState({})
  const nextTopicId = useRef(0)
  const baseTopics = useMemo(() => config.meetingTopics.map((text, id) => ({ id: 'base-' + id, text })), [config.meetingTopics])
  const topicRows = topicsByStudent[studentId] ?? baseTopics
  const [savedId, setSavedId] = useState('')
  const [prepared, setPrepared] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const automaticTutors = getSemesterReportTutors(data, tutorialClass)
  const classCycle = config.classCycle ?? detectReportCycle(tutorialClass, data.classes)
  const student = students.find(item => item.id === studentId)
  const history = reports.filter(item => item.classId === tutorialClass.id && item.studentId === studentId).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))
  const saved = history.find(item => item.id === savedId)
  const report = saved || prepared
  const availableRecords = useMemo(() => (data.tutorialRecords || []).filter(item => item.classId === tutorialClass.id && item.studentId === studentId && item.date >= config.startDate && item.date <= config.endDate).sort((a, b) => b.date.localeCompare(a.date)), [data.tutorialRecords, tutorialClass.id, studentId, config.startDate, config.endDate])
  function change(key, value) { setConfig(current => ({ ...current, [key]: value })); setPrepared(null); setSavedId(''); setNotice(''); setError('') }
  function chooseStudent(value) { setStudentId(value); setPrepared(null); setSavedId(''); setConfig(current => ({ ...current, selectedRecordIds: [], comment: '', agreements: '', socialComment: '' })); setError(''); setNotice('') }
  function updateTopics(rows) {
    setTopicsByStudent(current => ({ ...current, [studentId]: rows }))
    setPrepared(null)
    setSavedId('')
    setError('')
    setNotice('')
  }
  function makeReport(person = student) {
    const rows = topicsByStudent[person.id] ?? baseTopics
    const draft = buildSemesterReport({
      data: { ...(getData ? getData() : data), tutorialSemesterReports: reports },
      student: person, tutorialClass,
      config: { ...config, meetingTopics: rows.map(row => row.text), tutors: config.tutors ?? automaticTutors },
    })
    compactReportLayout(draft)
    return draft
  }
  function preview() { try { setPrepared(makeReport()); setSavedId(''); setError(''); setNotice('Vista prèvia actualitzada. Encara no és una versió guardada.') } catch (e) { setError(e.message) } }
  async function saveAndDownload(all = false, download = true) {
    setBusy(true); setError(''); setNotice('')
    try {
      if (saved && !all) { if (download) await downloadSemesterReportsPdf([saved]); return }
      const people = all ? students : [student]
      const drafts = people.map(person => !all && prepared ? prepared : makeReport(person))
      const versions = await onSaveReports(drafts)
      const selected = versions.find(item => item.studentId === studentId)
      if (selected) { setSavedId(selected.id); setPrepared(null) }
      setNotice(`${versions.length === 1 ? 'Versió guardada' : `${versions.length} versions guardades`}. Es conserven les dades d’aquest moment per a la comparació futura.`)
      if (download) await downloadSemesterReportsPdf(versions)
    } catch (e) { setError(e.message || 'No s’ha pogut completar l’operació. Revisa l’historial abans de tornar a guardar.') }
    finally { setBusy(false) }
  }
  return <div className="semester-workspace">
    <div className="semester-editor">
      <header><span className="semester-eyebrow">REUNIÓ AMB LA FAMÍLIA</span><h2>Informe semestral</h2><p>Prepara el document, revisa’l i guarda una versió amb les dades de la reunió.</p></header>
      <p className="semester-muted">PDF d’una sola pàgina per alumne. La graella mostra totes les notes; els textos llargs s’abreugen amb punts suspensius per ajustar-los al full. El detall complet es conserva a la versió guardada.</p>
      <label>Cicle de la tutoria
        <select value={classCycle ?? ''} disabled={busy} onChange={event => change('classCycle', Number(event.target.value))}>
          <option value="" disabled>Tria el cicle</option>
          <option value={1}>1r cicle (SG)</option>
          <option value={2}>2n cicle (PI)</option>
        </select>
      </label>
      <section className="semester-bulk-actions" aria-label="Informes de tot el grup"><button type="button" className="primary-action" disabled={busy || !students.length || !classCycle} onClick={() => saveAndDownload(true)}><FileDown size={17} />{busy ? 'Preparant…' : `Guardar i descarregar tot el grup (${students.length})`}</button><p>Un PDF conjunt amb una pàgina per alumne. S’hi apliquen les dates, els tutors i els textos comuns que indiquis a sota.</p></section>
      <label>Alumne<select aria-label="Alumne" value={studentId} onChange={e => chooseStudent(e.target.value)} disabled={busy}>{students.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <div className="semester-fields">
        <label>Curs<input value={config.schoolYear} onChange={e => change('schoolYear', e.target.value)} placeholder="2026-2027" /></label>
        <label>Semestre<select aria-label="Semestre" value={config.semester} onChange={e => change('semester', Number(e.target.value))}><option value={1}>Primer semestre</option><option value={2}>Segon semestre</option></select></label>
        <label>Moment<select aria-label="Moment" value={config.moment} onChange={e => change('moment', e.target.value)}><option value="mid">Mitjan semestre</option><option value="end">Tancament de semestre</option></select></label>
        <label>Data de la reunió<input type="date" value={config.meetingDate} onChange={e => change('meetingDate', e.target.value)} /></label>
        <label>Inici del seguiment<input type="date" value={config.startDate} onChange={e => change('startDate', e.target.value)} /></label>
        <label>Data de tall<input type="date" value={config.endDate} onChange={e => change('endDate', e.target.value)} /></label>
      </div>
      <p className="semester-muted">Les notes són les disponibles ara. Les dates delimiten el seguiment; per recuperar notes d’una reunió anterior, obre’n la versió guardada.</p>
      <label>Tutors del centre<input value={config.tutors ?? automaticTutors} maxLength={400} onChange={e => change('tutors', e.target.value)} placeholder="Tutor/a i cotutor/a" /></label>
      <label>Valoració del tutor · opcional<textarea value={config.comment} maxLength={360} onChange={e => change('comment', e.target.value)} placeholder="Fortaleses, progressos i aspectes que cal acompanyar…" /></label>
      <label>Font del resum social<select aria-label="Font del resum social" value={config.socialMomentId || 'current'} onChange={e => change('socialMomentId', e.target.value)}><option value="current">Relacions actuals disponibles</option>{(data.tutorialSociometricMoments || []).filter(item => item.classId === tutorialClass.id && item.capturedAt?.slice(0, 10) <= config.endDate).map(item => <option key={item.id} value={item.id}>{item.label} · {reportDateLabel(item.capturedAt.slice(0, 10))}</option>)}</select></label>
      <label>Resum social propi · opcional<textarea value={config.socialComment || ''} maxLength={280} onChange={e => change('socialComment', e.target.value)} placeholder="Si el deixes buit, es prepara una síntesi descriptiva amb tacte a partir dels vincles registrats." /></label>
      <label className="semester-check"><input type="checkbox" checked={config.showPositiveNames} onChange={e => change('showPositiveNames', e.target.checked)} />Incloure companys amb vincles positius de treball o afinitat per comentar-ho a la reunió.</label>
      <label className="semester-check"><input type="checkbox" checked={config.showSupportNames} onChange={e => change('showSupportNames', e.target.checked)} />Incloure els noms dels companys amb vincles per acompanyar.</label>
      <details><summary>Informacions tutorials que vols compartir ({config.selectedRecordIds.length})</summary><p className="semester-muted">Els recomptes del període s’inclouen automàticament. Selecciona només els comentaris que vulguis incorporar al document familiar.</p>{availableRecords.length ? availableRecords.map(item => <label key={item.id} className="semester-evidence"><input type="checkbox" checked={config.selectedRecordIds.includes(item.id)} onChange={e => change('selectedRecordIds', e.target.checked ? [...config.selectedRecordIds, item.id] : config.selectedRecordIds.filter(id => id !== item.id))} /><span><strong>{reportDateLabel(item.date)} · {RECORD_LABELS[item.type] || 'Seguiment'}</strong><small>{item.note || 'Sense comentari'}</small></span></label>) : <p>No hi ha registres en aquest període.</p>}</details>
      <fieldset className="semester-topics" disabled={busy || !student}>
        <legend>Punts a tractar</legend>
        {topicRows.map((row, index) => <div className="semester-topic-row" key={row.id}>
          <input aria-label={`Punt ${index + 1}`} placeholder={`Punt ${index + 1}`} maxLength={240} value={row.text}
            onChange={event => updateTopics(topicRows.map(item => item.id === row.id ? { ...item, text: event.target.value } : item))} />
          <button type="button" className="secondary-action" aria-label={`Treu el punt ${index + 1}`}
            onClick={() => updateTopics(topicRows.filter(item => item.id !== row.id))}><X size={15} /></button>
        </div>)}
        <button type="button" className="secondary-action" onClick={() => updateTopics([...topicRows, { id: ++nextTopicId.current, text: '' }])}>
          <Plus size={15} />Afegeix un punt
        </button>
      </fieldset>
      <label>Acords preparats · opcional<textarea value={config.agreements} maxLength={200} onChange={e => change('agreements', e.target.value)} placeholder="Acords previs que vulguis portar escrits. El PDF reserva espai al mateix full per als acords manuscrits i les signatures." /></label>
      <label>Data de revisió dels acords<input type="date" value={config.reviewDate} onChange={e => change('reviewDate', e.target.value)} /></label>
      <div className="semester-actions"><button type="button" className="secondary-action" disabled={busy || !student || !classCycle} onClick={preview}><RefreshCw size={16} />Preparar vista prèvia</button><button type="button" className="secondary-action" disabled={busy || !student || !classCycle || Boolean(saved)} onClick={() => saveAndDownload(false, false)}><Save size={16} />Guardar versió</button><button type="button" className="primary-action" disabled={busy || !student || (!saved && !classCycle)} onClick={() => saveAndDownload()}><FileDown size={16} />{busy ? 'Preparant…' : saved ? 'Descarregar aquest PDF' : 'Guardar i descarregar PDF'}</button></div>
      <section className="semester-history"><h3><History size={17} />Versions guardades</h3><select aria-label="Versió guardada" value={savedId} disabled={busy} onChange={e => { setSavedId(e.target.value); setPrepared(null); setError(''); setNotice('') }}><option value="">Nova versió amb dades actuals</option>{history.map(item => <option key={item.id} value={item.id}>{item.schoolYear} · S{item.semester} · {item.moment === 'end' ? 'Tancament' : 'Mitjan semestre'} · v{item.version} · {reportDateLabel(item.endDate)}</option>)}</select><p className="semester-muted">Les versions anteriors es conserven. Al segon semestre es compara amb l’últim tancament guardat del primer; si no n’hi ha, amb l’últim seguiment.</p></section>
      {notice && <p role="status" className="semester-notice">{notice}</p>}{error && <p role="alert" className="semester-error">{error}</p>}
    </div>
    <div className="semester-preview">{report ? <SemesterReportDocument report={report} /> : <div className="semester-empty"><FileDown size={32} /><h3>Document de la reunió</h3><p>Tria el període i prepara la vista prèvia. Una pàgina per alumne: graella compacta de notes, formatget, resums, acords i signatures.</p></div>}</div>
  </div>
}

