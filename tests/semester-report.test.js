import assert from 'node:assert/strict'
import test from 'node:test'
import { semesterFixture as fixture } from '../assistencia/src/semesterReportsSynthetic.js'
import { buildSemesterAudienceReports, buildSemesterReport, compareSemesterReports, defaultReportConfig, findPreviousSemesterReport, gradeDistribution, reportAreaProfile, getSemesterReportTutors, prepareSemesterReportVersion, validateReportConfig } from '../src/features/tutoring/semesterReports/semesterReport.js'
import { compactReportContent, compactReportLayout, createSemesterReportsPdf } from '../src/features/tutoring/semesterReports/semesterReportPdf.js'
const config = { ...defaultReportConfig(new Date('2026-11-29T12:00:00Z')), tutors: 'Tutors ficticis', selectedRecordIds: ['r1', 'r4'] }
const make = (data = fixture, overrides = {}) => buildSemesterReport({ data, student: data.students[0], tutorialClass: data.classes[0], config: { ...config, ...overrides }, savedAt: '2026-11-29T12:00:00Z' })

test('totes les competències, pendents, modificades i exempcions tenen representació explícita', () => {
  const report = make()
  assert.equal(report.academics.length, 39)
  assert.equal(report.academics.find(row => row.key === 'Català__c2').modified, true)
  assert.equal(report.academics.find(row => row.key === 'Català__c2').grade, 'B')
  assert.ok(report.academics.filter(row => row.subject === 'Música').every(row => row.exempt && !row.grade))
  assert.deepEqual(report.distribution.counts, { A: 1, B: 1, C: 1, D: 1 })
  assert.equal(report.distribution.na, 1)
  assert.equal(report.distribution.percentages.A, 25)
})
test('la tutoria o la classe vinculada determinen la matèria interdisciplinària i el denominador', () => {
  const data = structuredClone(fixture)
  data.classes[0].name = 'Tutoria 2026-2027'
  for (const [index, group] of ['1rC', '2n A', '3.1', 'Quart'].entries()) {
    data.classes[1].name = group
    const report = make(data)
    const expected = index < 2 ? 'Situació Global' : 'Projecte Integrador'
    assert.equal(report.classLevel, index + 1)
    assert.deepEqual([...new Set(report.academics.filter(row => row.areaId === 'interdisciplinary').map(row => row.subject))], [expected])
    assert.equal(report.academics.length, 39)
  }
  data.classes[0].name = '1r A'
  assert.throws(() => make(data), /Tria el cicle/)
  data.classes[0].name = 'Tutoria'
  data.classes[1].name = 'Grup 2026-2027'
  assert.throws(() => make(data), /Tria el cicle/)
  const manual = make(data, { classCycle: 2 })
  assert.equal(manual.classLevel, null)
  assert.ok(manual.academics.some(row => row.subject === 'Projecte Integrador'))
  assert.ok(!manual.academics.some(row => row.subject === 'Situació Global'))
})
test('«2n cicle» identifica PI sense atribuir un nivell concret', () => {
  const data = structuredClone(fixture)
  data.classes[0].name = 'Tutoria 2n cicle'
  data.classes[1].name = 'Grup fictici'
  assert.equal(make(data).classCycle, 2)
  assert.equal(make(data).classLevel, null)
  assert.ok(make(data).academics.some(row => row.subject === 'Projecte Integrador'))
})
test('el radar calcula la mitjana de BE i deixa buits els eixos sense notes avaluades', () => {
  const rows = [
    { areaName: 'Llengües', grade: 'D', modified: true, progressGrade: 'A' },
    { areaName: 'Llengües', grade: 'B' },
    { areaName: 'Llengües', grade: 'NA' },
    { areaName: 'Llengües', grade: 'A', exempt: true },
    { areaName: 'Artística', grade: '' },
  ]
  assert.deepEqual(reportAreaProfile(rows).map(area => area.average), [2, null])
})
test('una modificació sense nota no inventa una D i els antecedents no esdevenen notes del semestre', () => {
  const data = structuredClone(fixture); data.tutorialMarks = []; data.studentAntecedents = [{ studentId: data.students[0].id, lastLookGrade: 'A' }]
  const report = make(data)
  assert.equal(report.academics.find(row => row.key === 'Català__c2').grade, '')
  assert.equal(report.distribution.total, 0)
})
test('notes d’altres alumnes o tutories no s’incorporen', () => {
  const data = structuredClone(fixture); data.tutorialMarks.push({ ...data.tutorialMarks[0], classId: 'other', value: 'A' })
  assert.equal(make(data).academics.find(row => row.key === 'Català__c1').grade, 'C')
})
test('formatget buit i NA o exempcions no generen percentatges falsos', () => {
  const d = gradeDistribution([{ grade: 'NA' }, { grade: 'A', exempt: true }, { grade: '' }])
  assert.equal(d.total, 0); assert.deepEqual(d.percentages, { A: 0, B: 0, C: 0, D: 0 })
  assert.equal(d.pending, 1); assert.equal(d.exempt, 1); assert.equal(d.na, 1)
})
test('el seguiment es limita al període i les evidències són seleccionades explícitament', () => {
  const report = make()
  assert.equal(report.tracking.counts.agenda, 2); assert.equal(report.tracking.agendaBehavior, 1); assert.equal(report.tracking.automaticIncidents, 1)
  assert.deepEqual(report.tracking.evidence.map(row => row.id), ['r1', 'r4'])
  assert.equal(make(fixture, { startDate: '2026-11-01' }).tracking.counts.agenda, 0)
  assert.equal(make().tracking.bySubject, undefined)
  assert.equal(make().tracking.absenceHours, undefined)
})
test('síntesi amb tacte, noms dels vincles positius i dels vincles per acompanyar', () => {
  const social = make().social
  assert.doesNotMatch(social.reading, /rebutjat|aïllat|rebuig/i)
  assert.deepEqual(social.positivePeers.map(item => item.name), ['Alumne fictici 02'])
  assert.deepEqual(social.supportPeers, ['Alumne fictici 03'])
  assert.match(compactReportContent(make()).support, /Vincles per acompanyar: Alumne fictici 03/)
  assert.deepEqual(make(fixture, { showSupportNames: false }).social.supportPeers, [])
  assert.equal(make(fixture, { showPositiveNames: false }).social.positivePeers.length, 0)
})
test('sense vincles registrats indica informació insuficient', () => {
  const report = make({ ...fixture, tutorialRelations: [] })
  assert.equal(report.social.hasData, false); assert.match(report.social.reading, /no és suficient/)
})
test('un moment sociomètric posterior al tall no es fa servir', () => {
  const moment = { classId: fixture.classes[0].id, capturedAt: '2027-01-01', relationsSnapshot: [], label: 'Futur' }
  assert.doesNotMatch(make({ ...fixture, tutorialSociometricMoments: [moment] }).social.source, /Futur/)
})
test('una versió guardada no canvia en editar les notes, els comentaris ni les dades originals', () => {
  const report = make(), saved = prepareSemesterReportVersion(report, [], 'v1')
  report.academics[0].grade = 'D'; report.social.positivePeers[0].name = 'Canvi'
  assert.equal(saved.academics[0].grade, 'C'); assert.equal(saved.social.positivePeers[0].name, 'Alumne fictici 02')
  assert.equal(prepareSemesterReportVersion(make(), [saved], 'v2').version, 2)
})
test('el segon semestre compara amb el primer del mateix alumne, curs i tutoria', () => {
  const previous = prepareSemesterReportVersion(make(), [], 'v1')
  const data = structuredClone(fixture); data.tutorialSemesterReports = [previous]; data.tutorialMarks[0].value = 'A'
  const current = make(data, { semester: 2, startDate: '2027-02-01', endDate: '2027-05-20', meetingDate: '2027-05-21' })
  assert.equal(current.comparison.previousId, 'v1'); assert.equal(current.comparison.improved, 1)
  assert.equal(current.comparison.rows.find(row => row.key === 'Català__c1').status, 'Millora')
  assert.equal(findPreviousSemesterReport([{ ...previous, schoolYear: '2025-2026' }], current), null)
})
test('prioritza un tancament del primer semestre i no compara canvis de modificació o exempció', () => {
  const previous = prepareSemesterReportVersion(make(), [], 'v1')
  const current = { ...make(), semester: 2 }; current.academics[0].modified = true
  assert.equal(compareSemesterReports(previous, current).rows[0].status, 'Canvi de modificació o exempció')
  assert.equal(findPreviousSemesterReport([previous, { ...previous, id: 'end', moment: 'end', savedAt: '2026-01-01' }], current).id, 'end')
})
test('validació de dates i curs abans de generar o guardar', () => {
  assert.throws(() => validateReportConfig({ ...config, startDate: '2027-01-01' }), /data inicial/)
  assert.throws(() => validateReportConfig({ ...config, schoolYear: '2026-2028' }), /format/)
  assert.throws(() => prepareSemesterReportVersion({ ...make(), schemaVersion: 4 }, [], 'bad'), /format vàlid/)
})
test('PDF A4 real amb signatures surant al final i sense dades internes de rebuig', async () => {
  const doc = await createSemesterReportsPdf([prepareSemesterReportVersion(make(), [], 'v1')])
  assert.equal(Math.round(doc.internal.pageSize.getWidth()), 210)
  assert.equal(doc.getNumberOfPages(), 1)
  const pdf = doc.internal.pages.flat().join('\n')
  assert.match(pdf, /Acords de la reunió/); assert.match(pdf, /Pares \/ tutors legals/)
  assert.match(pdf, /Vincles per acompanyar: Alumne fictici 03/)
  assert.doesNotMatch(pdf, /Rebutjat|rebuigs rebuts/)
})

