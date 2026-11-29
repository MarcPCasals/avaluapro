import { useState } from 'react'
import { SemesterReportsWorkspace } from '../../src/features/tutoring/semesterReports/SemesterReportsWorkspace.jsx'
import { prepareSemesterReportVersion } from '../../src/features/tutoring/semesterReports/semesterReport.js'
import { semesterFixture } from './semesterReportsSynthetic.js'

export function SemesterReportsFixture() {
  const [reports, setReports] = useState([])
  const [advanced, setAdvanced] = useState(false)
  const data = advanced ? { ...semesterFixture, tutorialMarks: semesterFixture.tutorialMarks.map((mark, index) => index === 0 ? { ...mark, value: 'A' } : mark) } : semesterFixture
  return <main style={{ padding: 24, maxWidth: 1380, margin: 'auto' }}><h1>AvaluaPro Assistència · Informe semestral</h1><p>Dades íntegrament fictícies. Versions en memòria, sense connexió ni persistència real.</p><button type="button" onClick={() => setAdvanced(value => !value)}>Simular canvi de notes: {advanced ? 'millora aplicada' : 'notes inicials'}</button><SemesterReportsWorkspace data={data} tutorialClass={data.classes[0]} students={data.students} reports={reports} onSaveReports={async drafts => { const versions = drafts.map(draft => prepareSemesterReportVersion(draft, reports, crypto.randomUUID())); setReports(current => [...current, ...versions]); return versions }} /></main>
}
