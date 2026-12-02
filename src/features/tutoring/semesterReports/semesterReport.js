import { getTutorialBalanceGrades } from '../../../lib/tutorialBalanceGrades.js'
import { SUBJECT_AREAS, getSubjectStructure, canonicalizeSubjectName } from '../../../data/subjects.js'
import { calculateGrade, getNumericFromGrade } from '../../../lib/grades.js'
import { getTutorialExemptSubjects } from '../../../lib/tutorialExemptions.js'

export const REPORT_SCHEMA = 1
export const BASE_MEETING_TOPICS = [
  'Com ha anat el semestre en les diferents matèries?',
  'Com se sent l’alumne al grup?',
  'Què podem fer per ajudar-lo durant el proper semestre?',
]
export const RECORD_LABELS = {
  agenda: 'Notes a l’agenda', incident: 'Fulls d’incidents', 'classroom-expulsion': 'Expulsions d’aula',
  'center-expulsion': 'Expulsions de centre', doip: 'Actuacions de l’equip educatiu',
  'family-contact': 'Contacte amb la família', 'student-interview': 'Entrevista amb l’alumne',
  'tutorial-observation': 'Observació tutorial', 'team-information': 'Informació de l’equip educatiu',
  guidance: 'Orientació', agreement: 'Acord o mesura', 'other-tutorial': 'Altres informacions',
}
const SUMMARY_TYPES = ['agenda', 'incident', 'classroom-expulsion', 'center-expulsion', 'doip']
export const GRADE_COLORS = { A: '#237c56', B: '#3278ad', C: '#b77b12', D: '#bd4f53' }
const validGrades = new Set(['A', 'B', 'C', 'D', 'NA'])
const clean = (value, max = 5000) => String(value || '').trim().slice(0, max)
const day = value => String(value || '').slice(0, 10)
function sameCompetency(a, b) {
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const code = value => String(value || '').match(/\b(?:trans\s*)?c\s*(\d+)\b/i)?.[1]
  return normalize(a) === normalize(b) || Boolean(code(a) && code(a) === code(b))
}
export const reportDateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : '—'
export function getSemesterReportTutors(data, tutorialClass) {
  const space = (data.cloud?.sharedTutoringSpaces || []).find(item => item.id === tutorialClass.sharedTutoringSpaceId)
  const user = data.cloud?.user
  const normalize = value => String(value || '').trim().toLowerCase()
  const userEmail = normalize(user?.email)
  const ownerEmail = normalize(space?.ownerEmailLower)
  const emails = [...new Set((space?.memberEmails || tutorialClass.sharedTutoringMemberEmails || []).map(normalize).filter(Boolean))]
  if (!emails.length && !tutorialClass.sharedTutoringSpaceId && userEmail) emails.push(userEmail)
  // Els convidats encara sense vinculació no es presenten com a tutors confirmats.
  const linked = emails.filter(email => {
    const member = space?.members?.find(item => normalize(item.emailLower || item.email) === email)
    return !member || Boolean(member.uid) || email === userEmail || email === ownerEmail
  })
  linked.sort((a, b) => Number(b === ownerEmail) - Number(a === ownerEmail))
  return linked.map(email => {
    const member = space?.members?.find(item => normalize(item.emailLower || item.email) === email)
    const author = (data.tutorialRecords || []).filter(item => item.classId === tutorialClass.id && normalize(item.authorEmail) === email && item.authorName?.trim())
      .sort((a, b) => String(b.updatedAt || b.createdAt || b.date || '').localeCompare(String(a.updatedAt || a.createdAt || a.date || '')))[0]
    return (email === userEmail ? user?.displayName : '') || member?.displayName || member?.name || author?.authorName || email
  }).join(' · ')
}
export function defaultReportConfig(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Andorra', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const month = Number(today.slice(5, 7)), year = Number(today.slice(0, 4))
  const firstYear = month >= 8 ? year : year - 1
  const semester = month >= 2 && month <= 7 ? 2 : 1
  return { schoolYear: `${firstYear}-${firstYear + 1}`, semester, moment: 'mid', startDate: `${semester === 1 ? firstYear : firstYear + 1}-${semester === 1 ? '09-01' : '02-01'}`, endDate: today, meetingDate: today, tutors: '', comment: '', meetingTopics: [...BASE_MEETING_TOPICS], agreements: '', reviewDate: '', selectedRecordIds: [], showPositiveNames: true, showSupportNames: true }
}
export function validateReportConfig(config) {
  if (!/^\d{4}-\d{4}$/.test(config.schoolYear) || Number(config.schoolYear.slice(5)) !== Number(config.schoolYear.slice(0, 4)) + 1) throw new Error('Indica el curs amb el format 2026-2027.')
  if (![1, 2].includes(Number(config.semester))) throw new Error('Tria el primer o el segon semestre.')
  if (!['mid', 'end'].includes(config.moment)) throw new Error('Tria el moment del semestre.')
  for (const key of ['startDate', 'endDate', 'meetingDate']) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(config[key] || '') || (Number.isNaN(Date.parse(config[key])) || new Date(config[key]).toISOString().slice(0, 10) !== config[key])) throw new Error('Completa les dates del període i de la reunió.')
  }
  if (config.startDate > config.endDate) throw new Error('La data inicial ha de ser anterior o igual a la data de tall.')
}
function inPeriod(value, config) { const date = day(value); return Boolean(date && date >= config.startDate && date <= config.endDate) }
function beforeCutoff(value, config) { return !value || day(value) <= config.endDate }
function detectReportClass(tutorialClass, classes = []) {
  const cycles = new Set()
  const linked = classes.find(item => item.id === tutorialClass.tutorialLinkedClassId)
  const levels = new Set()
  const words = { primer: 1, segon: 2, tercer: 3, quart: 4 }
  for (const name of [tutorialClass.name, linked?.name]) {
    let normalized = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    normalized = normalized.replace(/\b(1r|primer|2n|segon)\s+cicle\b/g, (_, ordinal) => {
      cycles.add(['1r', 'primer'].includes(ordinal) ? 1 : 2)
      return ' '
    })
    // Inclou noms com «2n A», «1rC», «3.1» i «Quart». Evita els dígits d’un any escolar.
    for (const match of normalized.matchAll(/\b(?:([1-4])(?:(?:r|n|t|er|on|rt|art)[a-f]?|\s?[a-f]|\.\d+)|(primer|segon|tercer|quart))\b/g)) {
      levels.add(match[1] ? Number(match[1]) : words[match[2]])
    }
  }
  for (const level of levels) cycles.add(reportCycleForLevel(level))
  return { level: levels.size === 1 ? [...levels][0] : null, cycle: cycles.size === 1 ? [...cycles][0] : null }
}
export function detectReportCycle(tutorialClass, classes) {
  return detectReportClass(tutorialClass, classes).cycle
}
function reportCycleForLevel(level) {
  if (level === 1 || level === 2) return 1
  if (level === 3 || level === 4) return 2
  return null
}
function academicRows(data, student, tutorialClass, config, excludedSubject) {
  const linkedId = tutorialClass.tutorialLinkedClassId || tutorialClass.id
  const linkedClass = (data.classes || []).find(item => item.id === linkedId)
  const exemptSubjects = getTutorialExemptSubjects(student)
  const semesters = (data.semesters || []).filter(item => item.classId === linkedId).sort((a, b) => (a.order || 0) - (b.order || 0))
  const semesterOrders = new Map(semesters.map((item, i) => [item.id, item.order || i + 1]))
  const uts = (data.uts || []).filter(item => item.classId === linkedId && (semesterOrders.get(item.semesterId) || 1) <= Number(config.semester) && beforeCutoff(item.startDate, config))
    .sort((a, b) => (semesterOrders.get(b.semesterId) || 1) - (semesterOrders.get(a.semesterId) || 1) || (b.order || 0) - (a.order || 0))
  const rows = []
  for (const area of SUBJECT_AREAS.filter(item => item.id !== 'tutorial')) for (const subject of area.subjects) {
    if (subject === excludedSubject) continue
    const structure = getSubjectStructure(subject) || []
    structure.forEach((competency, index) => {
      const key = `${subject}__c${index + 1}`
      const exempt = exemptSubjects.includes(canonicalizeSubjectName(subject))
      let modified = Boolean(student.tutorialModifiedCompetencies?.includes(key)), grade, source = '', balanceGrades = null
      const marks = (data.tutorialMarks || []).filter(mark => mark.classId === tutorialClass.id && mark.studentId === student.id && canonicalizeSubjectName(mark.subject) === subject)
      const direct = marks.find(mark => mark.competencyKey === key && validGrades.has(mark.value))
      if (direct) {
        balanceGrades = getTutorialBalanceGrades(direct)
        grade = balanceGrades?.value || direct.value
        modified = balanceGrades ? balanceGrades.modified : modified || Boolean(direct.modified || direct.source?.modified)
        source = direct.source?.sourceUtName || 'Avaluació tutorial'
      } else {
        grade = calculateGrade(competency.criteria.map((_, ci) => marks.find(mark => mark.criterionKey === `${key}__ca${ci + 1}`)?.value).filter(Boolean))
        if (grade) source = 'Avaluació tutorial · criteris'
        if (!grade && canonicalizeSubjectName(linkedClass?.subject) === subject) {
          for (const ut of uts) {
            const linked = (data.competencies || []).find(item => item.utId === ut.id && item.kind !== 'transversal' && sameCompetency(item.name, competency.name))
            if (!linked) continue
            const criteria = (data.criteria || []).filter(item => item.competencyId === linked.id)
            const linkedModified = (data.marks || []).some(mark => mark.studentId === student.id && mark.competencyId === linked.id && mark.type === 'competency-modification')
            const linkedGrade = calculateGrade(criteria.map(criterion => (data.marks || []).find(mark => mark.studentId === student.id && mark.criterionId === criterion.id)?.value).filter(Boolean))
            if (linkedGrade || linkedModified) { grade = linkedGrade; modified ||= linkedModified; source = ut.name; break }
          }
        }
      }
      rows.push({ key, areaId: area.id, areaName: area.name, subject, competency: competency.name, grade: exempt ? '' : grade, modified: !exempt && modified, exempt, source: exempt ? 'Exempció' : source, ...(!exempt && balanceGrades ? { standardGrade: balanceGrades.standardGrade, progressGrade: balanceGrades.progressGrade } : {}) })
    })
  }
  return rows
}
export function gradeDistribution(rows) {
  const counts = { A: 0, B: 0, C: 0, D: 0 }, result = { counts, total: 0, pending: 0, exempt: 0, na: 0, modified: 0 }
  rows.forEach(row => {
    if (row.exempt) { result.exempt++; return }
    if (row.modified) result.modified++
    if (row.grade === 'NA') { result.na++; return }
    if (Object.hasOwn(counts, row.grade)) { counts[row.grade]++; result.total++ } else result.pending++
  })
  result.percentages = Object.fromEntries(Object.entries(counts).map(([grade, count]) => [grade, result.total ? Math.round(count / result.total * 1000) / 10 : 0]))
  return result
}
export function reportAreaProfile(rows) {
  const groups = new Map()
  for (const row of rows) {
    // Les versions antigues conserven el nom d’àrea vigent quan es van guardar.
    const name = row.areaId === 'interdisciplinary' ? 'Transversals' : row.areaName
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(row)
  }
  const shortNames = { stem: 'Cientificotecn.', social: 'Socials', physical: 'Ed. física' }
  return Array.from(groups, ([name, rows]) => {
    const distribution = gradeDistribution(rows)
    const sum = Object.entries(distribution.counts).reduce(
      (total, [grade, count]) => total + getNumericFromGrade(grade) * count, 0)
    const average = distribution.total ? sum / distribution.total : null
    return { name, label: shortNames[rows[0].areaId] || name, rows, average }
  })
}
function socialSummary(data, student, tutorialClass, config) {
  const moment = (data.tutorialSociometricMoments || []).filter(item => config.socialMomentId && config.socialMomentId !== 'current' && item.id === config.socialMomentId && item.classId === tutorialClass.id && item.capturedAt && day(item.capturedAt) <= config.endDate && (!item.studentIds || item.studentIds.includes(student.id)))
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt))[0]
  const rosterId = tutorialClass.tutorialLinkedClassId || tutorialClass.id
  const roster = (data.students || []).filter(item => item.classId === rosterId && (!moment?.studentIds || moment.studentIds.includes(item.id)))
  const rosterIds = new Set(roster.map(item => item.id))
  const relations = (moment?.relationsSnapshot || data.tutorialRelations || []).filter(item => item.classId === tutorialClass.id && rosterIds.has(item.sourceStudentId) && rosterIds.has(item.targetStudentId) && item.sourceStudentId !== item.targetStudentId && beforeCutoff(item.createdAt || item.importedAt, config))
  const related = relations.filter(item => item.sourceStudentId === student.id || item.targetStudentId === student.id)
  const positive = related.filter(item => ['positive', 'friendship'].includes(item.type))
  const hasData = related.length > 0
  const positivePeers = config.showPositiveNames ? [...new Set(positive.map(item => item.sourceStudentId === student.id ? item.targetStudentId : item.sourceStudentId))].map(id => {
    const peer = roster.find(item => item.id === id)
    return { name: peer?.name || '', work: positive.some(item => item.type === 'positive' && [item.sourceStudentId, item.targetStudentId].includes(id)), reciprocal: positive.some(item => item.sourceStudentId === student.id && item.targetStudentId === id) && positive.some(item => item.sourceStudentId === id && item.targetStudentId === student.id) }
  }).filter(item => item.name) : []
  const supportPeerIds = new Set(related.filter(item => item.type === 'avoid')
    .map(item => item.sourceStudentId === student.id ? item.targetStudentId : item.sourceStudentId))
  const supportPeers = config.showSupportNames
    ? roster.filter(peer => supportPeerIds.has(peer.id) && peer.name).map(peer => peer.name)
    : []
  const hasTensions = supportPeerIds.size > 0
  const reading = !hasData ? 'La informació disponible encara no és suficient per descriure els vincles amb el grup. Convé contrastar com s’hi sent l’alumne.'
    : positive.length === 0 ? 'Convé continuar afavorint oportunitats de participació i vincles segurs amb el grup, i escoltar com viu l’alumne les relacions a classe.'
      : hasTensions ? 'Hi ha vincles positius que poden ajudar a sentir-se a gust al grup. També convé acompanyar algunes dinàmiques de convivència i contrastar en quins contextos necessita més suport.'
        : 'Es registren vincles positius amb el grup que poden afavorir la participació i el treball compartit. És útil contrastar amb l’alumne com viu aquestes relacions.'
  return { hasData, reading: clean(config.socialComment) || reading, positivePeers, supportPeers, source: moment ? `${moment.label} · ${reportDateLabel(day(moment.capturedAt))}` : 'Relacions registrades disponibles en generar l’informe', date: day(moment?.capturedAt || ''), context: 'Les relacions registrades són indicis per conversar; no confirmen per si soles una amistat ni com se sent l’alumne.' }
}
export function findPreviousSemesterReport(reports, current) {
  if (Number(current.semester) !== 2) return null
  return reports.filter(item => item.studentId === current.studentId && item.classId === current.classId && item.schoolYear === current.schoolYear && Number(item.semester) === 1)
    .sort((a, b) => (a.moment === 'end' ? 0 : 1) - (b.moment === 'end' ? 0 : 1) || String(b.savedAt).localeCompare(String(a.savedAt)))[0] || null
}
export function compareSemesterReports(previous, current) {
  if (!previous) return null
  const currentKeys = new Set(current.academics.map(row => row.key))
  const prior = new Map(previous.academics.map(row => [row.key, row]))
  const rows = current.academics.map(row => {
    const old = prior.get(row.key)
    const statusChanged = old && (old.modified !== row.modified || old.exempt !== row.exempt)
    const comparable = old && !statusChanged && !row.exempt && ['A', 'B', 'C', 'D'].includes(row.grade) && ['A', 'B', 'C', 'D'].includes(old.grade)
    const delta = comparable ? getNumericFromGrade(row.grade) - getNumericFromGrade(old.grade) : null
    return { key: row.key, previous: old?.grade || '', current: row.grade, status: statusChanged ? 'Canvi de modificació o exempció' : !comparable ? 'Sense dues notes comparables' : delta > 0 ? 'Millora' : delta < 0 ? 'Baixa' : 'Es manté' }
  })
  return { previousId: previous.id, previousLabel: `${previous.semester}r semestre · ${previous.moment === 'end' ? 'Tancament' : 'Seguiment'} · ${reportDateLabel(previous.endDate)}`, distribution: gradeDistribution(previous.academics.filter(row => currentKeys.has(row.key))), rows, improved: rows.filter(row => row.status === 'Millora').length, stable: rows.filter(row => row.status === 'Es manté').length, declined: rows.filter(row => row.status === 'Baixa').length,
    tracking: previous.tracking, social: previous.social, agreements: previous.agreements || '' }
}
export function buildSemesterAudienceReports({ data, tutorialClass, people, config, commonContent, individualContent, tutors }) {
  return people.map(person => {
    const personal = individualContent[person.id]
    const { topicRows, ...fields } = { ...config, ...commonContent, ...personal }
    return buildSemesterReport({
      data,
      student: person,
      tutorialClass,
      config: {
        ...fields,
        meetingTopics: topicRows ? topicRows.map(row => row.text) : config.meetingTopics,
        selectedRecordIds: personal?.selectedRecordIds || [],
        tutors,
      },
    })
  })
}