test('les notes vinculades reconeixen el codi i respecten el semestre seleccionat', () => {
  const data = structuredClone(fixture); data.tutorialMarks = []
  data.semesters = [{ id: 's1', classId: 'semester-class', order: 1 }, { id: 's2', classId: 'semester-class', order: 2 }]
  data.uts = [{ id: 'ut1', classId: 'semester-class', semesterId: 's1', order: 1 }, { id: 'ut2', classId: 'semester-class', semesterId: 's2', order: 1 }]
  data.competencies = [{ id: 'c1', utId: 'ut1', name: 'C1: Nom personalitzat' }, { id: 'c2', utId: 'ut2', name: 'C1: Nom personalitzat' }]
  data.criteria = [{ id: 'ca1', competencyId: 'c1' }, { id: 'ca2', competencyId: 'c2' }]
  data.marks = [{ studentId: data.students[0].id, criterionId: 'ca1', value: 'B' }, { studentId: data.students[0].id, criterionId: 'ca2', value: 'A' }]
  assert.equal(make(data).academics.find(row => row.key === 'Matemàtiques__c1').grade, 'B')
  assert.equal(make(data, {semester:2}).academics.find(row => row.key === 'Matemàtiques__c1').grade, 'A')
})
test('permet seleccionar un moment sociomètric guardat i no llegeix els vincles actuals en aquest cas', () => {
  const data = { ...fixture, tutorialSociometricMoments: [{ id:'moment1', classId:fixture.classes[0].id, capturedAt:'2026-10-01', label:'Moment fictici', studentIds:fixture.students.map(item=>item.id), relationsSnapshot:[] }] }
  const report = make(data, {socialMomentId:'moment1'})
  assert.equal(report.social.hasData,false); assert.match(report.social.source,/Moment fictici/)
})
test('no accepta dates impossibles', () => {
  assert.throws(()=>validateReportConfig({...config,meetingDate:'2026-02-31'}),/dates/)
})


