import { TutorialBalanceImportPanel } from '../../src/features/tutoring/balanceImport/TutorialBalanceImportPanel.jsx'
import { useState } from 'react'
import { SemesterReportsWorkspace } from '../../src/features/tutoring/semesterReports/SemesterReportsWorkspace.jsx'
import { prepareSemesterReportVersion } from '../../src/features/tutoring/semesterReports/semesterReport.js'
import { semesterFixture } from './semesterReportsSynthetic.js'

export function SemesterReportsFixture() {
  const [reports, setReports] = useState([])
  const [marks,setMarks]=useState(semesterFixture.tutorialMarks)
  const [advanced, setAdvanced] = useState(false)
  const data = advanced ? { ...semesterFixture, tutorialMarks: marks.map((mark, index) => index === 0 ? { ...mark, value: 'A' } : mark) } : {...semesterFixture,tutorialMarks:marks}
  return <main style={{ padding: 24, maxWidth: 1380, margin: 'auto' }}><h1>AvaluaPro Assistència · Informe semestral</h1><p>Dades íntegrament fictícies. Versions en memòria, sense connexió ni persistència real.</p><button type="button" onClick={() => setAdvanced(value => !value)}>Simular canvi de notes: {advanced ? 'millora aplicada' : 'notes inicials'}</button>{new URLSearchParams(window.location.search).has('balance-import-demo')&&<TutorialBalanceImportPanel classId={data.classes[0].id} students={data.students} onSave={async updates=>{const keys=new Set(updates.map(item=>`${item.studentId}::${item.competencyKey}`));setMarks(current=>[...current.filter(item=>!keys.has(`${item.studentId}::${item.competencyKey}`)),...updates.map((item,i)=>({...item,id:`synthetic-balance-${i}`}))])}}/>}<SemesterReportsWorkspace data={data} tutorialClass={data.classes[0]} students={data.students} reports={reports} onSaveReports={async drafts => { const versions = drafts.map(draft => prepareSemesterReportVersion(draft, reports, crypto.randomUUID())); setReports(current => [...current, ...versions]); return versions }} /></main>
}
