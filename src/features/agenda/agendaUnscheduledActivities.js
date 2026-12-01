import { summarizeUnscheduledActivitiesThroughTemporalUnit } from '../../domain/planning/scheduler.js'

/** Un esborrany importat encara no ha iniciat cap calendarització. */
export function summarizeAgendaUnscheduledActivities(setups = []) {
  const scheduledSetups = setups.filter((setup) => setup.application.status === 'active'
    || setup.existingSessionBundles.length > 0)
  return {
    activities: scheduledSetups.flatMap((setup) =>
      summarizeUnscheduledActivitiesThroughTemporalUnit(setup).map((activity) => ({
        ...activity,
        planningUnitCode: setup.planningUnit.code,
        planningUnitId: setup.planningUnit.id,
        planningUnitTitle: setup.planningUnit.title,
        subject: setup.application.subject,
      }))),
    hasApplications: scheduledSetups.length > 0,
  }
}
