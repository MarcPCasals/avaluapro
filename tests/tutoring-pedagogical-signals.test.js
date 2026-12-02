import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { createHalfGroupDraftSession, draftFromHalfGroupRoster } from '../src/features/tutoring/halfGroupDraft.js'
import { studentRelationWarning } from '../src/features/tutoring/genderBalanceUtils.js'
import { createCooperativeSociometricHelpers } from '../src/features/tutoring/cooperativeGroupSociometricUtils.js'
import { buildStudentCooperativeGroupText } from '../src/features/tutoring/cooperativeGroupOutputUtils.js'
import { buildGroupRosterHtml } from '../src/features/tutoring/groupRosterExport.js'

let server, cacheDir, HalfGroupsPanel, signals
test.before(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'avaluapro-teacher-signals-'))
  server = await createServer({ cacheDir, configFile: false, envFile: false, plugins: [react()],
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  })
  signals = await server.ssrLoadModule('/src/features/tutoring/CooperativeRosterSignals.jsx')
  ;({ HalfGroupsPanel } = await server.ssrLoadModule('/src/features/tutoring/HalfGroupsPanel.jsx'))
})
test.after(async () => {
  await server?.close()
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true })
})

const row = (id, halfGroup) => ({ id, name: 'Fictici ' + id, halfGroup })
const roster = [row('a', 'Grup A'), row('b', 'Grup A'), row('c', 'Grup B'), row('d', 'Grup B'), row('e', 'Grup B'), row('f', '')]
const relation = (sourceStudentId, targetStudentId, type) => ({ sourceStudentId, targetStudentId, type })
const relations = [relation('a', 'b', 'avoid'), relation('c', 'b', 'avoid'), relation('b', 'd', 'positive'), relation('f', 'a', 'avoid')]
const read = (Component, props) => renderToStaticMarkup(createElement(Component, props))
const helpers = createCooperativeSociometricHelpers({})

test('l’avaluació obre amb els recomptes de notes i diferencia un zero de la manca de dades', async () => {
  const { TutorialEvaluationWorkspace } = await server.ssrLoadModule('/src/features/tutoring/TutorialEvaluationWorkspace.jsx')
  const summary = {
    studentCount: 4, currentStudentCount: 2, antecedentStudentCount: 1, studentsWithData: 3,
    evaluatedCount: 5, notDevelopedCount: 2, gradeCounts: { A: 2, B: 0, C: 1, D: 1, NA: 1 },
    priorities: [{ id: 'a', name: 'Alumne fictici A', reasons: ['1 competència no assolida'] }],
  }
  const html = read(TutorialEvaluationWorkspace, { summary, renderGrades() { throw Error('La graella s’ha obert abans de demanar-la') } })
  assert.match(html, /aria-pressed="true">Veure el grup/)
  assert.match(html, /3 de 4 alumnes/)
  assert.match(html, /2 de 5/)
  for (const [grade, count] of Object.entries(summary.gradeCounts)) {
    assert.ok(html.includes(`grade-${grade}"`))
    assert.ok(html.includes(`${grade} · ${count}</li>`))
  }
  const empty = read(TutorialEvaluationWorkspace, { summary: {
    ...summary, currentStudentCount: 0, antecedentStudentCount: 0, studentsWithData: 0,
    evaluatedCount: 0, notDevelopedCount: 0, gradeCounts: {}, priorities: [],
  } })
  assert.match(empty, /Sense qualificacions/)
  assert.doesNotMatch(empty, /Distribució dels resultats acadèmics/)
})

