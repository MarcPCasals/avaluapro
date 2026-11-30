import { BALANCE_TEMPLATE_AREAS, downloadTutorialBalanceTemplate } from './tutorialBalanceTemplate.js'
import { useMemo, useState } from 'react'
import { FileSpreadsheet, CheckCircle2 } from 'lucide-react'
import { BALANCE_SUBJECTS, previewTutorialBalanceImport, readTutorialBalanceWorkbook } from './tutorialBalanceImport.js'
import './tutorialBalanceImport.css'

export function TutorialBalanceImportPanel({classId,students,onSave}) {
  const [sheets,setSheets]=useState([]),[fileName,setFileName]=useState(''),[subjectOverrides,setSubjectOverrides]=useState({}),[manualMatches,setManualMatches]=useState({})
  const [templateArea,setTemplateArea]=useState('all'),[templateBusy,setTemplateBusy]=useState(false)
  const [headerAlignments,setHeaderAlignments]=useState({})
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false),[ignoreUnsupported,setIgnoreUnsupported]=useState(false)
  const preview=useMemo(()=>previewTutorialBalanceImport({sheets,students,classId,subjectOverrides,manualMatches,headerAlignments}),[sheets,students,classId,subjectOverrides,manualMatches,headerAlignments])
  async function downloadTemplate() {
    setTemplateBusy(true);setError('')
    try{await downloadTutorialBalanceTemplate(templateArea)}catch(e){setError(e.message||'No s’ha pogut preparar la plantilla.')}
    finally{setTemplateBusy(false)}
  }
  async function upload(event) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    setBusy(true);setError('');setSaved(false);setSheets([]);setSubjectOverrides({});setManualMatches({});setIgnoreUnsupported(false);setFileName('');setHeaderAlignments({})
    try {setSheets(await readTutorialBalanceWorkbook(file));setFileName(file.name)}
    catch(e){setError(e.message||'No s’ha pogut llegir l’Excel.')}
    finally{setBusy(false)}
  }
  async function save() {
    setBusy(true);setError('')
    try{await onSave(preview.updates);setSaved(true)}catch(e){setError(e.message||'No s’han pogut guardar les notes.')}
    finally{setBusy(false)}
  }
  const canSave=preview.updates.length>0&&!preview.errors.length&&!preview.unmatched.length&&(!preview.unsupportedSheets.length||ignoreUnsupported)&&!busy&&!saved
  return <section className="tutorial-balance-import" aria-label="Importar Excel BE i BP">
    <header><FileSpreadsheet size={24}/><div><h3>Importar Excel de notes · BE i BP</h3><p>Carrega el llibre .xlsx. Les notes s’assignen per alumne, assignatura i competència, i podràs revisar-les abans de desar.</p></div></header>
    <p>Si BE i BP coincideixen, l’informe mostra una sola nota. Si són diferents, la competència és modificada i s’hi mostren BE/BP. BE es fa servir per al formatget.</p>
    <section className="tutorial-balance-template"><h4>1. Descarrega la plantilla Excel</h4><label>Àrea de la plantilla<select aria-label="Àrea de la plantilla BE BP" value={templateArea} disabled={templateBusy} onChange={e=>setTemplateArea(e.target.value)}><option value="all">Totes les àrees</option>{BALANCE_TEMPLATE_AREAS.map(area=><option key={area.id} value={area.id}>{area.name}</option>)}</select></label><button type="button" className="secondary-action" disabled={templateBusy} onClick={downloadTemplate}><FileSpreadsheet size={17}/>{templateBusy?'Preparant plantilla…':'Descarregar plantilla Excel BE/BP'}</button><p>Plantilla buida, sense dades d’alumnat. Enganxa el bloc de dades a partir d’<strong>A4</strong>, incloent-hi els noms i les files BP/BE, seguint l’ordre de les assignatures de la plantilla. Pots enganxar-hi tot el grup: el full s’amplia automàticament. Conserva les tres files de capçaleres i no copiïs els totals. Després carrega el fitxer aquí.</p></section>
    <h4>2. Carrega l’Excel amb les notes</h4>
    <label className="secondary-action file-action"><FileSpreadsheet size={17}/>{busy?'Llegint…':'Carregar Excel de notes (.xlsx)'}<input aria-label="Carregar Excel BE BP" accept=".xlsx" type="file" onChange={upload} disabled={busy}/></label>
    {sheets.length>0&&<>
      <p><strong>{fileName}</strong> · {sheets.length} fulls</p>
      <div className="tutorial-balance-sheets">{sheets.map(sheet=><label key={sheet.sheet}>Assignatura del full «{sheet.sheet}»<select aria-label={`Assignatura del full ${sheet.sheet}`} value={subjectOverrides[sheet.sheet]||''} disabled={busy} onChange={e=>{setSubjectOverrides(current=>({...current,[sheet.sheet]:e.target.value}));setSaved(false)}}><option value="">Detectar per les capçaleres</option>{BALANCE_SUBJECTS.map(subject=><option key={subject}>{subject}</option>)}</select></label>)}</div>
      {preview.alignmentSheets.map(({sheet,firstCode,blockCode})=><label key={sheet}>Correspondència dels codis · {sheet}<select aria-label={`Correspondència dels codis ${sheet}`} disabled={busy} value={headerAlignments[sheet]||''} onChange={e=>{setHeaderAlignments(current=>({...current,[sheet]:e.target.value}));setSaved(false)}}><option value="">Confirma quina competència correspon al primer bloc de notes</option><option value="cells">Primer bloc: codi de la mateixa columna ({blockCode||'capçalera del bloc'})</option><option value="sequence">Primer bloc: primer codi de la capçalera ({firstCode})</option></select></label>)}
      {preview.unmatched.length > 0 && (
        <section className="tutorial-balance-error tutorial-balance-match-review">
          <h4>Noms pendents de revisió ({preview.unmatched.length})</h4>
          <p>Per a cada nom de l’Excel, tria l’alumne de la tutoria que li correspon o selecciona «No importar aquest alumne».</p>
          {preview.unmatched.map(row => (
            <label key={row.key}>
              {row.name}
              <select
                aria-label={`Correspondència ${row.name}`}
                disabled={busy}
                value={manualMatches[row.key] || ""}
                onChange={event => {
                  const studentId = event.target.value
                  setManualMatches(current => ({ ...current, [row.key]: studentId }))
                  setSaved(false)
                }}
              >
                <option value="">Tria l’alumne de la tutoria</option>
                {students.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}
                <option value="ignore">No importar aquest alumne</option>
              </select>
            </label>
          ))}
        </section>
      )}
      {preview.unsupportedSheets.length>0&&<div className="tutorial-balance-warning"><p>Fulls sense una estructura de notes BE/BP reconeguda: {preview.unsupportedSheets.join(', ')}.</p><label><input type="checkbox" checked={ignoreUnsupported} onChange={e=>setIgnoreUnsupported(e.target.checked)} disabled={busy}/>Continuar només amb els altres fulls reconeguts.</label></div>}
      {preview.errors.length>0&&<div role="alert" className="tutorial-balance-error"><strong>Cal revisar {preview.errors.length} incidències abans d’importar.</strong><ul>{preview.errors.slice(0,12).map((issue,i)=><li key={i}>{issue.sheet}{issue.row?` · fila ${issue.row}`:''}: {issue.message}</li>)}</ul></div>}
      <p className="tutorial-balance-summary"><strong>{preview.updates.length} notes preparades</strong> · {preview.modifiedCount} competències modificades{preview.ignoredStudents>0?` · ${preview.ignoredStudents} alumnes exclosos`:''}</p>
      {preview.preview.length>0&&<div className="tutorial-balance-preview"><table><thead><tr><th>Alumne</th><th>Assignatura</th><th>Competència</th><th>BE</th><th>BP</th><th>A l’informe</th></tr></thead><tbody>{preview.preview.slice(0,100).map(row=><tr key={`${row.studentId}-${row.competencyKey}`}><th>{row.studentName}</th><td>{row.subject}</td><td>C{row.competency}</td><td>{row.standardGrade}</td><td>{row.progressGrade}</td><td><strong>{row.modified?`${row.standardGrade}/${row.progressGrade}`:row.standardGrade}</strong>{row.modified&&<small>Modificada</small>}</td></tr>)}</tbody></table>{preview.preview.length>100&&<p>Es mostren les primeres 100 notes de {preview.preview.length} preparades.</p>}</div>}
      <button type="button" className="primary-action" disabled={!canSave} onClick={save}><CheckCircle2 size={17}/>{saved?'Notes importades':busy?'Desant…':`Importar ${preview.updates.length} notes BE/BP`}</button>
      {saved&&<p role="status">Notes importades. Ja pots generar l’informe semestral amb BE i BP.</p>}
    </>}
    {error&&<p role="alert" className="tutorial-balance-error">{error}</p>}
  </section>
}