test('cada alumne ocupa exactament una pàgina també amb textos molt llargs', async () => {
  const report = make();report.comment='Text fictici llarg. '.repeat(1000);report.agreements='Acord fictici. '.repeat(1000)
  const doc=await createSemesterReportsPdf([report,report,report])
  assert.equal(doc.getNumberOfPages(),3)
})

test('els acords digitals aprofiten l’espai de la pàgina i la resposta completa queda desada', async () => {
  const agreements = [...Array.from({ length: 7 }, (_, i) => `Acord fictici ${i + 1}: revisar el pla de treball.`), 'Resposta final ficticia.'].join('\n')
  const report = make(fixture, { agreements })
  const saved = prepareSemesterReportVersion(report, [], 'agreements-version')
  const layout = compactReportLayout(saved)
  assert.equal(saved.agreements, agreements)
  assert.ok(layout.agreementsLines >= 8)
  assert.ok(layout.writingTop < layout.writingBottom)
  const pdf = await createSemesterReportsPdf([saved])
  assert.equal(pdf.getNumberOfPages(), 1)
  assert.match(pdf.internal.pages.flat().join('\n'), /Resposta final ficticia/)
})


test('el resum tutorial omet els zeros i les estadístiques parcials de versions anteriors', () => {
  const content = compactReportContent(make()).tracking
  assert.match(content, /2 notes a l’agenda/)
  assert.match(content, /1 full d’incidents/)
  assert.doesNotMatch(content, /expulsions|actuacions de l’equip|0 no fetes/)
  const report = make()
  report.tracking.bySubject = [{ subject: 'Català', consistency: 0, done: 0, late: 0, missing: 3 }]
  report.tracking.absenceCount = 2
  report.tracking.absenceHours = 2
  assert.equal(compactReportContent(report).tracking, content)
  assert.equal(compactReportContent(report).assessed, 'Competències avaluades: 4/39')
})

test('sense seguiment ni valoració el PDF no imprimeix els blocs buits i manté els acords', async () => {
  const data = { ...fixture, tutorialRecords: [], tasks: [], taskRecords: [], absenceRecords: [] }
  const report = make(data, { meetingTopics: [] })
  assert.equal(compactReportContent(report).tracking, '')
  const doc = await createSemesterReportsPdf([report])
  const content = doc.internal.pages.flat().join('\n')
  assert.equal(doc.getNumberOfPages(), 1)
  assert.doesNotMatch(content, /Seguiment tutorial|Valoració del tutor|A completar durant la reunió/)
  assert.match(content, /Acords de la reunió/)
  assert.doesNotMatch(content, /Tutors \/ centre|Punts a tractar/)
  assert.match(content, /Pares \/ tutors legals/)
})


