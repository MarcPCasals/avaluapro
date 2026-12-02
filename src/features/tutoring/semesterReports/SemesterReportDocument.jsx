import { areaRadar, RADAR_SCALE } from './areaRadar.js'
import { formatTutorialReportGrade } from '../../../lib/tutorialBalanceGrades.js'
import { GRADE_COLORS, reportAreaProfile, reportDateLabel } from './semesterReport.js'
import { compactReportContent, compactReportLayout } from './semesterReportPdf.js'
const position = (top, height) => ({ top:`${top/297*100}%`,height:`${height/297*100}%` })
function GradePie({distribution, label}) {
  let offset = 0
  const slices = Object.entries(distribution.counts).map(([grade, count]) => {
    const start = offset
    offset += distribution.total ? 100 * count / distribution.total : 0
    return `${GRADE_COLORS[grade]} ${start}% ${offset}%`
  })
  return <div className="compact-profile-pie" role="img" aria-label={label}
    style={{background: distribution.total ? `conic-gradient(${slices.join(',')})` : '#e6e9ed'}} />
}
function AreaRadar({areas}) {
  const {axes, rings, segments} = areaRadar(areas)
  return <svg className="compact-area-radar" viewBox="-51 -14 102 28" role="img"
    aria-label={RADAR_SCALE + '. ' + axes.map(axis => axis.label).join(', ')}>
    {rings.map(({grade, points}) => <polygon key={grade} points={points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" stroke={GRADE_COLORS[grade]} strokeWidth=".32" />)}
    {axes.map(axis => <g key={axis.label}>
      <line x1="0" y1="0" x2={axis.x} y2={axis.y} stroke="#b7c7cc" strokeWidth=".2" />
      <text x={axis.x + Math.sign(axis.x)*1.5} y={axis.y+.8} textAnchor={axis.x<0?'end':'start'} fontSize="2.6" fill="#263b45">{axis.label}</text>
    </g>)}
    {segments.map(([a,b],i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#24766b" strokeWidth=".6" />)}
    {axes.filter(axis=>axis.point).map(axis=><circle key={axis.label} cx={axis.point.x} cy={axis.point.y} r=".75" fill="#185f56" />)}
    {rings.map(({grade, label}) => label && (
      <text key={grade} x={label.x} y={label.y + .77} textAnchor="middle" fontWeight="700" fontSize="2.35"
        stroke="white" strokeWidth=".65" paintOrder="stroke" fill="#263b45">{grade}</text>
    ))}
  </svg>
}
export function SemesterReportDocument({report}) {
 const d=report.distribution,c=compactReportContent(report),rows=report.academics,layout=compactReportLayout(report,c)
 const areas = reportAreaProfile(rows)
 const subjects = [...new Set(rows.map(row => row.subject))]
 return <article className="semester-document compact">
  <header className="compact-region compact-header" style={position(11,21)}><small>AVALUAPRO · INFORME SEMESTRAL · REUNIÓ AMB LA FAMÍLIA</small><h2>{report.studentName}</h2><p>{report.className} · {report.schoolYear} · {report.semester===1?'Primer':'Segon'} semestre · {report.moment==='end'?'Tancament':'Mitjan semestre'}</p><p>{reportDateLabel(report.startDate)} – {reportDateLabel(report.endDate)} · Reunió: {reportDateLabel(report.meetingDate)} · Tutors: {report.tutors||'A completar'}</p></header>
  <section className="compact-region compact-marks" style={position(35,40)}><table aria-label="Qualificacions per àrees, assignatures i competències"><colgroup>{rows.map(row=><col key={row.key}/>)}</colgroup><thead><tr>{areas.map(area=><th colSpan={area.rows.length} key={area.name}>{area.name}</th>)}</tr><tr>{subjects.map(subject=><th colSpan={rows.filter(row=>row.subject===subject).length} key={subject}>{subject}</th>)}</tr><tr>{rows.map(row=><th key={row.key}>{row.key.match(/__c\d+$/)?.[0].slice(2).toUpperCase()}</th>)}</tr></thead><tbody><tr>{rows.map(row=><td title={`${row.subject} · ${row.competency}${row.modified?' · Modificada':''}`} key={row.key} style={{color:GRADE_COLORS[row.grade],backgroundColor:formatTutorialReportGrade(row).startsWith('-')?'#eceff1':undefined,fontSize:formatTutorialReportGrade(row).length>=3?'.8cqw':row.modified||row.exempt||row.grade==='NA'?'1cqw':undefined}}>{formatTutorialReportGrade(row)}</td>)}</tr></tbody></table><p><strong>{c.assessed}</strong></p><p>C1, C2…: competències · BE/BP si són diferents · *: modificada · EX: exempta · –: pendent · NA: registrada a part</p></section>
  <section className="compact-region compact-profile" style={position(75,33)}>
    <h3>Distribució de les qualificacions · perfil per àrees</h3>
    <div className="compact-profile-charts">
      <div className="compact-profile-global">
        <strong>Total per qualificació</strong>
        <div><GradePie distribution={d} label="Distribució global" />
          <table aria-label="Total i percentatge per qualificació" className="compact-grade-totals">
            <thead><tr><td />{Object.keys(d.counts).map(grade => <th key={grade} scope="col" style={{color:GRADE_COLORS[grade]}}>{grade}</th>)}</tr></thead>
            <tbody>
              <tr><th scope="row">Total</th>{Object.entries(d.counts).map(([grade,count]) => <td key={grade}><strong>{count}</strong></td>)}</tr>
              <tr><th scope="row">%</th>{Object.keys(d.counts).map(grade => <td key={grade}>{d.percentages[grade]}%</td>)}</tr>
            </tbody>
          </table>
        </div>
        <small>{d.total} amb A/B/C/D · {d.pending} pendents · {d.na} amb NA · {d.modified} modificades</small>
        <small>Exempcions: {report.exemptSubjects.join(', ') || 'no en consten'}.</small>
      </div>
      <div className="compact-radar-panel"><AreaRadar areas={areas} /></div>
    </div>
  </section>
  <section className="compact-region" style={position(108,27 + layout.supportLines * 3.6)}><h3>Vincles, participació i benestar al grup</h3><p className="compact-lines three">{report.social.reading}</p><p className="compact-lines two">{c.peers}</p>{c.support && <p>{c.support}</p>}</section>
  {layout.tracking&&<section className="compact-region" style={position(layout.tracking.top,layout.tracking.height)}><h3>Seguiment tutorial</h3><p className="compact-lines five">{c.tracking}</p></section>}
  {layout.comment&&<section className="compact-region" style={position(layout.comment.top,layout.comment.height)}><h3>Valoració del tutor</h3><p className="compact-lines two">{report.comment}</p></section>}
  {layout.comparison&&<section className="compact-region" style={position(layout.comparison.top,layout.comparison.height)}><h3>Progressió respecte al primer semestre</h3><p className="compact-lines three">{c.comparison}</p></section>}
  {layout.topics && <section className="compact-region" style={position(layout.topics.top,layout.topics.height)}><h3>Punts a tractar</h3>{
    c.legacyTopics ? <p className="compact-lines three">{c.legacyTopics}</p>
      : <ul className="compact-topic-list">{c.topics.map((topic, i) => <li key={i}>· {topic}</li>)}</ul>
  }</section>}
  <section className="compact-region compact-agreements" style={position(layout.agreementsTop-2,layout.writingTop-layout.agreementsTop+2)}><h3>Acords de la reunió</h3>{report.agreements?.trim()&&<p className="compact-lines" style={{WebkitLineClamp:layout.agreementsLines,lineHeight:'1.52cqw'}}>{report.agreements}</p>}</section>
  <section className="compact-region compact-handwriting" aria-label="Espai per escriure els acords" style={position(layout.writingTop,layout.writingBottom-layout.writingTop)} />
  <p className="compact-region" style={position(254,6)}>Revisió dels acords: {reportDateLabel(report.reviewDate)} · Data: {reportDateLabel(report.meetingDate)}</p>
  <div className="compact-region compact-signatures" style={position(270,12)}>{['Pares / tutors legals','Alumne','Tutor/a','Cotutor/a'].map(label=><span key={label}>{label}</span>)}</div>
  <footer className="compact-region" style={position(286,6)}>AvaluaPro · v{report.version||'en preparació'} · {reportDateLabel(report.savedAt.slice(0,10))} · Síntesi per a la reunió; detall i versions a Informes tutorials.</footer>
 </article>
}
