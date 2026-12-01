import { buildSessionActivitiesAddition } from './sessionActivityChoices.js'
import { buildAgendaItemsReflow } from './scheduler.js'

/** Trasllada la selecció una sola vegada i reparteix el contingut mòbil posterior. */
export function buildSessionActivityInsertion(input, selections, options = {}) {
  const addition = buildSessionActivitiesAddition(input, selections, { ...options, allowOverflow: true })
  const removedIds = new Set(addition.removedItems.map((item) => item.id))
  const changed = new Map(addition.changedItems.map((item) => [item.id, item]))
  const bundles = input.existingSessionBundles.map((bundle) => ({ ...bundle,
    items: bundle.items.filter((item) => !removedIds.has(item.id)).map((item) => changed.get(item.id) || item),
  }))
  const preview = buildAgendaItemsReflow({ ...input, options, existingSessionBundles: bundles,
    additionalActivities: addition.addedItems })
  if (preview.unscheduled.length) {
    throw new Error('No hi ha prou sessions disponibles per desplaçar totes les activitats. No s’ha desat cap canvi.')
  }
  const rewrittenIds = new Set([...preview.sessions.map((bundle) => bundle.session.id), ...preview.removedSessions.map((session) => session.id)])
  return { ...preview, kind: 'agenda-activity-insertion',
    removedItems: [...new Map([...preview.removedItems, ...addition.removedItems].map((item) => [item.id, item])).values()],
    changedLockedItems: [...new Map([...addition.changedItems.filter((item) => !rewrittenIds.has(item.sessionId)),
      ...preview.changedLockedItems].map((item) => [item.id, item])).values()],
    restoredActivityIds: selections.map((selection) => selection.id),
  }
}
