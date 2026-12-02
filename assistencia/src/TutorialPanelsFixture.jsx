import { useState } from 'react'
import { Modal } from '../../src/components/Modal'
import { GRADE_OPTIONS, gradeClassName } from '../../src/lib/grades'
import { TutorialEvaluationWorkspace } from '../../src/features/tutoring/TutorialEvaluationWorkspace'
import { StudentProfileResponsesView } from '../../src/features/tutoring/StudentProfileResponsesView'
import { TutorialTrackingStudentDetail } from '../../src/features/tutoring/TutorialTrackingStudentDetail'
import { getStudentAbsenceHours, getStudentAbsenceRecords } from '../../src/lib/attendance.js'
import { TutorialTrackingOverview } from '../../src/features/tutoring/TutorialTrackingOverview'
import { TutorialTrackingAnnotationEditor } from '../../src/features/tutoring/TutorialTrackingAnnotationEditor'
import { getRecordTypeMeta } from '../../src/features/tutoring/tutorialTracking'
import { TutoringToolHeader } from '../../src/features/tutoring/TutoringToolHeader'
import { SemesterReportsWorkspace } from '../../src/features/tutoring/semesterReports/SemesterReportsWorkspace'
import { prepareSemesterReportVersion } from '../../src/features/tutoring/semesterReports/semesterReport.js'

const fixtureDate = '2026-10-08'
const editableGrades = ['A', 'B', 'C', 'D']
const grades = GRADE_OPTIONS.filter(Boolean)

export function TutorialFamilyReportFixture({ students, classLabel }) {
  const [reports, setReports] = useState([])
  const tutorialClass = { id: 'synthetic-family-tutoring', name: classLabel, subject: 'Tutoria', tutorialLinkedClassId: 'synthetic-family-class' }
  const people = students.map(student => ({ ...student, classId: 'synthetic-family-class' }))
  const data = {
    classes: [tutorialClass, { id: 'synthetic-family-class', name: '1r fictici', subject: 'Matemàtiques' }],
    students: people,
    tutorialMarks: people.map(student => ({
      id: `synthetic-family-mark-${student.id}`, classId: tutorialClass.id, studentId: student.id,
      subject: 'Matemàtiques', competencyKey: 'Matemàtiques__c1', value: student.evaluation,
    })),
  }
  return <SemesterReportsWorkspace data={data} tutorialClass={tutorialClass} students={people} reports={reports}
    onSaveReports={async drafts => {
      const versions = drafts.map(draft => prepareSemesterReportVersion(draft, reports, crypto.randomUUID()))
      setReports(current => [...current, ...versions])
      return versions
    }} />
}

