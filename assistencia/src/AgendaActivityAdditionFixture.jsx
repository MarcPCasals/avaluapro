import { buildSessionActivityInsertion } from '../../src/domain/planning/sessionActivityInsertion.js'
import { useState } from 'react'
import { AgendaSessionDetail } from '../../src/features/agenda/AgendaSessionViews.jsx'
import { buildSessionActivitiesAddition, getSessionActivityChoices } from '../../src/domain/planning/sessionActivityChoices.js'
import '../../src/App.css'
import '../../src/features/agenda/agenda.css'

const application = { id: 'synthetic-app', planningUnitId: 'synthetic-up', classId: 'synthetic-class', ownerUid: 'synthetic-teacher' }
const planningUnit = { id: 'synthetic-up', code: 'UP sintètica', title: 'Afegir activitats · dades sintètiques' }
const activities = ['Lectura', 'Experiment'].map((title, index) => ({
  id: `synthetic-${index}`, title, type: 'activity', plannedMinutes: 20,
}))
const initial = ['target', 'later'].map((id, index) => ({
  application, planningUnit,
  session: { id, applicationId: application.id, ownerUid: application.ownerUid, classId: application.classId,
    startsAt: `2099-12-0${index + 1}T09:00:00`, durationMinutes: 60, status: 'planned' },
  items: index ? activities.map((activity, order) => ({ id: `later-${activity.id}`, sourceActivityId: activity.id,
    sessionId: id, title: activity.title, plannedMinutes: 20, type: 'activity', order }))
    : [{ id: 'original', sourceActivityId: 'synthetic-original', sessionId: id, title: 'Activitat existent', plannedMinutes: 35, type: 'activity', order: 0 }],
  results: [],
}))

export function AgendaActivityAdditionFixture() {
  const [bundles, setBundles] = useState(initial)
  const input = { application, activities, existingSessionBundles: bundles, targetSessionId: 'target' }
  return <main><h1>Afegir activitats · conjunt sintètic</h1><AgendaSessionDetail bundle={bundles[0]} classes={[]} onAdjust={() => {}}
    onLoadActivities={async () => getSessionActivityChoices(input)}
    onPreviewAdd={async (selections) => buildSessionActivityInsertion(input, selections)}
    onConfirmAdd={async (preview) => setBundles(preview.sessions.map((bundle) => ({ ...bundle, application, planningUnit })))}
    onAddActivity={async (selections) => {
      const result = buildSessionActivitiesAddition(input, selections)
      const removed = new Set(result.removedItems.map((item) => item.id))
      const changed = new Map(result.changedItems.map((item) => [item.id, item]))
      setBundles(bundles.map((bundle) => ({ ...bundle, items: [
        ...bundle.items.filter((item) => !removed.has(item.id)).map((item) => changed.get(item.id) || item),
        ...(bundle.session.id === 'target' ? result.addedItems : []),
      ] })))
    }} /></main>
}
