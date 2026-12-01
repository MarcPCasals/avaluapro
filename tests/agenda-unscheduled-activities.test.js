import assert from 'node:assert/strict'
import test from 'node:test'
import { summarizeAgendaUnscheduledActivities } from '../src/features/agenda/agendaUnscheduledActivities.js'

function setup(id, status, activities, bundles = []) {
  return {
    application: { id: `app-${id}`, status, subject: 'Ciències' },
    planningUnit: { id, code: 'UP 1.2', title: 'Unitat sintètica' },
    temporalUnit: { endsOn: '2027-01-29' },
    activities,
    existingSessionBundles: bundles,
    activityOverrides: [],
    calendarEvents: [],
  }
}

test('una còpia importada de 68 activitats sense calendaritzar no infla el romanent de la còpia prevista', () => {
  const importedActivities = Array.from({ length: 68 }, (_, index) => ({
    id: `activity-${index}`, title: `Activitat ${index}`, plannedMinutes: 10,
  }))
  const bundles = Array.from({ length: 13 }, (_, index) => ({
    session: { id: `session-${index}`, startsAt: `2027-01-${String(index + 1).padStart(2, '0')}T09:00:00`, durationMinutes: 60, status: 'planned' },
    items: importedActivities.slice(index * 5, index * 5 + 5).map((activity) => ({
      id: `item-${activity.id}`, sourceActivityId: activity.id, plannedMinutes: 10,
    })),
  }))
  const planned = setup('scheduled', 'active', importedActivities, bundles)
  const draft = setup('imported-copy', 'draft', importedActivities.map((activity) => ({
    ...activity, id: `copy-${activity.id}`,
  })))
  const result = summarizeAgendaUnscheduledActivities([draft, planned])
  assert.deepEqual(result.activities.map((activity) => activity.id), ['activity-65', 'activity-66', 'activity-67'])
  assert.ok(result.activities.every((activity) => activity.planningUnitId === 'scheduled'))
})

test('una calendarització incompleta conserva els minuts parcials i els que queden després de la UT', () => {
  const activities = [
    { id: 'pc', title: 'Prova', plannedMinutes: 55 },
    { id: 'return', title: 'Retorn', plannedMinutes: 30 },
    { id: 'late', title: 'Fora de termini', plannedMinutes: 20 },
  ]
  const result = summarizeAgendaUnscheduledActivities([setup('up', 'active', activities, [
    { session: { id: 'inside', startsAt: '2027-01-25T09:00:00', durationMinutes: 60, status: 'planned' }, items: [
      { id: 'pc-item', sourceActivityId: 'pc', plannedMinutes: 55 },
      { id: 'return-item', sourceActivityId: 'return', plannedMinutes: 15 },
    ] },
    { session: { id: 'after', startsAt: '2027-02-01T09:00:00', durationMinutes: 60, status: 'planned' }, items: [
      { id: 'late-item', sourceActivityId: 'late', plannedMinutes: 20 },
    ] },
  ])])
  assert.deepEqual(result.activities.map(({ id, remainingMinutes }) => ({ id, remainingMinutes })), [
    { id: 'return', remainingMinutes: 15 }, { id: 'late', remainingMinutes: 20 },
  ])
})

test('les connexions antigues amb sessions també compten encara que conservin estat draft', () => {
  const activity = { id: 'pending', plannedMinutes: 20 }
  const result = summarizeAgendaUnscheduledActivities([setup('legacy', 'draft', [activity], [{
    session: { id: 's', startsAt: '2027-01-25T09:00:00', status: 'planned', durationMinutes: 60 }, items: [],
  }])])
  assert.equal(result.activities.length, 1)
  assert.equal(result.hasApplications, true)
  assert.equal(summarizeAgendaUnscheduledActivities([setup('draft', 'draft', [activity])]).hasApplications, false)
})
