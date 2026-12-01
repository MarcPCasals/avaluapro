import assert from 'node:assert/strict'
import test from 'node:test'

import { getManuallyCompletedRecoveryOptions, getRecoveryPlanningUnits, sortAgendaRecoveryOptions } from '../src/features/agenda/agendaRecoveryOptions.js'

test('Recuperar anterior només consulta la UP de la sessió, encara que hi hagi activitats fetes en una UP anterior', () => {
  const units = [
    { id: 'up-1-1', ownerUid: 'teacher-1' },
    { id: 'up-1-2', ownerUid: 'teacher-1' },
    { id: 'up-other', ownerUid: 'teacher-2' },
  ]
  const bundle = { planningUnit: { id: 'up-1-2' } }

  assert.deepEqual(
    getRecoveryPlanningUnits(units, bundle, { uid: 'teacher-1' }, 'teacher@example.test').map((unit) => unit.id),
    ['up-1-2'],
  )
})

test('una activitat marcada com a feta es pot recuperar encara que no tingui sessió', () => {
  const activities = [
    { id: 'done', title: 'Experiment anterior', plannedMinutes: 80 },
    { id: 'pending', title: 'Activitat pendent', plannedMinutes: 20 },
  ]
  const options = getManuallyCompletedRecoveryOptions({
    activities,
    overrides: [{ activityId: 'done', changes: { manuallyCompleted: true }, updatedAt: '2026-11-25' }],
    session: { durationMinutes: 60 },
    unit: { id: 'up-1', code: 'UP 1', title: 'La matèria' },
  })

  assert.equal(options.length, 1)
  assert.equal(options[0].sourceActivityId, 'done')
  assert.equal(options[0].sourcePlanningUnitId, 'up-1')
  assert.equal(options[0].plannedMinutes, 55)
  assert.equal(options[0].isManuallyCompleted, true)
})

test('una marca posterior que desfà el fet exclou l’activitat de recuperació', () => {
  const options = getManuallyCompletedRecoveryOptions({
    activities: [{ id: 'done', title: 'Experiment anterior', plannedMinutes: 30 }],
    overrides: [
      { activityId: 'done', changes: { manuallyCompleted: true }, updatedAt: '2026-11-24' },
      { activityId: 'done', changes: { manuallyCompleted: false }, updatedAt: '2026-11-25' },
    ],
    session: { durationMinutes: 60 },
    unit: { id: 'up-1' },
  })

  assert.deepEqual(options, [])
})

test('les classes recents apareixen abans de les antigues i de les marques sense sessió', () => {
  const options = sortAgendaRecoveryOptions([
    { id: 'old', lastStartsAt: '2026-11-13T09:00:00' },
    { id: 'manual', markedDoneAt: '2026-11-25T12:00:00' },
    { id: 'recent', lastStartsAt: '2026-11-30T09:00:00' },
  ])

  assert.deepEqual(options.map((option) => option.id), ['recent', 'manual', 'old'])
})
