import { getManuallyCompletedActivityIds } from '../../domain/planning/classPlanning.js'

/** Recuperar anterior només pot proposar activitats de la UP de la sessió. */
export function getRecoveryPlanningUnits(units = [], bundle, user, userEmail) {
  return units.filter((unit) => unit.id === bundle.planningUnit.id
    && (unit.ownerUid === user?.uid
      || unit.accessByEmail?.[userEmail]?.role === 'tutoringCollaborator'))
}

/** Activitats fetes manualment que ja no necessiten tenir cap sessió a l'Agenda. */
export function getManuallyCompletedRecoveryOptions({ activities = [], overrides = [], unit, session }) {
  const completedIds = getManuallyCompletedActivityIds(overrides)
  const completedAtById = new Map([...overrides]
    .sort((left, right) => String(left.updatedAt || left.createdAt || '')
      .localeCompare(String(right.updatedAt || right.createdAt || '')))
    .filter((override) => override.changes?.manuallyCompleted === true)
    .map((override) => [override.activityId, override.updatedAt || override.createdAt || '']))
  const programmableMinutes = Math.max(1,
    Number(session.durationMinutes) - 5 - (session.babeliumEnabled ? 30 : 0))

  return activities.flatMap((activity, index) => {
    if (!completedIds.has(activity.id)) return []
    const plannedMinutes = Number(activity.plannedMinutes)
    return [{
      id: `${unit.id}:activity:${activity.id}`,
      fallbackRank: activities.length - index,
      isManuallyCompleted: true,
      isProgrammingFallback: true,
      lastStartsAt: '',
      markedDoneAt: completedAtById.get(activity.id) || '',
      plannedMinutes: Number.isFinite(plannedMinutes) && plannedMinutes > 0
        ? Math.min(plannedMinutes, programmableMinutes)
        : programmableMinutes,
      segmentCount: Number.isFinite(plannedMinutes) && plannedMinutes > 0
        ? Math.max(1, Math.ceil(plannedMinutes / programmableMinutes))
        : 1,
      segmentIndex: 0,
      sourceActivity: activity,
      sourceActivityId: activity.id,
      sourcePlanningUnitId: unit.id,
      sourcePlanningUnitLabel: [unit.code, unit.title].filter(Boolean).join(' · '),
      title: activity.title,
      type: activity.type || 'activity',
    }]
  })
}

/** Combina sessions i marques manuals per mostrar primer les activitats més recents. */
export function sortAgendaRecoveryOptions(options = []) {
  return [...options].sort((left, right) => {
    const leftDate = left.lastStartsAt || left.markedDoneAt || ''
    const rightDate = right.lastStartsAt || right.markedDoneAt || ''
    if (leftDate !== rightDate) return rightDate.localeCompare(leftDate)
    return (Number(left.fallbackRank) || 0) - (Number(right.fallbackRank) || 0)
  })
}
