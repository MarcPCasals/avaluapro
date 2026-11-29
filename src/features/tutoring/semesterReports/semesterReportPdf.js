import { GRADE_COLORS, reportDateLabel } from './semesterReport.js'

// PDF local: cap dada no surt del navegador. Text normalitzat per als tipus PDF estàndard.
const text = value => String(value ?? '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/→/g, '>').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
export async function createSemesterReportsPdf(reports) {
  if (!reports.length) throw new Error('No hi ha informes per descarregar.')
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: 'Informe de seguiment semestral', author: 'AvaluaPro', subject: 'Reunió amb la família' })
  let y = 20
  const margin = 15, width = 180
  function page() { doc.addPage(); y = 20 }
  function ensure(height) { if (y + height > 278) page() }
  function paragraph(value, { size = 10, bold = false, gap = 4 } = {}) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(37, 48, 59)
    const lines = doc.splitTextToSize(text(value), width)
    const lineHeight = size * 0.43
    for (const line of lines) { ensure(lineHeight); doc.text(line, margin, y); y += lineHeight }
    y += gap
  }
  function heading(value) { ensure(17); y += 3; paragraph(value, { size: 12, bold: true, gap: 5 }) }
  function table(head, body, columnStyles = {}) {
    autoTable(doc, { startY: y, head: [head.map(text)], body: body.map(row => row.map(text)), margin: { left: margin, right: margin, top: 19, bottom: 19 },
      theme: 'grid', styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.4, lineColor: [213, 220, 224], overflow: 'linebreak', valign: 'top' }, headStyles: { fillColor: [42, 76, 88], textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [247, 249, 250] }, columnStyles,
      rowPageBreak: 'avoid', showHead: 'everyPage' })
    y = doc.lastAutoTable.finalY + 7
  }
  for (const [ri, report] of reports.entries()) {
    if (ri) page()
    const startPage = doc.getNumberOfPages()
    paragraph('AVALUAPRO  /  SEGUIMENT SEMESTRAL', { size: 10, bold: true })
    paragraph(report.studentName, { size: 19, bold: true })
    paragraph(`${report.className} · Curs ${report.schoolYear} · ${report.semester === 1 ? 'Primer' : 'Segon'} semestre · ${report.moment === 'end' ? 'Tancament' : 'Mitjan semestre'}`)
    paragraph(`Període: ${reportDateLabel(report.startDate)} - ${reportDateLabel(report.endDate)} · Reunió: ${reportDateLabel(report.meetingDate)}`)
    paragraph(`Tutors del centre: ${report.tutors || '________________________________'}`)
    paragraph(`Versió ${report.version || 'en preparació'} · Generada: ${reportDateLabel(report.savedAt.slice(0, 10))}`, { size: 8 })
    heading('1. Situació acadèmica')
    const d = report.distribution
    ensure(53)
    if (d.total > 0) {
      const cx = 39, cy = y + 20, radius = 19
      let angle = -Math.PI / 2
      for (const grade of ['A', 'B', 'C', 'D']) {
        if (!d.counts[grade]) continue
        const end = angle + d.counts[grade] / d.total * Math.PI * 2
        const points = [[radius * Math.cos(angle), radius * Math.sin(angle)]]
        let px = points[0][0], py = points[0][1]
        const segments = Math.max(2, Math.ceil((end - angle) / 0.04))
        for (let i = 1; i <= segments; i++) { const a = angle + (end - angle) * i / segments; const x = radius * Math.cos(a), yy = radius * Math.sin(a); points.push([x - px, yy - py]); px = x; py = yy }
        points.push([-px, -py]); doc.setFillColor(GRADE_COLORS[grade]); doc.lines(points, cx, cy, [1, 1], 'F', true); angle = end
      }
    }
    doc.setFontSize(10)
    ;['A', 'B', 'C', 'D'].forEach((grade, i) => { doc.setFillColor(GRADE_COLORS[grade]); doc.rect(72, y + i * 9, 3, 3, 'F'); doc.setTextColor(37, 48, 59); doc.text(`${grade}: ${d.counts[grade]} competències (${d.percentages[grade]}%)`, 79, y + i * 9 + 3) })
    y += 45
    paragraph(`${d.total} competències amb A/B/C/D · ${d.pending} pendents · ${d.na} amb NA · ${d.exempt} exemptes · ${d.modified} modificades`, { size: 9 })
    paragraph('Percentatges calculats sobre les competències amb A/B/C/D. Les notes NA es mostren a part. Les modificades amb qualificació s’inclouen al gràfic i s’identifiquen a la taula.', { size: 8 })
    const previousRows = new Map((report.comparison?.rows || []).map(row => [row.key, row]))
    const areas = [...new Set(report.academics.map(row => row.areaName))]
    for (const area of areas) {
      heading(area)
      const rows = report.academics.filter(row => row.areaName === area)
      const head = ['Assignatura / competència', 'Nota', 'Situació', ...(report.comparison ? ['Anterior / evolució'] : [])]
      table(head, rows.map(row => [`${row.subject}\n${row.competency}`, row.exempt ? '-' : row.grade || 'Pendent', row.exempt ? 'Exempta' : row.modified ? `Modificada${row.source ? `\n${row.source}` : ''}` : row.source || 'Sense qualificació', ...(report.comparison ? [`${previousRows.get(row.key)?.previous || '-'} · ${previousRows.get(row.key)?.status || 'Sense comparació'}`] : [])]), { 0: { cellWidth: report.comparison ? 78 : 104 }, 1: { cellWidth: 17 } })
    }
    paragraph(report.academicNote, { size: 8 })
    heading('2. Modificacions i exempcions')
    const modified = report.academics.filter(row => row.modified)
    paragraph(modified.length ? `Competències modificades: ${modified.map(row => `${row.subject} · ${row.competency}`).join('; ')}.` : 'No consten competències modificades.')
    paragraph(report.exemptSubjects.length ? `Assignatures exemptes: ${report.exemptSubjects.join(', ')}.` : 'No consten assignatures exemptes.')
    heading('3. Vincles, participació i benestar al grup')
    paragraph(report.social.reading)
    if (report.social.positivePeers.length) table(['Vincles positius per contrastar a la reunió', 'Context registrat'], report.social.positivePeers.map(peer => [peer.name, peer.work ? 'Treball compartit' : 'Afinitat social']))
    paragraph(`${report.social.source}. ${report.social.context}`, { size: 8 })
    heading('4. Seguiment tutorial')
    paragraph(report.tracking.summary)
    if (report.tracking.bySubject.length) table(['Assignatura', 'Fetes / incompletes / no fetes', 'Constància', 'Font'], report.tracking.bySubject.map(item => [item.subject, `${item.done} / ${item.late} / ${item.missing}`, `${item.consistency}%`, item.source]))
    paragraph(`Assistència: ${report.tracking.absenceCount} registres d’absència, ${report.tracking.absenceHours} hores. Només inclou les classes vinculades de què es disposa de dades.`, { size: 9 })
    if (report.tracking.evidence.length) table(['Data / tipus', 'Informació seleccionada pel tutor'], report.tracking.evidence.map(item => [`${reportDateLabel(item.date)}\n${item.label}${item.automatic ? ' · per acumulació' : ''}`, `${item.note || 'Sense comentari'}${item.followUpDate ? `\nRevisió: ${reportDateLabel(item.followUpDate)} · ${item.followUpStatus === 'done' ? 'Completat' : 'Pendent'}` : ''}`]), { 0: { cellWidth: 48 } })
    heading('5. Valoració del tutor')
    paragraph(report.comment || 'A completar durant la reunió.')
    if (report.comparison) {
      heading('6. Progressió respecte al primer semestre')
      paragraph(`${report.comparison.previousLabel}. ${report.comparison.improved} competències milloren, ${report.comparison.stable} es mantenen i ${report.comparison.declined} baixen.`)
      table(['Nivell', 'Primer semestre', 'Aquest informe'], ['A', 'B', 'C', 'D'].map(grade => [grade, `${report.comparison.distribution.percentages[grade]}%`, `${d.percentages[grade]}%`]))
      paragraph('La comparació només inclou notes A/B/C/D de la mateixa competència i amb la mateixa situació de modificació o exempció. Els períodes i el nombre de competències avaluades poden ser diferents.', { size: 8 })
      paragraph(`Seguiment anterior: ${report.comparison.tracking.summary}`, { size: 9 })
      paragraph(`Situació social anterior: ${report.comparison.social.reading}`, { size: 9 })
      if (report.comparison.agreements) paragraph(`Acords anteriors a revisar: ${report.comparison.agreements}`, { size: 9 })
    } else if (report.semester === 2) { heading('6. Progressió'); paragraph('Encara no hi ha un informe guardat del primer semestre d’aquest curs amb què comparar.') }
    page()
    paragraph('ACORDS I SIGNATURES', { size: 17, bold: true })
    paragraph(`${report.studentName} · ${report.className} · ${reportDateLabel(report.meetingDate)}`)
    if (report.agreements) { heading('Acords preparats'); paragraph(report.agreements) }
    // Una pàgina final amb espai reservat, encara que els acords preparats ocupin pàgines anteriors.
    ensure(190)
    heading('Acords de la reunió, responsables i termini')
    for (const label of ['Alumne', 'Família', 'Tutors / centre']) {
      paragraph(label, { bold: true, gap: 2 }); doc.setDrawColor(190, 198, 203)
      for (let i = 0; i < 3; i++) { y += 8; doc.line(margin, y, 195, y) } y += 7
    }
    paragraph(`Data de revisió: ${report.reviewDate ? reportDateLabel(report.reviewDate) : '________________________'}`, { gap: 9 })
    paragraph('Signatures', { bold: true })
    const signatureY = y + 19
    ;['Pares / tutors legals', 'Alumne', 'Tutor/a', 'Cotutor/a'].forEach((label, i) => { const x = margin + i * 46; doc.line(x, signatureY, x + 40, signatureY); doc.setFontSize(8); doc.text(text(label), x, signatureY + 5) })
    const endPage = doc.getNumberOfPages()
    for (let n = startPage; n <= endPage; n++) {
      doc.setPage(n); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(95, 107, 114)
      if (n !== startPage) doc.text(text(`${report.studentName} · ${report.schoolYear} · Semestre ${report.semester}`), margin, 10)
      doc.text(text('AvaluaPro · Document de seguiment per a la reunió familiar'), margin, 289)
      doc.text(`${n - startPage + 1} / ${endPage - startPage + 1}`, 195, 289, { align: 'right' })
    }
  }
  return doc
}
export async function downloadSemesterReportsPdf(reports) {
  const pdf = await createSemesterReportsPdf(reports)
  const name = reports.length === 1 ? reports[0].studentName : reports[0].className
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')
  pdf.save(`informe-semestral-${slug}-S${reports[0].semester}.pdf`)
}
