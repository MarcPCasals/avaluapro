import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSessionActivityInsertion, createCalendarSession, createSessionItem, createBabeliumItem } from '../src/domain/planning/index.js'
const application = { id: 'app', planningUnitId: 'up', classId: 'synthetic', ownerUid: 'teacher' }
const options = { now: '2099-11-30T09:00:00' }
function makeBundle(id, day, items, extra = {}) {
  const session = createCalendarSession({ id, ownerUid: 'teacher', applicationId: 'app', classId: 'synthetic',
    startsAt: `2099-12-${day}T09:00:00`, durationMinutes: 60, status: 'planned', ...extra }, options)
  return { session, results: [], items: items.map(([sourceActivityId, plannedMinutes], order) => createSessionItem({
    id: `${id}-${sourceActivityId}`, ownerUid: 'teacher', applicationId: 'app', sessionId: id,
    title: sourceActivityId, type: 'activity', sourceActivityId, plannedMinutes, order,
  }, options)) }
}
function setup() {
  return { application, activities: ['chosen-1', 'chosen-2'].map((id) => ({ id, title: id, type: 'activity', plannedMinutes: 20 })),
    existingSessionBundles: [makeBundle('target', '01', [['original', 40]]), makeBundle('later', '03', [['chosen-1', 20], ['chosen-2', 20]])],
    targetSessionId: 'target', candidates: [], calendarEvents: [],
  }
}
const selections = ['chosen-1', 'chosen-2'].map((id) => ({ id, plannedMinutes: 20 }))

test('l’addició amb excés mostra el dominó sense duplicar els minuts traslladats', () => {
  const input = setup()
  const before = structuredClone(input)
  const preview = buildSessionActivityInsertion(input, selections, options)
  assert.equal(preview.kind, 'agenda-activity-insertion')
  assert.deepEqual(preview.sessions[0].items.slice(0, 2).map((item) => item.sourceActivityId), ['chosen-1', 'chosen-2'])
  const totals = {}
  for (const bundle of preview.sessions) {
    assert.ok(bundle.items.reduce((sum, item) => sum + item.plannedMinutes, 0) <= 55)
    for (const item of bundle.items) totals[item.sourceActivityId] = (totals[item.sourceActivityId] || 0) + item.plannedMinutes
  }
  assert.deepEqual(totals, { 'chosen-1': 20, 'chosen-2': 20, original: 40 })
  assert.deepEqual(input, before)
  assert.deepEqual(preview.restoredActivityIds, ['chosen-1', 'chosen-2'])
})

test('si la selecció supera una sessió, es reparteix entre les següents sense perdre temps', () => {
  const input = setup()
  input.activities[0].plannedMinutes = 80
  input.existingSessionBundles[1].items = []
  input.candidates = [{ date: '2099-12-04', startsAt: '2099-12-04T09:00:00', durationMinutes: 60, timetableSlotId: 'slot' }]
  const preview = buildSessionActivityInsertion(input, [{ id: 'chosen-1', plannedMinutes: 80 }], options)
  assert.equal(preview.sessions.flatMap((bundle) => bundle.items).filter((item) => item.sourceActivityId === 'chosen-1').reduce((sum, item) => sum + item.plannedMinutes, 0), 80)
})

test('el dominó respecta Babèlium, les activitats fixades i rebutja una manca de sessions', () => {
  const input = setup()
  const target = input.existingSessionBundles[0]
  target.session.babeliumEnabled = true
  target.items[0].plannedMinutes = 10
  target.items[0].fixedToSession = true
  target.items.unshift(createBabeliumItem(target.session, options))
  input.candidates = [{ date: '2099-12-04', startsAt: '2099-12-04T09:00:00', durationMinutes: 60, timetableSlotId: 'slot' }]
  const preview = buildSessionActivityInsertion(input, selections, options)
  const updated = preview.sessions.find((bundle) => bundle.session.id === 'target')
  assert.ok(updated.items.some((item) => item.id === target.items[1].id && item.fixedToSession))
  assert.ok(updated.items.some((item) => item.id === 'babelium_target'))
  const noRoom = setup()
  noRoom.existingSessionBundles = [noRoom.existingSessionBundles[0]]
  assert.throws(() => buildSessionActivityInsertion(noRoom, selections, options), /prou sessions/)
  noRoom.existingSessionBundles[0].session.status = 'held'
  assert.throws(() => buildSessionActivityInsertion(noRoom, selections, options), /dades de classe/)
})
