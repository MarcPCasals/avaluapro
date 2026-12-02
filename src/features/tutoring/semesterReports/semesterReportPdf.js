import { areaRadar } from './areaRadar.js'
import { formatTutorialReportGrade } from '../../../lib/tutorialBalanceGrades.js'
import { GRADE_COLORS, reportAreaProfile, reportDateLabel } from './semesterReport.js'

const text = value => String(value ?? '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/→/g, '>').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
export function compactReportContent(report) {
  const peers = report.social.positivePeers
  const names = peers.slice(0, 3).map(peer => `${peer.name} (${peer.work ? 'treball' : 'afinitat'})`).join('; ')
  const tracking = report.tracking
  const counts = tracking.counts || {}
  const parts = []
  if (counts.agenda > 0) {
    const kinds = [tracking.agendaWork > 0 && `${tracking.agendaWork} de treball`, tracking.agendaBehavior > 0 && `${tracking.agendaBehavior} de comportament`].filter(Boolean)
    parts.push(`${counts.agenda} ${counts.agenda === 1 ? 'nota' : 'notes'} a l’agenda${kinds.length ? ` (${kinds.join(' i ')})` : ''}.`)
  }
  if (counts.incident > 0) parts.push(`${counts.incident} ${counts.incident === 1 ? 'full d’incidents' : 'fulls d’incidents'}${tracking.automaticIncidents > 0 ? ` (${tracking.automaticIncidents} per acumulació de notes)` : ''}.`)
  for (const [type, singular, plural] of [
    ['classroom-expulsion', 'expulsió d’aula', 'expulsions d’aula'],
    ['center-expulsion', 'expulsió de centre', 'expulsions de centre'],
    ['doip', 'actuació de l’equip educatiu', 'actuacions de l’equip educatiu'],
  ]) if (counts[type] > 0) parts.push(`${counts[type]} ${counts[type] === 1 ? singular : plural}.`)
  const evidence = (tracking.evidence || []).filter(item => item.note?.trim()).map(item => `${reportDateLabel(item.date)}: ${item.note}`).join(' · ')
  if (evidence) parts.push(`Informacions seleccionades: ${evidence}`)
  return {
    assessed: `Competències avaluades: ${report.distribution.total}/${report.academics.length}`,
    peers: names ? `Vincles positius per contrastar: ${names}${peers.length > 3 ? `; i ${peers.length - 3} més` : ''}.` : '',
    support: report.social.supportPeers?.length ? 'Vincles per acompanyar: ' + report.social.supportPeers.join(', ') + '.' : '',
    topics: Array.isArray(report.meetingTopics) ? report.meetingTopics : [],
    legacyTopics: typeof report.meetingTopics === 'string' ? report.meetingTopics.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join(' · ') : '',
    tracking: parts.join(' '),
    comparison: report.comparison ? `${report.comparison.improved} competències milloren, ${report.comparison.stable} es mantenen i ${report.comparison.declined} baixen. Primer semestre → actual: ${['A','B','C','D'].map(g => `${g} ${report.comparison.distribution.percentages[g]}% → ${report.distribution.percentages[g]}%`).join(' · ')}. Només competències amb notes i situacions comparables.` : 'Encara no hi ha una versió guardada del primer semestre del mateix curs amb què comparar.',
  }
}
// La previsualització i el PDF recuperen el mateix espai per als acords.
export function compactReportLayout(report, content = compactReportContent(report)) {
  const supportLines = content.support ? Math.max(2, Math.min(6, Math.ceil(content.support.length / 95))) : 0
  let cursor = 137 + supportLines * 3.6
  const hasTopics = content.topics.length > 0 || Boolean(content.legacyTopics)
  const trackingLines = hasTopics ? Math.min(5, Math.max(2, Math.ceil(content.tracking.length / 95))) : 5
  const tracking = content.tracking ? { top: cursor, height: 8 + trackingLines * 3 } : null
  if (tracking) cursor += tracking.height
  const comment = report.comment?.trim() ? { top: cursor, height: hasTopics ? 14 : 17 } : null
  if (comment) cursor += comment.height
  const comparison = report.semester === 2 ? { top: cursor, height: hasTopics ? 16 : 19 } : null
  if (comparison) cursor += comparison.height
  const rowHeight = 3.8
  const topics = hasTopics ? { top: cursor, height: content.legacyTopics ? 16 : 6 + content.topics.length * rowHeight, rowHeight } : null
  const writingOffset = report.agreements?.trim() ? 15 : 5
  // Reserva almenys una línia manuscrita fins i tot amb totes les seccions plenes.
  const maxRows = Math.floor((251 - 2 - writingOffset - 3 - cursor - 6) / rowHeight)
  if (content.topics.length > maxRows && content.topics.length) {
    throw new Error(`A l’informe de ${report.studentName} hi caben ${maxRows} punts a tractar. Agrupa’n o treu-ne algun per mantenir una pàgina amb espai per als acords.`)
  }
  if (topics) cursor += topics.height
  const agreementsTop = cursor + 2
  const requestedLines = (report.agreements || '').trim().split(/\r?\n/)
    .reduce((count, line) => count + Math.max(1, Math.ceil(line.length / 95)), 0)
  const availableLines = Math.max(2, Math.floor((251 - 3 - agreementsTop - 8) / 3.2))
  const agreementsLines = report.agreements?.trim() ? Math.min(availableLines, Math.max(2, requestedLines)) : 0
  const writingTop = agreementsTop + (agreementsLines ? 8 + agreementsLines * 3.2 : 5)
  return { supportLines, trackingLines, tracking, comment, comparison, topics, agreementsTop, agreementsLines, writingTop, writingBottom: 251 }
}
export async function createSemesterReportsPdf(reports) {
  if (!reports.length) throw new Error('No hi ha informes per descarregar.')
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  doc.setProperties({ title: 'Informe de seguiment semestral', author: 'AvaluaPro', subject: 'Reunió amb la família' })
  const left = 12, width = 186
  function fit(value, x, y, w, lines = 1, size = 8, bold = false) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(37, 48, 59)
    const chunks = doc.splitTextToSize(text(value), w)
    const shown = chunks.slice(0, lines)
    if (chunks.length > lines && shown.length) {
      let last = shown.at(-1)
      while (last.length && doc.getTextWidth(`${last}...`) > w) last = last.slice(0, -1)
      shown[shown.length - 1] = `${last.trim()}...`
    }
    doc.text(shown, x, y, { lineHeightFactor: 1.13 })
  }
  function heading(value, y) { fit(value, left, y, width, 1, 9, true); doc.setDrawColor(203, 216, 218); doc.setLineWidth(0.2); doc.line(left, y + 1.5, 198, y + 1.5) }
  function cell(value, x, y, w, h, { size = 6.2, color = '#25303b', fill = '#ffffff', bold = false } = {}) {
    doc.setDrawColor(174, 193, 197); doc.setFillColor(fill); doc.setLineWidth(0.15); doc.rect(x, y, w, h, 'FD')
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color)
    const lines = doc.splitTextToSize(text(value), Math.max(1, w - 0.7))
    const lineHeight = size * 0.3528 * 1.05
    const shown = lines.slice(0, Math.max(1, Math.floor((h - 0.4) / lineHeight)))
    doc.text(shown, x + w / 2, y + (h - shown.length * lineHeight) / 2 + size * 0.3528 * 0.83, { align: 'center', lineHeightFactor: 1.05 })
  }
  function pie(d, cx, cy, radius) {
    if (d.total) {
      let angle = -Math.PI / 2
      for (const grade of ['A','B','C','D']) {
        if (!d.counts[grade]) continue
        const end = angle + d.counts[grade] / d.total * Math.PI * 2
        const px0 = radius * Math.cos(angle), py0 = radius * Math.sin(angle)
        const points = [[px0,py0]]; let px = px0, py = py0
        const segments = Math.max(2, Math.ceil((end-angle)/0.04))
        for(let i=1;i<=segments;i++){const a=angle+(end-angle)*i/segments,xx=radius*Math.cos(a),yy=radius*Math.sin(a);points.push([xx-px,yy-py]);px=xx;py=yy}
        points.push([-px,-py]);doc.setFillColor(GRADE_COLORS[grade]);doc.lines(points,cx,cy,[1,1],'F',true);angle=end
      }
    } else {doc.setFillColor('#e6e9ed');doc.circle(cx,cy,radius,'F')}
  }
  reports.forEach((report, index) => {
    if (index) doc.addPage()
    const c = compactReportContent(report), d = report.distribution, layout = compactReportLayout(report, c)
    fit('AVALUAPRO · INFORME SEMESTRAL · REUNIÓ AMB LA FAMÍLIA', left, 13, width, 1, 8, true)
    fit(report.studentName, left, 20, width, 1, 14, true)
    fit(`${report.className} · Curs ${report.schoolYear} · ${report.semester === 1 ? 'Primer' : 'Segon'} semestre · ${report.moment === 'end' ? 'Tancament' : 'Mitjan semestre'}`, left, 25, width, 1, 8)
    fit(`Seguiment: ${reportDateLabel(report.startDate)} - ${reportDateLabel(report.endDate)} · Reunió: ${reportDateLabel(report.meetingDate)} · Tutors: ${report.tutors || '________________'}`, left, 30, width, 1, 7.5)
    const rows = report.academics, unit = width / rows.length
    let x = left
    const areas = reportAreaProfile(rows)
    for (const { name: area, rows: areaRows } of areas) {
      const w = areaRows.length * unit
      cell(area, x, 35, w, 9, { bold: true, fill: '#e3e3e3', size: areaRows.length <= 3 ? 5.2 : 6.1 })
      let sx = x
      for (const subject of [...new Set(areaRows.map(row => row.subject))]) {
        const subjectRows = areaRows.filter(row => row.subject === subject)
        cell(subject, sx, 44, subjectRows.length * unit, 10, { bold: true, fill: '#f1f1f1', size: subjectRows.length <= 2 ? 5.1 : 5.7 })
        subjectRows.forEach((row, j) => {
          const cx = sx + j * unit
          cell(row.key.match(/__c\d+$/)?.[0].slice(2).toUpperCase() || '', cx, 54, unit, 5, { size: 6.1 })
          const grade = formatTutorialReportGrade(row)
          cell(grade, cx, 59, unit, 7, { size: grade.length >= 4 ? 4.6 : grade.length >= 3 ? 5.4 : grade.length >= 2 ? 6.4 : 8, bold: true, color: GRADE_COLORS[row.grade] || '#445560', fill: grade.startsWith('-') ? '#eceff1' : '#ffffff' })
        })
        sx += subjectRows.length * unit
      }
      x += w
    }
    fit(c.assessed, left, 69.5, width, 1, 8, true)
    fit('C1, C2…: competències · BE/BP si són diferents · *: modificada · EX: exempta · -: pendent · NA: registrada a part', left, 73, width, 1, 6.8)
    // El bloc complet de qualificacions té 35 mm d’alçada.
    heading('Distribució de les qualificacions · perfil per àrees', 77)
    fit('Total per qualificació', left, 82, 68, 1, 8.2, true)
    pie(d, 19, 90, 6)
    fit('Total', 28, 90.5, 14, 1, 8, true)
    fit('%', 28, 95, 14, 1, 7)
    Object.entries(d.counts).forEach(([grade, count], i) => {
      const x = 42 + i * 11
      cell(grade, x, 83, 11, 4, { bold: true, size: 8, color: GRADE_COLORS[grade] })
      cell(String(count), x, 87, 11, 5, { bold: true, size: 10 })
      cell(`${d.percentages[grade]}%`, x, 92, 11, 4, { size: 6.8 })
    })
    const { axes, rings, segments } = areaRadar(areas)
    const cx = 143, cy = 94
    function radarLine(a, b) { doc.line(cx + a.x, cy + a.y, cx + b.x, cy + b.y) }
    doc.setLineWidth(0.32)
    for (const { grade, points } of rings) {
      doc.setDrawColor(GRADE_COLORS[grade])
      points.forEach((point, i) => radarLine(point, points[(i + 1) % points.length]))
    }
    doc.setDrawColor(183, 199, 204)
    doc.setLineWidth(0.2)
    for (const axis of axes) {
      radarLine({ x: 0, y: 0 }, axis)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.3)
      doc.text(text(axis.label), cx + axis.x + Math.sign(axis.x) * 1.5, cy + axis.y + 0.8, { align: axis.x < 0 ? 'right' : 'left' })
    }
    doc.setDrawColor(36, 118, 107)
    doc.setLineWidth(0.6)
    segments.forEach(([a,b]) => radarLine(a,b))
    doc.setFillColor(24, 95, 86)
    for (const { point } of axes) if (point) doc.circle(cx + point.x, cy + point.y, 0.75, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.7)
    for (const { grade, label } of rings) {
      if (!label) continue
      const { x, y } = label
      doc.setFillColor(255, 255, 255)
      doc.circle(cx + x, cy + y, 1.18, 'F')
      doc.text(grade, cx + x, cy + y + 0.77, { align: 'center' })
    }
    fit(`${d.total} amb A/B/C/D · ${d.pending} pendents · ${d.na} amb NA · ${d.modified} modificades`, left, 101, 83, 1, 7)
    fit(`Exempcions: ${report.exemptSubjects.join(', ') || 'no en consten'}.`, left, 104, 85, 2, 7)
    heading('Vincles, participació i benestar al grup', 110)
    fit(report.social.reading, left, 116, width, 3, 8.2)
    fit(c.peers, left, 127, width, 2, 8)
    if (c.support) fit(c.support, left, 134, width, layout.supportLines, 8)
    if (layout.tracking) {
      heading('Seguiment tutorial', layout.tracking.top + 2)
      fit(c.tracking, left, layout.tracking.top + 8, width, layout.trackingLines, 8)
    }
    if (layout.comment) {
      heading('Valoració del tutor', layout.comment.top + 2)
      fit(report.comment, left, layout.comment.top + 8, width, 2, 8)
    }
    if (layout.comparison) {
      heading('Progressió respecte al primer semestre', layout.comparison.top + 2)
      fit(c.comparison, left, layout.comparison.top + 8, width, 3, 7.7)
    }
    if (layout.topics) {
      heading('Punts a tractar', layout.topics.top + 2)
      if (c.legacyTopics) fit(c.legacyTopics, left, layout.topics.top + 8, width, 3, 8)
      c.topics.forEach((topic, i) => fit(`· ${topic}`, left, layout.topics.top + 8 + i * layout.topics.rowHeight, width, 1, 8))
    }
    heading('Acords de la reunió', layout.agreementsTop)
    if (report.agreements?.trim()) fit(report.agreements, left, layout.agreementsTop + 6, width, layout.agreementsLines, 8)
    doc.setDrawColor(167, 183, 187)
    for (let y = layout.writingTop + 2; y <= layout.writingBottom; y += 7) {
      doc.line(left, y, left + width, y)
    }
    fit(`Revisió dels acords: ${report.reviewDate ? reportDateLabel(report.reviewDate) : '________________'} · Data: ${reportDateLabel(report.meetingDate)}`, left, 257, width, 1, 8)
    ;['Pares / tutors legals','Alumne','Tutor/a','Cotutor/a'].forEach((label,i)=>{const xx=left+i*47;doc.setDrawColor(129,149,155);doc.line(xx,273,xx+43,273);fit(label,xx,278,44,1,7.5)})
    fit(`AvaluaPro · v${report.version || 'en preparació'} · ${reportDateLabel(report.savedAt.slice(0,10))} · Síntesi per a la reunió; detall i versions a Informes tutorials.`,left,289,width,1,6.5)
  })
  return doc
}
export async function downloadSemesterReportsPdf(reports) {
  const pdf = await createSemesterReportsPdf(reports)
  const name = reports.length === 1 ? reports[0].studentName : reports[0].className
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')
  pdf.save(`informe-semestral-${slug}-S${reports[0].semester}.pdf`)
}