test('les dues llistes docents distingeixen el vincle intern, extern, pendent, negatius absents i dades absents', () => {
  const draft = draftFromHalfGroupRoster(roster)
  const session = createHalfGroupDraftSession()
  for (const editing of [false, true]) {
    if (editing) session.change('demo', draft)
    const html = read(HalfGroupsPanel, { students: roster, relations, classId: 'demo', draftSession: session })
    for (const label of ['Vincle negatiu · Dins del grup', 'Vincle negatiu · Entre A i B', 'Sense vincles negatius registrats', 'Sense dades de vincles', 'Vincle negatiu · Pendent de situar']) {
      assert.ok(html.includes(label), label)
    }
    assert.ok(html.includes('aria-hidden="true">Dins del grup</small>'))
    assert.doesNotMatch(html, /title="Vincle negatiu/)
    assert.equal((html.match(/data-link-tone="danger"/g) || []).length, 3) // Llegenda + dos alumnes
    assert.equal((html.match(/data-link-tone="warning"/g) || []).length, 2) // Llegenda + un alumne
  }
  assert.equal(studentRelationWarning('b', roster, relations, draft.assignments).tone, 'danger')
  assert.equal(studentRelationWarning('a', roster, relations, { ...draft.assignments, b: 'Grup B' }).tone, 'warning')
  assert.equal(studentRelationWarning('f', roster, relations, draft.assignments).tone, '')
})

test('el rendiment i l’estrella es llegeixen amb text en consulta i edició, independentment de la categoria sociomètrica', () => {
  for (const [score, level, label, tone] of [[4, 'alt', 'Rendiment alt', 'high'], [2.5, 'mitjà', 'Rendiment mitjà', 'middle'], [1, 'baix', 'Necessita reforç', 'low'], [0, 'sense-dades', 'Sense dades acadèmiques', 'unknown']]) {
    const member = helpers.buildStudentCooperativeProfile({
      profile: { student: roster[0], averageScore: score, evaluatedCount: Number(score > 0), notDevelopedCount: 0, notDevelopedPercent: 0 },
      roleRow: { star: true }, sociometricRow: { category: 'Rebutjat' },
    })
    assert.equal(member.performanceLevel, level)
    assert.ok(member.pedagogicalLabels.some((badge) => badge.label === label))
    for (const editing of [false, true]) {
      const html = read(signals.CooperativeMemberRow, { member, editing })
      assert.ok(html.includes('data-performance="' + tone + '"'))
      assert.ok(html.includes(label))
      assert.ok(html.includes('Estrella docent'))
      assert.doesNotMatch(html, /Rebutjat/)
    }
  }
})

test('equilibri, revisions i manca de dades pertanyen a l’equip', () => {
  const quality = { tone: 'good' }
  const group = { members: [{ performanceLevel: 'mitjà' }], analysis: { quality } }
  for (const [patch, label] of [[{}, 'Equilibrat'], [{ alertTone: 'danger' }, 'Revisió prioritària'], [{ alertTone: 'warning' }, 'A revisar'], [{ members: [] }, 'Grup buit'], [{ members: [{ performanceLevel: 'sense-dades' }] }, 'Sense valoració']]) {
    assert.match(read(signals.CooperativeGroupStatus, { group: { ...group, ...patch } }), new RegExp(label))
  }
})

test('sense cap dada no s’infereix risc d’aïllament ni equilibri, tampoc al detall i al conjunt', () => {
  const members = roster.slice(0, 3).map(student => helpers.buildStudentCooperativeProfile({
    profile: { student, averageScore: 0, evaluatedCount: 0, notDevelopedCount: 0, notDevelopedPercent: 0 },
    sociometricRow: { category: 'Aïllat' },
  }))
  const [group] = helpers.enrichCooperativeGroups([{ members }], [])
  assert.ok(members.every(member => !member.pedagogicalLabels.some(label => label.id === 'vulnerable')))
  assert.equal(group.analysis.score, null)
  assert.equal(group.analysis.quality.tone, 'neutral')
  assert.equal(group.alerts.length, 0)
  assert.equal(helpers.analyzeCooperativeGroupSet([group]).score, null)
  assert.match(read(signals.CooperativeGroupStatus, { group: { ...group, alertTone: 'danger' } }), /Sense valoració/)
})

test('la projecció, còpia i llista d’alumnat no contenen indicadors docents', async () => {
  const member = { student: roster[0], performanceLevel: 'baix', isStar: true, sociometricCategory: 'Rebutjat' }
  const text = buildStudentCooperativeGroupText([{ name: 'Equip', members: [member], memberRoles: { a: 'Material' } }])
  const html = buildGroupRosterHtml([{ name: 'Equip', students: [{ ...member.student, ...member, cooperativeRole: 'Material' }] }])
  for (const output of [text, html]) {
    assert.match(output, /Fictici a/)
    assert.match(output, /Material/)
    assert.doesNotMatch(output, /data-performance|data-link-tone|[Rr]eforç|[Ee]strella|[Rr]ebutjat|baix/)
  }
  const source = await readFile(new URL('../src/features/tutoring/TutoringView.jsx', import.meta.url), 'utf8')
  const projection = source.split('<section className="cooperative-projection-view">')[1].split('</Modal>')[0]
  assert.match(projection, /memberRoles/)
  assert.doesNotMatch(projection, /CooperativeMemberRow|CooperativeRosterLegend|CooperativeGroupStatus|performanceLevel|isStar|data-performance|sociometricCategory/)
})