export function TutorialPanelsFixture({ screen, students, classLabel, onBack, onReports, onGrade, addedRecords, onAddRecord, absenceRecords, recordChanges, onUpdateRecord, onDeleteRecord }) {
  const [selectedId, setSelectedId] = useState('')
  const [editor, setEditor] = useState(null)
  const [focusRecordId, setFocusRecordId] = useState('')
  const rows = students.map((student, index) => {
    const records = addedRecords.filter(record => record.studentId === student.id)
    if (index === 0 || index === 2) {
      records.push({
        id: `synthetic-followup-${student.id}`, type: 'agreement', date: '2026-10-05',
        note: 'Revisar com ha anat l’acord de treball fictici.',
        followUpDate: index === 0 ? '2026-10-07' : '2026-10-09', followUpStatus: 'pending', isImportant: index === 0,
      })
    }
    return {
      student,
      records: records.filter(record => recordChanges[record.id] !== null).map(record => ({ ...record, ...recordChanges[record.id] })),
      absenceRecords: getStudentAbsenceRecords(absenceRecords, student.id, student.classId),
      absenceHours: getStudentAbsenceHours(absenceRecords, student.id, student.classId),
    }
  })
  const selected = rows.find(row => row.student.id === selectedId)
  const evaluated = students.filter(person => grades.includes(person.evaluation))
  const priorities = rows.filter(row => ['D', 'NA'].includes(row.student.evaluation) || row.records.length > 0).map(({ student, records }) => ({
    id: student.id, name: student.name,
    reasons: [['D', 'NA'].includes(student.evaluation) && '1 competència no assolida', records.length > 0 && 'Amb seguiment tutorial'].filter(Boolean),
    sourceLabel: grades.includes(student.evaluation) ? 'Nota actual' : '',
  }))
  const counts = Object.fromEntries(grades.map(grade => [grade, evaluated.filter(person => person.evaluation === grade).length]))
  if (screen === 'student-data') {
    const responses = students.flatMap((student, index) => index % 3 === 2 ? [] : [{
      id: `synthetic-response-${student.id}`, studentId: student.id, studentName: student.name,
      submittedAt: '2026-10-05T09:30:00Z', reviewedAt: index % 3 === 0 ? '2026-10-07T09:30:00Z' : '',
      answer: index % 2 ? 'Practicar amb exercicis' : 'Veure exemples resolts',
    }])
    const response = responses.find(item => item.id === selectedId)
    return <section className="student-profile-survey-panel" data-tutoring-color="student-data">
      <TutoringToolHeader sectionId="student-data" title="Dades de l’alumnat" classLabel={classLabel} onBack={onBack} />
      <StudentProfileResponsesView students={students} responses={responses} onOpenResponse={setSelectedId} />
      {response && <Modal title={`Fitxa tutorial · ${response.studentName}`} onClose={() => setSelectedId('')}>
        <p>Resposta fictícia · {response.reviewedAt ? 'Revisada' : 'Pendent de revisar'}</p>
        <dl><dt>Què t’ajuda a aprendre?</dt><dd>{response.answer}</dd></dl>
      </Modal>}
    </section>
  }
  return <>
    {screen === 'evaluation' ? <TutorialEvaluationWorkspace
      classLabel={classLabel} onBack={onBack} onReports={onReports} onOpenStudent={setSelectedId}
      summary={{ studentCount: students.length, currentStudentCount: evaluated.length, antecedentStudentCount: 0,
        studentsWithData: rows.filter(({ student, records }) => grades.includes(student.evaluation) || records.length).length,
        evaluatedCount: evaluated.length, notDevelopedCount: counts.D + counts.NA, gradeCounts: counts, priorities }}
      renderDetails={() => <p>Competència fictícia · {evaluated.length} de {students.length} alumnes amb qualificació.</p>}
      renderGrades={() => <div className="tutorial-mark-table-wrap"><table className="tutorial-mark-table">
        <thead><tr><th>Alumne</th><th>Competència fictícia</th></tr></thead>
        <tbody>{students.map(person => <tr key={person.id}><td>{person.name}</td><td><select
          aria-label={`Qualificació de ${person.name}`} className={gradeClassName(person.evaluation)}
          value={person.evaluation} onChange={event => onGrade(person.id, event.target.value)}>
          {!editableGrades.includes(person.evaluation) && <option value={person.evaluation || ''}>{person.evaluation === 'NA' ? 'NA' : 'Sense dades'}</option>}
          {editableGrades.map(grade => <option key={grade}>{grade}</option>)}</select></td></tr>)}</tbody></table></div>}
    /> : <section className="tutorial-tracking-panel" data-tutoring-color="tracking">
      <TutoringToolHeader sectionId="tracking" title="Seguiment tutorial" classLabel={classLabel} onBack={onBack}>
        <button className="tutoring-tool-primary" type="button" onClick={() => setEditor({ studentId: '' })}>Nova anotació</button>
      </TutoringToolHeader>
      <TutorialTrackingOverview rows={rows} today={fixtureDate} onOpenStudent={(studentId, recordId = '') => { setSelectedId(studentId); setFocusRecordId(recordId) }} onAnnotate={studentId => setEditor({ studentId })} />
    </section>}
    {selected && screen === 'tracking' && <TutorialTrackingStudentDetail row={selected} focusRecordId={focusRecordId}
      onClose={() => setSelectedId('')} onAnnotate={studentId => { setSelectedId(''); setEditor({ studentId }) }}
      onUpdate={onUpdateRecord} onDelete={onDeleteRecord} />}
    {selected && screen === 'evaluation' && <Modal title={selected.student.name} size="sm" onClose={() => setSelectedId('')}>
      <p>Qualificació fictícia · <strong className={gradeClassName(selected.student.evaluation)}>{selected.student.evaluation || 'Sense dades'}</strong></p>
      {selected.records.map(record => <p key={record.id}><strong>{getRecordTypeMeta(record.type).label}</strong> · {record.note}</p>)}
    </Modal>}
    {editor && <TutorialTrackingAnnotationEditor students={students} studentId={editor.studentId} today={fixtureDate}
      onSave={onAddRecord} onClose={() => setEditor(null)} />}
  </>
}
