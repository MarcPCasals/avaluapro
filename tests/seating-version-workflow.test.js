import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import test from 'node:test'
import { getSavedSeatingAssignments, getUnseatedStudentIds, normalizeSavedSeatingRestrictions } from '../src/features/tutoring/seatingPlanHistoryUtils.js'

// Exercita els controladors del component amb estat sintètic, sense DOM ni connectors remots.
const source = await readFile(new URL('../src/features/tutoring/TutoringView.jsx', import.meta.url), 'utf8')
function handler(name, nextName, scope) {
  const start = source.indexOf(`  const ${name} =`)
  const end = source.indexOf(`  const ${nextName}`, start)
  return vm.runInNewContext(`${source.slice(start, end)}; ${name}`, scope)
}
function fixture() {
  const state = {}
  const scope = {
    normalizeSeatingLayout: layout => ({ ...layout }), normalizeSeatingBlocks: blocks => blocks || [],
    getSavedSeatingAssignments, getUnseatedStudentIds, normalizeSavedSeatingRestrictions,
    getGridSeatId: (x, y) => `seat_${x}_${y}`, DEFAULT_SEATING_BLOCKS: [3],
    classStudents: [{ id: 'fictici-1' }, { id: 'fictici-2' }],
  }
  for (const name of new Set(source.match(/setSeating\w+|setLoadedSeatingPlanId|setSelectedSeating\w+/g))) {
    scope[name] = value => { state[name] = value }
  }
  const load = handler('handleLoadTutorialSeatingPlan', 'handleOpenTutorialSeatingTool', scope)
  return { state, scope, load }
}
const original = {
  id: 'version-1', title: 'Inici', isActive: true, observation: 'Observació fictícia',
  layout: { blocks: [3], rows: 2, lockedStudentIds: [], seatingRestrictions: { blockedSeatIds: ['seat_2_1'] } },
  seats: [{ studentId: 'fictici-1', x: 1, y: 0, isLocked: true }],
}

test('carregar per modificar conserva el nom, l’activació, els llocs i els alumnes fixats', () => {
  const { state, load } = fixture()
  load(original)
  assert.equal(state.setSeatingSaveMode, 'update')
  assert.equal(state.setSeatingPlanName, 'Inici')
  assert.equal(state.setSeatingSaveAsActive, true)
  assert.deepEqual(state.setSeatingManualSeatByStudentId, { 'fictici-1': 'seat_1_0' })
  assert.deepEqual(Array.from(state.setSeatingLockedStudentIds), ['fictici-1'])
  assert.deepEqual(state.setSeatingUnseatedStudentIds, ['fictici-2'])
  assert.deepEqual(state.setSeatingRestrictions.blockedSeatIds, ['seat_2_1'])
  assert.equal(state.setSelectedSeatingPlanId, '')
})

test('crear una nova versió parteix de l’anterior i no substitueix l’activa per defecte', () => {
  const { state, load } = fixture()
  load(original, 'new')
  assert.equal(state.setSeatingSaveMode, 'new')
  assert.equal(state.setSeatingPlanName, 'Inici · nova versió')
  assert.equal(state.setSeatingSaveAsActive, false)
  assert.equal(state.setLoadedSeatingPlanId, original.id)
  assert.equal(state.setSeatingPlanObservation, original.observation)
  assert.deepEqual(original.seats, [{ studentId: 'fictici-1', x: 1, y: 0, isLocked: true }])
})

function saveFixture(overrides = {}) {
  const { scope, state } = fixture()
  const calls = []
  Object.assign(scope, {
    selectedSeatingPlan: null, seatingSaveBusy: false, seatingSaveMode: 'update',
    loadedSeatingPlan: original, activeClassId: 'fictici-class', seatingSaveAsActive: true,
    generatedSeatingPlan: { layout: original.layout, placements: [{ studentId: 'fictici-1', seat: { x: 2, y: 1 } }] },
    generatedSeatingPlanAnalysis: { conflicts: [], quality: { label: 'Correcta' }, score: 80 },
    seatingIterationObjective: 'balanced', seatingRestrictions: {}, seatingLockedStudentIds: [],
    seatingPlanName: 'Inici revisat', seatingPlanObservation: 'Canvis ficticis',
    formatShortDate: value => value, getTodayDateInput: () => '2026-10-12',
    updateTutorialSeatingPlan: async (id, patch) => calls.push({ action: 'update', id, patch }),
    saveTutorialSeatingPlan: async patch => { calls.push({ action: 'new', patch }); return { id: 'version-2' } },
    ...overrides,
  })
  return { state, calls, save: handler('handleSaveTutorialSeatingPlan', 'handleLoadTutorialSeatingPlan', scope) }
}

test('guardar canvis actualitza la versió carregada amb els llocs editats', async () => {
  const { save, state, calls } = saveFixture()
  await save()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].action, 'update')
  assert.equal(calls[0].id, original.id)
  assert.equal(calls[0].patch.seats[0].x, 2)
  assert.equal(state.setLoadedSeatingPlanId, original.id)
  assert.equal(state.setSeatingSaveBusy, false)
})

test('guardar una còpia crea una versió nova i les desades següents actualitzen aquesta còpia', async () => {
  const { save, state, calls } = saveFixture({ seatingSaveMode: 'new', seatingSaveAsActive: false })
  await save()
  assert.equal(calls[0].action, 'new')
  assert.equal(calls[0].patch.isActive, false)
  assert.equal(state.setLoadedSeatingPlanId, 'version-2')
  assert.equal(state.setSeatingSaveMode, 'update')
})