test('preomple propietari i cotutor vinculats amb noms coneguts i sense comptes aliens', () => {
  const data = structuredClone(fixture)
  const space = data.cloud.sharedTutoringSpaces[0]
  space.memberEmails.push('pending@example.invalid')
  space.members.push({emailLower:'pending@example.invalid',uid:''})
  assert.equal(getSemesterReportTutors(data,data.classes[0]),'Tutor fictici · Cotutora fictícia')
  data.cloud.user={uid:'other',email:'other@example.invalid',displayName:'Docent aliè'}
  data.tutorialRecords.push({classId:data.classes[0].id,authorEmail:'owner@example.invalid',authorName:'Tutor fictici',date:'2026-11-01'})
  assert.equal(getSemesterReportTutors(data,data.classes[0]),'Tutor fictici · Cotutora fictícia')
})

test('sense nom disponible mostra el correu vinculat, sense inventar un nom', () => {
  const data={cloud:{user:{email:'owner@example.invalid',displayName:'Tutor fictici'}},tutorialRecords:[]}
  const cls={id:'tutorial',sharedTutoringSpaceId:'space',sharedTutoringMemberEmails:['owner@example.invalid','cotutor@example.invalid']}
  assert.equal(getSemesterReportTutors(data,cls),'Tutor fictici · cotutor@example.invalid')
})


test('el PDF mostra només BE quan coincideix amb BP i BE/BP quan difereixen', async () => {
  const data=structuredClone(fixture)
  data.tutorialMarks[0]={...data.tutorialMarks[0],value:'B',standardGrade:'B',progressGrade:'B',modified:false}
  data.tutorialMarks[1]={...data.tutorialMarks[1],value:'D',standardGrade:'D',progressGrade:'A',modified:true}
  const report=make(data)
  const unchanged=report.academics.find(row=>row.key==='Català__c1'),modified=report.academics.find(row=>row.key==='Català__c2')
  assert.equal(unchanged.modified,false);assert.equal(modified.modified,true)
  assert.equal(report.distribution.counts.D,2)
  const doc=await createSemesterReportsPdf([report])
  assert.equal(doc.getNumberOfPages(),1)
  const content=doc.internal.pages.flat().join('\n')
  assert.match(content,/D\/A/);assert.doesNotMatch(content,/B\/B/)
})

test('els punts de reunió es guarden per files i les versions anteriors conserven el seu text', async () => {
  const defaults = make()
  assert.equal(defaults.meetingTopics.length, 3)
  const edited = make(fixture, { meetingTopics: [' Primer punt ', '', 'Segon punt', 'Tercer punt', 'Quart punt'] })
  const saved = prepareSemesterReportVersion(edited, [], 'punts')
  assert.deepEqual(saved.meetingTopics, ['Primer punt', 'Segon punt', 'Tercer punt', 'Quart punt'])
  const legacy = { ...defaults, meetingTopics: 'Text anterior\nContinuació' }
  const oldest = { ...defaults, meetingTopics: undefined }
  const pdf = await createSemesterReportsPdf([defaults, saved, legacy, oldest])
  assert.equal(pdf.getNumberOfPages(), 4)
  const pages = pdf.internal.pages
  for (const topic of saved.meetingTopics) assert.ok(pages[2].join('\n').includes(`(· ${topic}) Tj`))
  assert.match(pages[3].join('\n'), /Text anterior · Continuació/)
  assert.doesNotMatch(pages[4].join('\n'), /Punts a tractar/)
  assert.ok(compactReportLayout(saved).writingTop < 240)
  assert.throws(() => compactReportLayout({ ...saved, meetingTopics: Array(50).fill('Punt') }), /una pàgina/)
})

test('els informes de tot el grup apliquen els textos comuns i reserven les evidències i les adaptacions a cada família', () => {
  const [first, second] = fixture.students
  const drafts = buildSemesterAudienceReports({
    data: fixture, tutorialClass: fixture.classes[0], people: [first, second], config,
    tutors: 'Tutoria fictícia',
    commonContent: { comment: 'Text per al grup', topicRows: [{ text: 'Tema comú' }] },
    individualContent: { [first.id]: { comment: 'Text individual', topicRows: [], selectedRecordIds: ['r1'] } },
  })
  assert.equal(drafts[0].comment, 'Text individual')
  assert.deepEqual(drafts[0].meetingTopics, [])
  assert.deepEqual(drafts[0].tracking.evidence.map(item => item.id), ['r1'])
  assert.equal(drafts[1].comment, 'Text per al grup')
  assert.deepEqual(drafts[1].meetingTopics, ['Tema comú'])
  assert.deepEqual(drafts[1].tracking.evidence, [])
})
