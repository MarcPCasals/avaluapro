import { useState } from 'react'
import { AgendaSessionAdjustDialog } from '../../src/features/agenda/AgendaSessionDialogs.jsx'
import { buildAgendaSessionReplacement } from '../../src/domain/planning/scheduler.js'
import '../../src/App.css'
import '../../src/features/agenda/agenda.css'

const application = { id: 'synthetic-app', ownerUid: 'synthetic-teacher', classId: 'synthetic-class', planningUnitId: 'synthetic-up' }
const planningUnit = { id: 'synthetic-up', code: 'UP sintètica' }
const activities = ['Experiment', 'Posada en comú', 'Retorn'].map((title, index) => ({
  id: `synthetic-${index}`, code: `A${index + 1}`, title, type: 'activity',
  planningUnitId: planningUnit.id, availableMinutes: 20, plannedMinutes: 20,
}))
const bundle = { application, planningUnit,
  session: { id: 'synthetic-session', applicationId: application.id, classId: application.classId,
    startsAt: '2099-12-01T09:00:00', durationMinutes: 60, status: 'planned' },
  items: [{ id: 'synthetic-item', sourceActivityId: 'synthetic-original', title: 'Contingut previst', plannedMinutes: 55, order: 0, type: 'activity' }], results: [] }

export function AgendaMultipleActivitiesFixture() {
  const [open, setOpen] = useState(true)
  const [result, setResult] = useState('')
  const build = async (_, changes) => buildAgendaSessionReplacement({ application,
    existingSessionBundles: [bundle], targetSessionId: bundle.session.id,
    disposition: changes.disposition, title: changes.title, plannedMinutes: changes.plannedMinutes,
    replacementActivities: (changes.replacementSelections || changes.recoverySelections)?.map((selection) => ({
      activity: activities.find((activity) => activity.id === selection.id),
      plannedMinutes: selection.plannedMinutes, isRecovery: Boolean(changes.recoverySelections),
    })), candidates: [{ date: '2099-12-03', startsAt: '2099-12-03T09:00:00', durationMinutes: 60, timetableSlotId: 'synthetic-slot' }],
    options: { now: '2099-11-30T09:00:00' } })
  return <main><h1>Selecció múltiple · dades sintètiques</h1><p>{result}</p><button onClick={() => setOpen(true)}>Reobrir</button>{open && <AgendaSessionAdjustDialog
    bundle={bundle} initialAction="replacement" onClose={() => setOpen(false)} onSaved={() => {}}
    onLoadReplacementActivities={async () => activities}
    onLoadRecoveryOptions={async () => activities.map((activity) => ({ ...activity, isManuallyCompleted: true }))}
    onBuildReplacement={build}
    onConfirmReplacement={async (preview) => setResult(preview.sessions[0].items.map((item) => `${item.title}: ${item.plannedMinutes} min`).join(' · '))}
  />}</main>
}