test('una vista de consulta no desa la proposta oculta i els errors mantenen el treball editable', async () => {
  const preview = saveFixture({ selectedSeatingPlan: original })
  await preview.save()
  assert.equal(preview.calls.length, 0)
  const failed = saveFixture({ updateTutorialSeatingPlan: async () => { throw new Error('Error fictici') } })
  await failed.save()
  assert.equal(failed.state.setSeatingSaveMessage, 'Error fictici')
  assert.equal(failed.state.setSeatingSaveBusy, false)
  assert.equal(failed.state.setLoadedSeatingPlanId, undefined)
})


test('obrir l’eina carrega la disposició activa per modificar i duplicar prepara una còpia editable', () => {
  const { scope, state, load } = fixture()
  Object.assign(scope, {
    classTutorialSeatingPlan: original, resumeSeatingDraftRef: { current: false },
    handleLoadTutorialSeatingPlan: load,
    setComparisonSeatingPlanId: value => { state.comparison = value },
    setActiveRelationshipTool: value => { state.tool = value },
  })
  handler('handleOpenTutorialSeatingTool', 'handleDuplicateTutorialSeatingPlan', scope)()
  assert.equal(state.setLoadedSeatingPlanId, original.id)
  assert.equal(state.setSeatingSaveMode, 'update')
  assert.equal(state.tool, 'seating')
  assert.equal(state.setSeatingWorkspacePanel, '')
  assert.equal(state.setSeatingMoveStudentId, '')
  handler('handleDuplicateTutorialSeatingPlan', 'handleSetActiveTutorialSeatingPlan', scope)(original)
  assert.equal(state.setSeatingSaveMode, 'new')
  assert.equal(state.setSeatingWorkspacePanel, 'save')
})

test('seleccionar un pendent torna al plànol i permet triar la primera taula amb teclat', () => {
  const events = []
  const seat = { focus: () => events.push('focus') }
  const board = { querySelector: selector => selector === '[data-free-seat="true"]' ? seat : null }
  const control = { closest: () => board }
  const start = handler('startSeatingMove', 'editSeatingVersion', {
    openSeatingPanel: panel => events.push(panel),
    setSeatingMoveStudentId: id => events.push(id),
  })
  start('fictici-pendent', control)
  assert.deepEqual(events, ['', 'fictici-pendent', 'focus'])
})

test('posar un pendent en una taula ocupada substitueix l’alumne i conserva els llocs fixos', () => {
  const state = { pending: ['pendent'], manual: { assegut: 'taula-1', fix: 'taula-2' }, empty: [] }
  const click = handler('handleSeatingSeatClick', 'handleAutoAssignHalfGroupPositions', {
    seatingHalfGroupAssignmentMode: '', seatingBlockSeatMode: false, selectedSeatingPlan: null,
    seatingMoveStudentId: 'pendent', seatingRestrictions: { blockedSeatIds: ['bloquejada'] },
    seatingLockedStudentIds: ['fix'], generatedSeatingPlan: { placements: [] },
    captureSeatingQualityBaseline() {}, setSelectedSeatingPlanId() {}, setSeatingMoveStudentId() {},
    setSeatingManualSeatByStudentId: update => { state.manual = update(state.manual) },
    setSeatingManualEmptySeatIds: update => { state.empty = update(state.empty) },
    setSeatingUnseatedStudentIds: update => { state.pending = update(state.pending) },
  })
  click({ id: 'taula-2', enabled: true }, { studentId: 'fix' })
  click({ id: 'bloquejada', enabled: true }, null)
  assert.deepEqual(state.pending, ['pendent'])
  click({ id: 'taula-1', enabled: true }, { studentId: 'assegut' })
  assert.deepEqual([...state.pending], ['assegut'])
  assert.deepEqual({ ...state.manual }, { pendent: 'taula-1', fix: 'taula-2' })
})

test('cercar una millora conserva la disposició si la millor alternativa empitjora el resultat', () => {
  const messages = []
  const improve = handler('handleImproveSeatingPlan', 'handleRecalculateSeatingZone', {
    selectedSeatingPlan: null, seatingVariant: 0, generatedSeatingPlanAnalysis: { score: 85, conflicts: [] },
    captureSeatingQualityBaseline() {}, getLockedSeatingAssignments: () => ({}),
    buildSeatingIterationCandidate: () => ({ analysis: { score: 70, conflicts: [] } }),
    selectBestSeatingCandidate: candidates => candidates[0],
    setSeatingIterationMessage: message => messages.push(message),
  })
  improve()
  assert.match(messages[0], /Es conserven els llocs/)
})

test('tornar de Tutoria reprèn l’esborrany de seients sense carregar la versió activa al damunt', () => {
  const { scope, state } = fixture()
  const resumeSeatingDraftRef = { current: true }
  Object.assign(scope, {
    classTutorialSeatingPlan: original, resumeSeatingDraftRef,
    handleLoadTutorialSeatingPlan() { assert.fail('S’ha perdut l’esborrany de la sessió') },
    setComparisonSeatingPlanId() {}, setActiveRelationshipTool: tool => { state.tool = tool },
  })
  handler('handleOpenTutorialSeatingTool', 'handleDuplicateTutorialSeatingPlan', scope)()
  assert.equal(state.tool, 'seating')
  assert.equal(state.setSeatingWorkspacePanel, '')
  assert.equal(resumeSeatingDraftRef.current, false)
  assert.equal(state.setSeatingManualSeatByStudentId, undefined)
})