export function buildSemesterReport({ data, student, tutorialClass, config, id = '', savedAt = new Date().toISOString() }) {
  validateReportConfig(config)
  if (!student?.id || !tutorialClass?.id) throw new Error('Selecciona un alumne i una tutoria.')
  const detected = detectReportClass(tutorialClass, data.classes)
  const classLevel = config.classLevel ?? detected.level
  const classCycle = config.classCycle ?? reportCycleForLevel(config.classLevel) ?? detected.cycle
  if (![1, 2].includes(classCycle)) throw new Error('Tria el cicle de la tutoria abans de preparar l’informe.')
  const excludedSubject = classCycle === 1 ? 'Projecte Integrador' : 'Situació Global'
  const academics = academicRows(data, student, tutorialClass, config, excludedSubject)
  const records = (data.tutorialRecords || []).filter(item => item.classId === tutorialClass.id && item.studentId === student.id && inPeriod(item.date, config))
  const selectedIds = new Set(config.selectedRecordIds || [])
  const evidence = records.filter(item => selectedIds.has(item.id)).map(item => ({ id: item.id, date: item.date, type: item.type, label: RECORD_LABELS[item.type] || 'Seguiment tutorial', note: clean(item.note), automatic: Boolean(item.automatic), followUpDate: item.followUpDate || '', followUpStatus: item.followUpStatus || '' })).sort((a, b) => a.date.localeCompare(b.date))
  const counts = Object.fromEntries(SUMMARY_TYPES.map(type => [type, records.filter(item => item.type === type).length]))
  const agendaWork = records.filter(item => item.type === 'agenda' && item.agendaKind !== 'behavior').length
  const agendaBehavior = records.filter(item => item.type === 'agenda' && item.agendaKind === 'behavior').length
  const automaticIncidents = records.filter(item => item.type === 'incident' && item.automatic).length
  const report = { schemaVersion: REPORT_SCHEMA, id, classId: tutorialClass.id, studentId: student.id, studentName: student.name, className: tutorialClass.name, classCycle, classLevel: reportCycleForLevel(classLevel) === classCycle ? classLevel : null, schoolYear: config.schoolYear,
    semester: Number(config.semester), moment: config.moment, startDate: config.startDate, endDate: config.endDate, meetingDate: config.meetingDate, savedAt,
    tutors: clean(config.tutors, 400), comment: clean(config.comment), meetingTopics: Array.isArray(config.meetingTopics) ? config.meetingTopics.map(topic => topic.trim()).filter(Boolean) : clean(config.meetingTopics, 240), agreements: clean(config.agreements), reviewDate: config.reviewDate || '',
    academics, distribution: gradeDistribution(academics), exemptSubjects: getTutorialExemptSubjects(student).filter(subject => subject !== excludedSubject), social: socialSummary(data, student, tutorialClass, config),
    tracking: { counts, agendaWork, agendaBehavior, automaticIncidents, evidence,
      summary: records.length ? `${counts.agenda} notes a l’agenda (${agendaWork} de treball i ${agendaBehavior} de comportament), ${counts.incident} fulls d’incidents${automaticIncidents ? ` (${automaticIncidents} per acumulació de notes)` : ''}, ${counts['classroom-expulsion']} expulsions d’aula i ${counts['center-expulsion']} de centre. ${counts.doip} actuacions de l’equip educatiu.` : 'No consten registres tutorials en el període seleccionat.' },
    academicNote: 'L’informe recull les qualificacions disponibles en la data de generació. Les competències pendents no es comptabilitzen com a no assolides. Les modificacions i exempcions s’indiquen explícitament.',
  }
  report.comparison = compareSemesterReports(findPreviousSemesterReport(data.tutorialSemesterReports || [], report), report)
  return structuredClone(report)
}
export function prepareSemesterReportVersion(report, existingReports, id, savedAt = new Date().toISOString()) {
  validateReportConfig(report)
  if (report.schemaVersion !== REPORT_SCHEMA || !report.studentId || !report.classId || !Array.isArray(report.academics)) throw new Error('L’informe no té un format vàlid.')
  const version = 1 + existingReports.filter(item => item.studentId === report.studentId && item.classId === report.classId && item.schoolYear === report.schoolYear && item.semester === report.semester).reduce((max, item) => Math.max(max, Number(item.version) || 0), 0)
  const result = structuredClone({ ...report, id, savedAt, createdAt: savedAt, updatedAt: savedAt, version })
  if (new TextEncoder().encode(JSON.stringify(result)).length > 750000) throw new Error('L’informe és massa extens. Redueix les evidències seleccionades.')
  return result
}
