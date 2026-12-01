import { getClassPlanningSubjects, planningSubjectsMatch, sessionMatchesPlanningSubject } from './subjects.js'
import { combineAgendaSessionItems, isFixedAgendaItem } from './agendaItems.js'
import {
  createActivityResult,
  createCalendarSession,
  createSessionItem,
} from './model.js'
import { getProgrammableMinutes, selectEffectiveTimetable } from './rules.js'
import { BABELIUM_MINUTES, createBabeliumItem, isBabeliumItem } from './babelium.js'
import { getSessionOccurrenceKey, reconcileSessionOccurrences } from './sessionOccurrences.js'
import { getManuallyCompletedActivityIds } from './classPlanning.js'

const BLOCKING_EVENT_TYPES = new Set(['holiday', 'nonTeaching', 'specialDay', 'cancellation'])

/**
 * La data que tria el docent representa l'inici real de la programació, no el
 * dia en què la incorpora a l'Agenda. Per això pot ser anterior a avui, però
 * sempre ha de quedar dins del curs acadèmic actiu.
 */
export function resolveSchedulingStartDate({ academicYear, startDate }) {
  if (!startDate) throw new Error('Cal indicar la data d’inici de la programació.')
  if (academicYear?.startsOn && startDate < academicYear.startsOn) {
    throw new Error('La data d’inici no pot ser anterior al curs acadèmic.')
  }
  if (academicYear?.endsOn && startDate > academicYear.endsOn) {
    throw new Error('La data d’inici no pot ser posterior al curs acadèmic.')
  }
  return startDate
}

function compareOrder(left, right) {
  return Number(left.order) - Number(right.order) || String(left.id).localeCompare(String(right.id))
}

function nextDate(dateKey) {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function weekdayFromDate(dateKey) {
  const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay()
  return weekday === 0 ? 7 : weekday
}

function eventAppliesToClass(event, classId) {
  return !Array.isArray(event.classIds) || event.classIds.length === 0 || event.classIds.includes(classId)
}

function eventCoversDate(event, dateKey) {
  return event.startsOn <= dateKey && (event.endsOn || event.startsOn) >= dateKey
}

function eventBlocksTimetableSlot(event, slot) {
  if (event.sessionId) return false
  return !event.timetableSlotId || event.timetableSlotId === slot.id
}

function getSessionBlockingEvent(calendarEvents, session) {
  const date = String(session.startsAt).slice(0, 10)
  return calendarEvents.find(event => BLOCKING_EVENT_TYPES.has(event.type)
    && eventCoversDate(event, date) && eventAppliesToClass(event, session.classId)
    && (!event.sessionId || event.sessionId === session.id)
    && (!event.timetableSlotId || event.timetableSlotId === session.timetableSlotId))
}

function candidateKey(candidate) {
  return `${candidate.date}__${candidate.timetableSlotId || candidate.calendarEventId || ''}__${String(candidate.startsAt).slice(0, 19)}`
}

function existingItemsSignature(items = []) {
  return items.filter((item) => !isBabeliumItem(item)).map((item) => [
    item.sourceActivityId || '',
    Number(item.segmentIndex) || 0,
    item.plannedMinutes == null ? '' : Number(item.plannedMinutes),
    item.type || 'activity',
  ].join(':')).join('|')
}

function sessionBundleParallelKey(bundle) {
  const session = bundle?.session
  if (!session?.subgroupId && !session?.parallelProgrammingKey) return ''
  return [
    String(session.startsAt).slice(0, 10),
    Number(session.durationMinutes) || 0,
    session.parallelProgrammingKey || 'automatic-half-groups',
    existingItemsSignature(bundle.items || bundle.existingItems),
  ].join('__')
}

/**
 * Agrupa les franges físiques A/B que comparteixen una mateixa sessió
 * pedagògica. Les franges es conserven separades per poder passar llista a
 * cada mig grup, però la cronologia i els recomptes poden tractar-les com una
 * sola passa de la UP.
 */
export function groupParallelSessionBundles(sessionBundles = []) {
  const buckets = new Map()
  for (const bundle of sessionBundles) {
    const key = sessionBundleParallelKey(bundle)
    if (!key) continue
    buckets.set(key, [...(buckets.get(key) || []), bundle])
  }
  const parallelKeys = new Set([...buckets.entries()]
    .filter(([, bucket]) => bucket.length > 1 && (
      bucket.some((bundle) => bundle.session.parallelProgrammingKey)
      || new Set(bucket.map((bundle) => bundle.session.subgroupId)).size > 1
    ))
    .map(([key]) => key))
  const groups = []
  const groupByKey = new Map()
  for (const bundle of sessionBundles) {
    const key = sessionBundleParallelKey(bundle)
    if (!key || !parallelKeys.has(key)) {
      groups.push({ bundles: [bundle], isParallel: false })
      continue
    }
    let group = groupByKey.get(key)
    if (!group) {
      group = { bundles: [], isParallel: true }
      groupByKey.set(key, group)
      groups.push(group)
    }
    group.bundles.push(bundle)
  }
  return groups
}

function parallelDraftKey(draft) {
  if (!draft?.candidate?.subgroupId && !draft?.candidate?.parallelProgrammingKey) return ''
  return [
    draft.candidate.date,
    Number(draft.candidate.durationMinutes) || 0,
    draft.candidate.parallelProgrammingKey || 'automatic-half-groups',
    existingItemsSignature(draft.existingItems),
  ].join('__')
}

/**
 * Dues franges de mig grup del mateix dia representen una sola passa de la
 * seqüència: A i B han de rebre el mateix contingut encara que tinguin hores
 * diferents. La unitat lògica conserva totes dues sessions reals, però només
 * consumeix una vegada els minuts de la UP.
 */
function buildLogicalDrafts(drafts) {
  const parallelBuckets = new Map()
  for (const draft of drafts) {
    const key = parallelDraftKey(draft)
    if (!key) continue
    parallelBuckets.set(key, [...(parallelBuckets.get(key) || []), draft])
  }
  const validParallelKeys = new Set([...parallelBuckets.entries()]
    .filter(([, bucket]) => bucket.length > 1 && (
      bucket.some((draft) => draft.candidate.parallelProgrammingKey)
      || new Set(bucket.map((draft) => draft.candidate.subgroupId)).size > 1
    ))
    .map(([key]) => key))
  const logicalByParallelKey = new Map()
  const logicalDrafts = []
  const logicalByDraft = new Map()

  for (const draft of drafts) {
    const key = parallelDraftKey(draft)
    let logical = key && validParallelKeys.has(key) ? logicalByParallelKey.get(key) : null
    if (!logical) {
      logical = {
        drafts: [],
        items: [],
        remainingMinutes: draft.remainingMinutes,
      }
      logicalDrafts.push(logical)
      if (key && validParallelKeys.has(key)) logicalByParallelKey.set(key, logical)
    }
    logical.drafts.push(draft)
    logical.remainingMinutes = Math.min(logical.remainingMinutes, draft.remainingMinutes)
    logicalByDraft.set(draft, logical)
  }
  return { logicalByDraft, logicalDrafts }
}

/**
 * Resumeix el progrés real d'una aplicació sense comptar dues vegades una
 * activitat impartida en paral·lel als mitjos grups A i B.
 */
export function summarizeAssignedActivityProgress(sessionBundles = []) {
  const drafts = sessionBundles
    .filter((bundle) => bundle?.session && !['cancelled', 'notHeld'].includes(bundle.session.status))
    .map((bundle) => ({
      candidate: {
        date: String(bundle.session.startsAt).slice(0, 10),
        durationMinutes: bundle.session.durationMinutes,
        subgroupId: bundle.session.subgroupId,
      },
      existingItems: bundle.items || [],
      remainingMinutes: 0,
    }))
    .sort((left, right) => String(left.candidate.date).localeCompare(String(right.candidate.date)))
  const { logicalDrafts } = buildLogicalDrafts(drafts)
  const assignedMinutesByActivityId = {}
  const assignedSourceActivityIds = new Set()
  for (const logical of logicalDrafts) {
    for (const item of logical.drafts[0]?.existingItems || []) {
      if (!item.sourceActivityId) continue
      assignedSourceActivityIds.add(item.sourceActivityId)
      assignedMinutesByActivityId[item.sourceActivityId] =
        (assignedMinutesByActivityId[item.sourceActivityId] || 0) + (Number(item.plannedMinutes) || 0)
    }
  }
  return { assignedMinutesByActivityId, assignedSourceActivityIds }
}

/**
 * Retorna les activitats que continuen pendents a Programació però que encara
 * no tenen tota la durada assignada a sessions reals.
 */
export function summarizeUnscheduledPlanningActivities({
  activities = [],
  remainingMinutesByActivityId = {},
  unavailableSourceActivityIds = [],
} = {}) {
  const unavailableIds = new Set(unavailableSourceActivityIds)
  return activities
    .filter((activity) => !unavailableIds.has(activity.id))
    .map((activity) => ({
      ...activity,
      remainingMinutes: Object.prototype.hasOwnProperty.call(remainingMinutesByActivityId, activity.id)
        ? remainingMinutesByActivityId[activity.id]
        : (Number(activity.plannedMinutes) > 0 ? Number(activity.plannedMinutes) : null),
    }))
}

/** La cronologia d'una UT només considera calendaritzats els minuts fins al seu últim dia. */
export function summarizeUnscheduledActivitiesThroughTemporalUnit(setup) {
  const unitEnd = setup.temporalUnit?.endsOn
  if (!unitEnd) return summarizeUnscheduledPlanningActivities(setup)
  const inUnitBundles = reconcileSessionOccurrences(setup.existingSessionBundles || []).bundles
    .filter((bundle) => String(bundle.session.startsAt).slice(0, 10) <= unitEnd)
    .filter((bundle) => !isUnperformedNoClassBundle(bundle, setup.calendarEvents))
  const progress = summarizeAssignedActivityProgress(inUnitBundles)
  const completed = summarizeCompletedActivityIds(inUnitBundles)
  const manuallyCompleted = getManuallyCompletedActivityIds(setup.activityOverrides)
  const remainingMinutesByActivityId = Object.fromEntries(setup.activities.map((activity) => {
    const minutes = Number(activity.plannedMinutes)
    return [activity.id, Number.isFinite(minutes) && minutes > 0
      ? Math.max(0, minutes - (progress.assignedMinutesByActivityId[activity.id] || 0))
      : progress.assignedSourceActivityIds.has(activity.id) ? 0 : null]
  }))
  const unavailableSourceActivityIds = setup.activities
    .filter((activity) => remainingMinutesByActivityId[activity.id] === 0
      || manuallyCompleted.has(activity.id) || completed.has(activity.id))
    .map((activity) => activity.id)
  return summarizeUnscheduledPlanningActivities({
    activities: setup.activities,
    remainingMinutesByActivityId,
    unavailableSourceActivityIds,
  })
}

/**
 * Sense resultat explícit, una sessió acabada es dona per feta. Les excepcions
 * registrades prevalen sobre el rellotge. Cal acabar tots els fragments finals
 * (també els dels mitjos grups), no només la primera part d'una activitat.
 * És un càlcul: no fabrica resultats ni modifica l'historial de Mode aula.
 */
export function summarizeCompletedActivityIds(sessionBundles = [], { now = new Date().toISOString() } = {}) {
  const nowMs = new Date(now).getTime()
  const terminalItemsBySourceActivityId = new Map()
  const incompleteSourceActivityIds = new Set()
  for (const bundle of sessionBundles) {
    if (!bundle?.session || ['cancelled', 'notHeld'].includes(bundle.session.status)) continue
    const startsAtMs = bundle.session.startsAt ? new Date(bundle.session.startsAt).getTime() : NaN
    const duration = Number(bundle.session.durationMinutes)
    const elapsed = Number.isFinite(startsAtMs) && duration > 0
      && startsAtMs + duration * 60_000 <= nowMs
    const resultsByItemId = new Map((bundle.results || []).map((result) => [result.sessionItemId, result]))
    for (const item of bundle.items || []) {
      if (!item.sourceActivityId) continue
      const result = resultsByItemId.get(item.id)
      const segmentIndex = Math.max(1, Number(item.segmentIndex) || 1)
      const segmentCount = Math.max(1, Number(item.segmentCount) || 1)
      const completed = result ? result.status === 'completed' : elapsed
      // Una continuació intermèdia es resol al fragment final; una omissió
      // explícita o una part encara futura no es pot donar per impartida.
      if (!completed && !(result?.status === 'continued' && segmentIndex < segmentCount)) {
        incompleteSourceActivityIds.add(item.sourceActivityId)
      }
      if (segmentIndex < segmentCount) continue
      terminalItemsBySourceActivityId.set(item.sourceActivityId, [
        ...(terminalItemsBySourceActivityId.get(item.sourceActivityId) || []),
        completed,
      ])
    }
  }
  return new Set([...terminalItemsBySourceActivityId]
    .filter(([id, completedParts]) => !incompleteSourceActivityIds.has(id) && completedParts.every(Boolean))
    .map(([id]) => id))
}

/**
 * Converteix l'arbre de fases en una única seqüència pedagògica. Les subfases
 * apareixen just després de la fase mare i els elements orfes es conserven al
 * final, de manera que cap activitat queda fora d'una proposta per un canvi
 * incomplet de l'estructura.
 */
export function orderActivitiesForScheduling(phases, activities) {
  const orderedPhases = []
  const visited = new Set()
  const byParent = new Map()
  for (const phase of phases || []) {
    const parentId = phase.parentPhaseId || null
    byParent.set(parentId, [...(byParent.get(parentId) || []), phase])
  }
  for (const children of byParent.values()) children.sort(compareOrder)

  const visit = (phase) => {
    if (!phase || visited.has(phase.id)) return
    visited.add(phase.id)
    orderedPhases.push(phase)
    for (const child of byParent.get(phase.id) || []) visit(child)
  }
  for (const root of byParent.get(null) || []) visit(root)
  for (const phase of [...(phases || [])].sort(compareOrder)) visit(phase)

  const phaseIndex = new Map(orderedPhases.map((phase, index) => [phase.id, index]))
  return [...(activities || [])].sort((left, right) => {
    const phaseDifference = (phaseIndex.get(left.phaseId) ?? Number.MAX_SAFE_INTEGER) -
      (phaseIndex.get(right.phaseId) ?? Number.MAX_SAFE_INTEGER)
    return phaseDifference || compareOrder(left, right)
  })
}

/**
 * Genera només les sessions reals d'un grup. Per a cada data busca la versió
 * d'horari vigent i descarta festius, dies no lectius i anul·lacions que
 * afecten el grup. Les jornades especials es mostren al calendari, però no
 * s'interpreten automàticament com una anul·lació.
 */
export function buildTimetableSessionCandidates({
  calendarEvents = [],
  classId,
  from,
  occupiedCandidateKeys = [],
  subject = '',
  slotsByTimetableId = {},
  timetables = [],
  to,
}) {
  if (!classId || !from || !to || from > to) {
    return { candidates: [], skippedDates: [], blockedCandidates: [] }
  }
  const occupied = new Set(occupiedCandidateKeys)
  const candidates = []
  const skippedDates = []
  const blockedCandidates = []
  const classSubjects = getClassPlanningSubjects(Object.values(slotsByTimetableId).flat(), classId)
  const programmingLinksByTimetableId = new Map()
  for (const [timetableId, timetableSlots] of Object.entries(slotsByTimetableId)) {
    const links = new Map()
    for (const slot of timetableSlots) {
      if (!slot.sharedProgrammingSlotId) continue
      const source = timetableSlots.find((item) => item.id === slot.sharedProgrammingSlotId)
      if (!source || source.classId !== slot.classId || !planningSubjectsMatch(source.subject, slot.subject)) continue
      const key = [slot.id, source.id].sort().join(':')
      links.set(slot.id, key)
      links.set(source.id, key)
    }
    programmingLinksByTimetableId.set(timetableId, links)
  }
  let dateKey = from
  let guard = 0

  while (dateKey <= to && guard < 800) {
    guard += 1
    const timetable = selectEffectiveTimetable(timetables, dateKey)
    const weekday = weekdayFromDate(dateKey)
    const matchingSlots = timetable
      ? (slotsByTimetableId[timetable.id] || [])
          .filter((slot) => slot.classId === classId && Number(slot.weekday) === weekday
            && (!subject || planningSubjectsMatch(slot.subject, subject)))
          .sort((left, right) => String(left.startsAt).localeCompare(String(right.startsAt)))
      : []
    const blockingEvents = calendarEvents.filter((event) =>
      BLOCKING_EVENT_TYPES.has(event.type) &&
      eventCoversDate(event, dateKey) &&
      eventAppliesToClass(event, classId))

    const blockedSlots = matchingSlots.map((slot) => ({
      events: blockingEvents.filter((event) => eventBlocksTimetableSlot(event, slot)),
      slot,
    }))
    const skippedEvents = [...new Map(blockedSlots
      .flatMap((item) => item.events)
      .map((event) => [event.id, event])).values()]

    if (skippedEvents.length > 0) {
      skippedDates.push({
        date: dateKey,
        eventIds: skippedEvents.map((event) => event.id),
        titles: skippedEvents.map((event) => event.title),
      })
    }
    for (const { events, slot } of blockedSlots) {
      const candidate = {
        date: dateKey,
        durationMinutes: Number(slot.durationMinutes),
        babeliumEnabled: Boolean(slot.babeliumEnabled),
        space: slot.space || '',
        startsAt: `${dateKey}T${slot.startsAt}:00`,
        subgroupId: slot.subgroupId || null,
        parallelProgrammingKey: programmingLinksByTimetableId.get(timetable.id)?.get(slot.id) || null,
        subject: slot.subject || '',
        timetableSlotId: slot.id,
        timetableVersionId: timetable.id,
      }
      if (events.length > 0) blockedCandidates.push({ ...candidate, blockingEvent: events[0] })
      else if (!occupied.has(candidateKey(candidate))) candidates.push(candidate)
    }
    const extraordinaryEvents = calendarEvents.filter((event) =>
      event.type === 'extraordinarySession' &&
      (!subject || (event.subject ? planningSubjectsMatch(event.subject, subject)
        : classSubjects.length <= 1)) &&
      event.consumesPlannedSession &&
      event.startsAt &&
      Number(event.durationMinutes) > 0 &&
      eventCoversDate(event, dateKey) &&
      eventAppliesToClass(event, classId))
    for (const event of extraordinaryEvents) {
      const candidate = {
        calendarEventId: event.id,
        date: dateKey,
        durationMinutes: Number(event.durationMinutes),
        space: '',
        startsAt: `${dateKey}T${event.startsAt}:00`,
        subgroupId: event.subgroupId || null,
        subject: event.subject || subject,
        timetableSlotId: null,
        timetableVersionId: timetable?.id || null,
      }
      if (!occupied.has(candidateKey(candidate))) candidates.push(candidate)
    }
    dateKey = nextDate(dateKey)
  }

  return {
    blockedCandidates: blockedCandidates.sort((left, right) => left.startsAt.localeCompare(right.startsAt)),
    candidates: candidates.sort((left, right) => left.startsAt.localeCompare(right.startsAt)),
    skippedDates,
  }
}

/**
 * Aparta les últimes sessions lògiques d'una proposta. Dues franges de mig
 * grup que comparteixen programació compten com una sola sessió, igual que a
 * la resta del planificador.
 */
export function reserveLastLogicalSessionCandidates(candidates = [], requestedCount = 0) {
  const ordered = [...candidates].sort((left, right) =>
    String(left.startsAt || '').localeCompare(String(right.startsAt || '')))
  const groups = []
  const byKey = new Map()
  ordered.forEach((candidate, index) => {
    const date = candidate.date || String(candidate.startsAt || '').slice(0, 10)
    const key = candidate.parallelProgrammingKey
      ? `parallel:${date}:${candidate.parallelProgrammingKey}`
      : `single:${index}`
    let group = byKey.get(key)
    if (!group) {
      group = []
      byKey.set(key, group)
      groups.push(group)
    }
    group.push(candidate)
  })
  const reservedLogicalSessionCount = Math.min(
    groups.length,
    Math.max(0, Math.floor(Number(requestedCount) || 0)),
  )
  const availableGroupCount = groups.length - reservedLogicalSessionCount
  return {
    availableCandidates: groups.slice(0, availableGroupCount).flat(),
    availableLogicalSessionCount: availableGroupCount,
    reservedCandidates: groups.slice(availableGroupCount).flat(),
    reservedLogicalSessionCount,
    totalLogicalSessionCount: groups.length,
  }
}

/**
 * Reparteix la seqüència seleccionada sense tocar la UP. Primer construeix una
 * proposta completa en memòria. Pot afegir elements als minuts lliures d'una
 * sessió prevista, però la capa d'interfície no desa res fins que el docent ho
 * confirma.
 */
export function buildActivitySessionDistribution({
  activities = [],
  application,
  candidates = [],
  existingSessionBundles = [],
  marginMinutes = 5,
  options = {},
  scheduledSourceActivityIds = [],
  calendarEvents = options.calendarEvents || [],
}) {
  if (!application?.id || !application?.ownerUid || !application?.classId) {
    throw new Error("Cal una aplicació de grup per preparar les sessions")
  }
  const scheduled = new Set(scheduledSourceActivityIds)
  const minimumFragmentMinutes = 10
  const skippedAlreadyScheduled = []
  const pendingActivities = []
  for (const activity of activities) {
    if (scheduled.has(activity.id)) skippedAlreadyScheduled.push(activity.id)
    else pendingActivities.push(activity)
  }

  const blockedOccurrences = new Set(existingSessionBundles
    .filter(bundle => getSessionBlockingEvent(calendarEvents, bundle.session))
    .map(bundle => getSessionOccurrenceKey(bundle.session)))
  const uniqueExistingBundles = reconcileSessionOccurrences(existingSessionBundles, options.now).bundles
    .filter(bundle => !getSessionBlockingEvent(calendarEvents, bundle.session))
    .filter((bundle) => sessionMatchesPlanningSubject(bundle, application.subject))
  const occupiedOccurrences = new Set(uniqueExistingBundles.map((bundle) => getSessionOccurrenceKey(bundle.session)))
  const uniqueCandidates = candidates.filter((candidate) => {
    const key = getSessionOccurrenceKey({ ...candidate, applicationId: application.id, classId: application.classId })
    if (occupiedOccurrences.has(key) || blockedOccurrences.has(key)
      || getSessionBlockingEvent(calendarEvents, { ...candidate, classId: application.classId })) return false
    occupiedOccurrences.add(key)
    return true
  })
  const drafts = [
    ...uniqueExistingBundles
      .filter((bundle) => bundle?.session?.status === 'planned')
      .map((bundle) => ({
        candidate: {
          date: String(bundle.session.startsAt).slice(0, 10),
          calendarEventId: bundle.session.calendarEventId,
          durationMinutes: bundle.session.durationMinutes,
          babeliumEnabled: Boolean(bundle.session.babeliumEnabled),
          startsAt: bundle.session.startsAt,
          subgroupId: bundle.session.subgroupId,
          parallelProgrammingKey: bundle.session.parallelProgrammingKey,
          timetableSlotId: bundle.session.timetableSlotId,
        },
        existingItems: bundle.items || [],
        isExisting: true,
        items: [],
        remainingMinutes: Math.max(0, getProgrammableMinutes(bundle.session.durationMinutes, marginMinutes) -
          (bundle.session.babeliumEnabled && !(bundle.items || []).some(isBabeliumItem) ? BABELIUM_MINUTES : 0) -
          (bundle.items || []).reduce((total, item) => total + (Number(item.plannedMinutes) || 0), 0)),
        session: bundle.session,
      })),
    ...uniqueCandidates.map((candidate) => ({
      candidate,
      existingItems: [],
      isExisting: false,
      items: [],
      remainingMinutes: Math.max(0, getProgrammableMinutes(candidate.durationMinutes, marginMinutes) -
        (candidate.babeliumEnabled ? BABELIUM_MINUTES : 0)),
      session: null,
    })),
  ].sort((left, right) => left.candidate.startsAt.localeCompare(right.candidate.startsAt))
  const { logicalByDraft, logicalDrafts } = buildLogicalDrafts(drafts)
  const unscheduled = []
  const unfilledSessionGaps = []
  const skipSmallGap = (draft, activity, remainingMinutes) => {
    unfilledSessionGaps.push({
      sessionIds: draft.drafts.map((physical) => physical.session?.id).filter(Boolean),
      title: activity.title,
      sourceKey: activity.sourceKey,
      remainingMinutes,
      availableMinutes: draft.remainingMinutes,
      requiredMinutes: remainingMinutes < 2 * minimumFragmentMinutes ? remainingMinutes : minimumFragmentMinutes,
    })
    draft.remainingMinutes = 0
    currentDraft = null
  }
  let draftIndex = 0
  let currentDraft = null

  const takeDraft = () => {
    if (currentDraft && currentDraft.remainingMinutes > 0) return currentDraft
    while (draftIndex < logicalDrafts.length) {
      const draft = logicalDrafts[draftIndex]
      draftIndex += 1
      if (draft.remainingMinutes > 0) {
        currentDraft = draft
        return currentDraft
      }
    }
    return null
  }

  for (const activity of pendingActivities) {
    const plannedMinutes = Number(activity.plannedMinutes)
    const hasTime = Number.isFinite(plannedMinutes) && plannedMinutes > 0
    if (!hasTime) {
      const draft = currentDraft || takeDraft()
      if (!draft) {
        unscheduled.push({ activityId: activity.id, remainingMinutes: null, title: activity.title })
        continue
      }
      draft.items.push({ activity, plannedMinutes: null })
      continue
    }

    const originalMinutes = Number(activity.sourcePlannedMinutes) || plannedMinutes
    if (originalMinutes > minimumFragmentMinutes && plannedMinutes < minimumFragmentMinutes) {
      unscheduled.push({ activityId: activity.id, remainingMinutes: plannedMinutes, title: activity.title })
      continue
    }
    let remainingMinutes = plannedMinutes
    while (remainingMinutes > 0) {
      const draft = takeDraft()
      if (!draft || draft.remainingMinutes <= 0) {
        unscheduled.push({ activityId: activity.id, remainingMinutes, title: activity.title })
        break
      }
      let segmentMinutes = Math.min(remainingMinutes, draft.remainingMinutes)
      // Les activitats breus es mantenen senceres. Les llargues només es
      // divideixen si totes dues parts tenen almenys deu minuts.
      if (segmentMinutes < remainingMinutes) {
        if (plannedMinutes <= minimumFragmentMinutes) {
          skipSmallGap(draft, activity, remainingMinutes)
          continue
        }
        const tailMinutes = remainingMinutes - segmentMinutes
        if (tailMinutes < minimumFragmentMinutes) {
          segmentMinutes -= minimumFragmentMinutes - tailMinutes
        }
      }
      if (plannedMinutes > minimumFragmentMinutes && segmentMinutes < minimumFragmentMinutes
        && remainingMinutes >= minimumFragmentMinutes) {
        skipSmallGap(draft, activity, remainingMinutes)
        continue
      }
      draft.items.push({ activity, plannedMinutes: segmentMinutes })
      draft.remainingMinutes -= segmentMinutes
      remainingMinutes -= segmentMinutes
      if (draft.remainingMinutes === 0) currentDraft = null
    }
  }

  const segmentCounts = new Map()
  for (const draft of logicalDrafts) {
    for (const item of draft.items) {
      segmentCounts.set(item.activity.id, (segmentCounts.get(item.activity.id) || 0) + 1)
    }
  }
  const segmentIndexes = new Map()
  for (const draft of logicalDrafts) {
    draft.items = draft.items.map((item) => {
      const segmentIndex = (segmentIndexes.get(item.activity.id) || 0) + 1
      segmentIndexes.set(item.activity.id, segmentIndex)
      return { ...item, segmentCount: segmentCounts.get(item.activity.id), segmentIndex }
    })
  }
  const scheduledLogicalDrafts = logicalDrafts.filter((draft) => draft.items.length > 0 || draft.drafts.some((physical) => physical.existingItems.some(isFixedAgendaItem)))
  const logicalSessionIndex = new Map(scheduledLogicalDrafts.map((draft, index) => [draft, index + 1]))
  const sessions = drafts.filter((draft) => (logicalByDraft.get(draft)?.items || []).length > 0 || draft.existingItems.some(isFixedAgendaItem)).map((draft) => {
    const logical = logicalByDraft.get(draft)
    const logicalItems = logical?.items || []
    const session = draft.session || createCalendarSession(
      {
        applicationId: application.id,
        calendarEventId: draft.candidate.calendarEventId,
        classId: application.classId,
        durationMinutes: draft.candidate.durationMinutes,
        babeliumEnabled: Boolean(draft.candidate.babeliumEnabled),
        ownerUid: application.ownerUid,
        startsAt: draft.candidate.startsAt,
        subgroupId: draft.candidate.subgroupId,
        parallelProgrammingKey: draft.candidate.parallelProgrammingKey,
        timetableSlotId: draft.candidate.timetableSlotId,
      },
      options,
    )
    const fixedItems = session.babeliumEnabled && !draft.existingItems.some(isBabeliumItem)
      ? [createBabeliumItem(session, options)] : []
    const items = logicalItems.map(({ activity, plannedMinutes, segmentCount, segmentIndex }, order) => (
      createSessionItem({
        applicationId: application.id,
        order: Math.max(-1, ...draft.existingItems.map((item) => Number(item.order) || 0)) + fixedItems.length + order + 1,
        ownerUid: application.ownerUid,
        plannedMinutes,
        segmentCount,
        segmentIndex,
        sessionId: session.id,
        sourceActivityId: activity.id,
        sourcePlanningUnitId: activity.sourcePlanningUnitId || activity.planningUnitId,
        title: activity.title,
        type: activity.type || 'activity',
      }, options)
    ))
    return {
      candidate: draft.candidate,
      existingItems: draft.existingItems,
      isExisting: draft.isExisting,
      items: [...fixedItems, ...draft.existingItems.filter(isFixedAgendaItem), ...items],
      logicalSessionIndex: logicalSessionIndex.get(logical),
      parallelSubgroupCount: logical?.drafts.filter((item) => item.candidate.subgroupId).length || 0,
      programmableMinutes: getProgrammableMinutes(session.durationMinutes, marginMinutes),
      session,
    }
  })

  return {
    logicalSessionCount: scheduledLogicalDrafts.length,
    physicalSessionCount: sessions.length,
    scheduledActivityIds: [...new Set(sessions.flatMap((bundle) =>
      bundle.items.map((item) => item.sourceActivityId).filter(Boolean)))],
    sessions,
    scheduledMinutes: logicalDrafts.reduce((total, draft) => total + draft.items.reduce(
      (sum, item) => sum + (Number(item.plannedMinutes) || 0), 0), 0),
    skippedAlreadyScheduled,
    unfilledSessionGaps,
    unscheduled,
  }
}

function canReflowSession(bundle, fromDate, now = new Date().toISOString()) {
  const session = bundle?.session
  if (!session || String(session.startsAt).slice(0, 10) < fromDate) return false
  if (session.status !== 'planned' || session.applicationNotes?.length) return false
  const startsAt = new Date(session.startsAt).getTime()
  const nowTime = new Date(now).getTime()
  const isFutureSession = Number.isFinite(startsAt) && Number.isFinite(nowTime) && startsAt > nowTime
  if (!isFutureSession && (
    session.classroomOpenedAt
    || session.attendanceConfirmedAt
    || session.classroomClosedAt
    || (bundle.results || []).length > 0
  )) return false
  return true
}

/**
 * Torna a projectar tota la part futura d'una UP sobre les sessions previstes.
 * Les sessions impartides o amb dades reals queden bloquejades. La resta es
 * buida només dins la proposta i es reparteix de nou en l'ordre actual de la
 * programació, de manera que qualsevol inserció o canvi de durada produeix
 * l'efecte dominó esperat abans de desar res.
 */
export function buildActivitySessionReflow({
  activities = [],
  application,
  candidates = [],
  completedSourceActivityIds = [],
  existingSessionBundles = [],
  fromDate,
  marginMinutes = 5,
  options = {},
  reservedSessionCount = 0,
  calendarEvents = options.calendarEvents || [],
}) {
  if (!fromDate) throw new Error('Cal indicar des de quina data es reorganitzen les sessions')
  const allReflowableBundles = existingSessionBundles
    .filter((bundle) => canReflowSession(bundle, fromDate, options.now)
      && !(bundle.items || []).some(isFixedAgendaItem)
      && (sessionMatchesPlanningSubject(bundle, application.subject)
        || !(bundle.session.classroomOpenedAt || bundle.session.attendanceConfirmedAt
          || bundle.session.classroomClosedAt || (bundle.results || []).length)))
    .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt))
  const blockedBundles = existingSessionBundles.filter(bundle => getSessionBlockingEvent(calendarEvents, bundle.session))
  const blockedOccurrences = new Set(blockedBundles.map(bundle => getSessionOccurrenceKey(bundle.session)))
  const reflowableBundles = reconcileSessionOccurrences(allReflowableBundles, options.now).bundles
    .filter((bundle) => sessionMatchesPlanningSubject(bundle, application.subject)
      && !getSessionBlockingEvent(calendarEvents, bundle.session))
  const lockedBundles = existingSessionBundles.filter((bundle) => !allReflowableBundles.includes(bundle))
  const occupiedOccurrences = new Set(reflowableBundles.map((bundle) => getSessionOccurrenceKey(bundle.session)))
  const uniqueCandidates = candidates.filter((candidate) => {
    const key = getSessionOccurrenceKey({ ...candidate, applicationId: application.id, classId: application.classId })
    if (occupiedOccurrences.has(key) || blockedOccurrences.has(key)
      || getSessionBlockingEvent(calendarEvents, { ...candidate, classId: application.classId })) return false
    occupiedOccurrences.add(key)
    return true
  })
  const capacityCandidates = [
    ...reflowableBundles.map((bundle) => ({
      date: String(bundle.session.startsAt).slice(0, 10),
      existingSessionId: bundle.session.id,
      parallelProgrammingKey: bundle.session.parallelProgrammingKey,
      startsAt: bundle.session.startsAt,
    })),
    ...uniqueCandidates,
  ]
  const availability = reserveLastLogicalSessionCandidates(capacityCandidates, reservedSessionCount)
  const availableCandidateSet = new Set(availability.availableCandidates)
  const availableExistingSessionIds = new Set(availability.availableCandidates
    .map((candidate) => candidate.existingSessionId)
    .filter(Boolean))
  const availableReflowableBundles = reflowableBundles.filter((bundle) =>
    availableExistingSessionIds.has(bundle.session.id))
  const { assignedMinutesByActivityId, assignedSourceActivityIds } =
    summarizeAssignedActivityProgress(lockedBundles.filter(bundle => bundle.session.status === 'held'
      || !getSessionBlockingEvent(calendarEvents, bundle.session)))
  const completedActivityIds = new Set(completedSourceActivityIds)
  const remainingActivities = activities.flatMap((activity) => {
    if (completedActivityIds.has(activity.id)) return []
    const plannedMinutes = Number(activity.plannedMinutes)
    if (!Number.isFinite(plannedMinutes) || plannedMinutes <= 0) {
      return assignedSourceActivityIds.has(activity.id) ? [] : [activity]
    }
    const remainingMinutes = Math.max(0, plannedMinutes - (assignedMinutesByActivityId[activity.id] || 0))
    return remainingMinutes > 0 ? [{ ...activity, plannedMinutes: remainingMinutes, sourcePlannedMinutes: plannedMinutes }] : []
  })
  const segmentOffsetByActivityId = {}
  for (const bundle of lockedBundles) {
    for (const item of bundle.items || []) {
      if (!item.sourceActivityId) continue
      segmentOffsetByActivityId[item.sourceActivityId] = Math.max(
        segmentOffsetByActivityId[item.sourceActivityId] || 0,
        Number(item.segmentIndex) || 0,
      )
    }
  }
  const flexibleOwnItems = groupParallelSessionBundles(allReflowableBundles)
    .flatMap((group) => (group.bundles[0].items || []).filter((item) => item.type === 'activity' && !item.sourceActivityId && !isBabeliumItem(item)))
  const ownByKey = new Map(flexibleOwnItems.map((item) => [`own:${item.id}`, item]))
  const ownActivities = [...ownByKey].map(([id, item]) => ({ id, title: item.title, type: item.type, plannedMinutes: item.plannedMinutes }))
  const distribution = buildActivitySessionDistribution({
    activities: [...ownActivities, ...remainingActivities],
    application,
    calendarEvents,
    candidates: candidates.filter((candidate) => availableCandidateSet.has(candidate)),
    existingSessionBundles: availableReflowableBundles.map((bundle) => ({ ...bundle, items: [] })),
    marginMinutes,
    options,
  })
  if (distribution.unscheduled.some((activity) => ownByKey.has(activity.activityId))) {
    throw new Error('No hi ha prou temps per conservar totes les activitats pròpies desfixades. No s’ha desat cap canvi.')
  }
  const sessions = distribution.sessions.map((bundle) => ({
    ...bundle,
    items: bundle.items.map((item) => {
      if (ownByKey.has(item.sourceActivityId)) return createSessionItem({ ...item, sourceActivityId: null, sourcePlanningUnitId: null, fixedToSession: false }, options)

      const offset = segmentOffsetByActivityId[item.sourceActivityId] || 0
      if (!offset) return item
      return createSessionItem({
        ...item,
        segmentCount: offset + item.segmentCount,
        segmentIndex: offset + item.segmentIndex,
      }, options)
    }),
  }))
  const usedSessionIds = new Set(sessions.map((bundle) => bundle.session.id))
  const removedSessions = allReflowableBundles
    .map((bundle) => bundle.session)
    .filter((session) => !usedSessionIds.has(session.id))

  return {
    ...distribution,
    availability,
    kind: 'reflow',
    skippedCalendarDates: blockedBundles.map(bundle => {
      const event = getSessionBlockingEvent(calendarEvents, bundle.session)
      return { date: String(bundle.session.startsAt).slice(0, 10), eventIds: [event.id], titles: [event.title] }
    }),
    lockedSessionCount: lockedBundles.length,
    removedItems: allReflowableBundles.flatMap((bundle) => [...(bundle.items || []), ...(bundle.removedBabeliumItems || [])]),
    removedResults: allReflowableBundles.flatMap((bundle) => bundle.results || []),
    removedSessions,
    replacedItemCount: reflowableBundles.reduce((total, bundle) => total + (bundle.items || []).length, 0),
    reflowableSessionCount: reflowableBundles.length,
    sessions,
  }
}

/**
 * Recupera una activitat anterior dins d'una sessió futura sense modificar la
 * seqüència mestra de la UP. La recuperació s'insereix al davant i tots els
 * elements encara no impartits es tornen a repartir en cadena. Així, si la
 * sessió ja era plena, l'última activitat passa a la següent i l'efecte dominó
 * continua fins que tota la cronologia torna a encaixar.
 */
export function buildAgendaRecoveryReflow({
  application,
  candidates = [],
  existingSessionBundles = [],
  options = {},
  recoveryItem,
  recoveryMinutes,
  targetSessionId,
}) {
  if (!application?.id || !recoveryItem?.sourceActivityId || !targetSessionId) {
    throw new Error('Cal indicar la sessió i l’activitat anterior que vols recuperar.')
  }
  const minutes = Number(recoveryMinutes)
  if (!Number.isFinite(minutes) || minutes <= 0) {
    throw new Error('Cal indicar quants minuts dedicaràs a recuperar l’activitat.')
  }

  const applicationBundles = existingSessionBundles
    .filter((bundle) => bundle?.session?.applicationId === application.id)
    .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt))
  const targetBundle = applicationBundles.find((bundle) => bundle.session.id === targetSessionId)
  if (!targetBundle) throw new Error('No s’ha trobat la sessió que vols reajustar.')

  const targetStartsAt = targetBundle.session.startsAt
  const targetDate = String(targetStartsAt).slice(0, 10)
  const targetCanReflow = canReflowSession(targetBundle, targetDate)
  const targetEndsAt = new Date(targetStartsAt).getTime()
    + (Number(targetBundle.session.durationMinutes) || 0) * 60_000
  const canCorrectCurrentSession = targetBundle.session.status === 'held'
    && (options.currentDateKey === targetDate
      || new Date(options.now || new Date().toISOString()).getTime() <= targetEndsAt)
    && targetBundle.items.length === 1
    && !targetBundle.items.some(isFixedAgendaItem)
  if (!targetCanReflow && !canCorrectCurrentSession) {
    throw new Error('Aquesta sessió ja té dades de classe i es conserva com a historial.')
  }
  const correctCurrentSession = !targetCanReflow && canCorrectCurrentSession
  const reflowableBundles = applicationBundles.filter((bundle) =>
    bundle.session.startsAt >= targetStartsAt
      && canReflowSession(bundle, targetDate)
      && (!correctCurrentSession || bundle.session.id !== targetSessionId))

  // Els mitjos grups paral·lels comparteixen una única seqüència pedagògica.
  // Per això només incorporem una vegada els elements de cada parella A/B.
  const displacementBundles = correctCurrentSession
    ? [targetBundle, ...reflowableBundles]
    : reflowableBundles
  const displacedItems = groupParallelSessionBundles(displacementBundles)
    .flatMap((group) => [...(group.bundles[0]?.items || [])].sort(compareOrder))
  const activityMeta = new Map()
  const recoveryKey = `agenda-recovery:${recoveryItem.sourceActivityId}`
  activityMeta.set(recoveryKey, {
    sourceActivityId: recoveryItem.sourceActivityId,
    sourcePlanningUnitId: recoveryItem.sourcePlanningUnitId,
    title: recoveryItem.title,
    type: recoveryItem.type || 'activity',
  })
  const activities = correctCurrentSession ? [] : [{
    id: recoveryKey,
    plannedMinutes: minutes,
    title: recoveryItem.title,
    type: recoveryItem.type || 'activity',
  }]
  displacedItems.forEach((item, index) => {
    if (isBabeliumItem(item) || isFixedAgendaItem(item)) return
    const key = `agenda-displaced:${item.id || index}`
    activityMeta.set(key, {
      sourceActivityId: item.sourceActivityId || null,
      sourcePlanningUnitId: item.sourcePlanningUnitId || null,
      title: item.title,
      type: item.type || 'activity',
        fixedToSession: item.fixedToSession,
    })
    activities.push({
      id: key,
      plannedMinutes: item.plannedMinutes,
      title: item.title,
      type: item.type || 'activity',
        fixedToSession: item.fixedToSession,
    })
  })

  const distribution = buildActivitySessionDistribution({
    activities,
    application,
    candidates,
    existingSessionBundles: reflowableBundles.map((bundle) => ({ ...bundle, items: (bundle.items || []).filter(isFixedAgendaItem) })),
    options,
  })
  let provisionalSessions = distribution.sessions.map((bundle) => ({
    ...bundle,
    items: bundle.items.map((item) => {
      if (isBabeliumItem(item) || isFixedAgendaItem(item)) return item
      const meta = activityMeta.get(item.sourceActivityId)
      return createSessionItem({
        ...item,
        sourceActivityId: meta?.sourceActivityId || null,
        sourcePlanningUnitId: meta?.sourcePlanningUnitId || null,
        title: meta?.title || item.title,
        type: meta?.type || item.type,
        fixedToSession: meta?.fixedToSession,
      }, options)
    }),
  }))
  let changedTargetResults = []
  if (correctCurrentSession) {
    const originalItem = targetBundle.items[0]
    const replacementItem = createSessionItem({
      ...originalItem,
      plannedMinutes: minutes,
      sourceActivityId: recoveryItem.sourceActivityId,
      sourcePlanningUnitId: recoveryItem.sourcePlanningUnitId,
      title: recoveryItem.title,
      type: recoveryItem.type || 'activity',
    }, options)
    changedTargetResults = (targetBundle.results || []).map((result) => createActivityResult({
      ...result,
      sourceActivityId: recoveryItem.sourceActivityId,
    }, options))
    provisionalSessions = [{
      candidate: {
        date: targetDate,
        durationMinutes: targetBundle.session.durationMinutes,
        startsAt: targetStartsAt,
      },
      isExisting: true,
      items: [replacementItem],
      session: targetBundle.session,
    }, ...provisionalSessions]
  }

  const lockedBundles = applicationBundles.filter((bundle) =>
    !reflowableBundles.includes(bundle) && bundle.session.id !== targetSessionId)
  const activeLockedBundles = lockedBundles.filter((bundle) =>
    !['cancelled', 'notHeld'].includes(bundle.session.status))
  const segmentOffsetByActivityId = {}
  for (const group of groupParallelSessionBundles(activeLockedBundles)) {
    for (const item of group.bundles[0]?.items || []) {
      if (!item.sourceActivityId) continue
      segmentOffsetByActivityId[item.sourceActivityId] = Math.max(
        segmentOffsetByActivityId[item.sourceActivityId] || 0,
        Number(item.segmentIndex) || 0,
      )
    }
  }
  // L'activitat pot provenir d'una calendarització anterior del mateix grup.
  // En aquest cas no forma part dels paquets que reorganitzem, però el seu
  // últim número de fragment continua sent el punt de partida correcte.
  segmentOffsetByActivityId[recoveryItem.sourceActivityId] = Math.max(
    segmentOffsetByActivityId[recoveryItem.sourceActivityId] || 0,
    Number(recoveryItem.segmentIndex) || 0,
  )

  const logicalNewCountByActivityId = {}
  for (const group of groupParallelSessionBundles(provisionalSessions)) {
    for (const item of group.bundles[0]?.items || []) {
      if (!item.sourceActivityId || isFixedAgendaItem(item)) continue
      logicalNewCountByActivityId[item.sourceActivityId] =
        (logicalNewCountByActivityId[item.sourceActivityId] || 0) + 1
    }
  }
  const totalCountByActivityId = Object.fromEntries(Object.entries(logicalNewCountByActivityId)
    .map(([sourceActivityId, count]) => [
      sourceActivityId,
      (segmentOffsetByActivityId[sourceActivityId] || 0) + count,
    ]))
  const nextIndexByActivityId = { ...segmentOffsetByActivityId }
  const segmentByItemId = new Map()
  for (const group of groupParallelSessionBundles(provisionalSessions)) {
    const representativeItems = group.bundles[0]?.items || []
    representativeItems.forEach((item, itemIndex) => {
      if (isBabeliumItem(item) || isFixedAgendaItem(item)) return
      if (!item.sourceActivityId) return
      const segmentIndex = (nextIndexByActivityId[item.sourceActivityId] || 0) + 1
      nextIndexByActivityId[item.sourceActivityId] = segmentIndex
      for (const physicalBundle of group.bundles) {
        const physicalItem = physicalBundle.items[itemIndex]
        if (physicalItem) segmentByItemId.set(physicalItem.id, segmentIndex)
      }
    })
  }
  const sessions = provisionalSessions.map((bundle) => ({
    ...bundle,
    items: bundle.items.map((item) => !item.sourceActivityId || isFixedAgendaItem(item) ? item : createSessionItem({
      ...item,
      segmentCount: totalCountByActivityId[item.sourceActivityId],
      segmentIndex: segmentByItemId.get(item.id),
    }, options)),
  }))
  const changedLockedItems = activeLockedBundles.flatMap((bundle) => bundle.items || [])
    .filter((item) => item.sourceActivityId && totalCountByActivityId[item.sourceActivityId])
    .filter((item) => Number(item.segmentCount) !== totalCountByActivityId[item.sourceActivityId])
    .map((item) => createSessionItem({
      ...item,
      segmentCount: totalCountByActivityId[item.sourceActivityId],
    }, options))
  const usedSessionIds = new Set(sessions.map((bundle) => bundle.session.id))

  return {
    ...distribution,
    changedLockedItems,
    changedTargetResults,
    correctCurrentSession,
    kind: 'agenda-recovery',
    recoveryItem,
    recoveryMinutes: minutes,
    removedItems: reflowableBundles.flatMap((bundle) => [...(bundle.items || []).filter((item) => !isFixedAgendaItem(item)), ...(bundle.removedBabeliumItems || [])]),
    removedSessions: reflowableBundles
      .map((bundle) => bundle.session)
      .filter((session) => !usedSessionIds.has(session.id)),
    replacedItemCount: reflowableBundles.reduce(
      (total, bundle) => total + (bundle.items || []).length, correctCurrentSession ? 1 : 0),
    sessions,
    shiftedItemCount: displacedItems.length,
    targetBundle,
  }
}

export function buildAgendaItemsReflow({
  additionalActivities = [],
  activityMinutesById = {},
  application,
  candidates = [],
  changes = {},
  itemChanges = {},
  existingSessionBundles = [],
  options = {},
  startAfterTarget = false,
  cancellation = false,
  targetItemId = '',
  targetSessionId,
}) {
  const applicationBundles = existingSessionBundles
    .filter((bundle) => bundle?.session?.applicationId === application?.id)
    .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt))
  const targetBundle = applicationBundles.find((bundle) => bundle.session.id === targetSessionId)
  if (!targetBundle) throw new Error('No s’ha trobat la sessió que vols reajustar.')
  const targetDate = String(targetBundle.session.startsAt).slice(0, 10)
  if (!startAfterTarget && !canReflowSession(targetBundle, targetDate, options.now)) {
    throw new Error('Aquesta sessió ja té dades de classe i es conserva com a historial.')
  }
  const reflowableBundles = applicationBundles.filter((bundle) =>
    (startAfterTarget
      ? bundle.session.startsAt > targetBundle.session.startsAt
      : bundle.session.startsAt >= targetBundle.session.startsAt)
      && canReflowSession(bundle, targetDate, options.now)
      && (!cancellation || !(bundle.session.classroomOpenedAt
        || bundle.session.attendanceConfirmedAt || bundle.session.classroomClosedAt
        || (bundle.results || []).length)))
  const logicalGroups = groupParallelSessionBundles(reflowableBundles)
  const targetGroup = logicalGroups.find((group) =>
    group.bundles.some((bundle) => bundle.session.id === targetSessionId))
  const physicalTarget = targetGroup?.bundles.find((bundle) => bundle.session.id === targetSessionId)
  const targetItemIndex = targetItemId
    ? [...(physicalTarget?.items || [])].sort(compareOrder).findIndex((item) => item.id === targetItemId) ?? -1
    : -1
  const targetItem = targetItemIndex >= 0 ? [...physicalTarget.items].sort(compareOrder)[targetItemIndex] : null
  if (targetItemId && !targetItem?.sourceActivityId) {
    throw new Error('No s’ha trobat el fragment que vols reajustar.')
  }
  const minutes = targetItem ? Number(changes.plannedMinutes) : null
  if (targetItem && (!Number.isFinite(minutes) || minutes <= 0)) {
    throw new Error('Cal indicar una durada superior a zero minuts.')
  }

  const activityMeta = new Map()
  const activitySequence = []
  const activityBySourceKey = new Map()
  const includeActivity = ({
    plannedMinutes,
    sourceActivityId = null,
    sourcePlanningUnitId = null,
    title,
    type = 'activity',
    fixedToSession,
  }, fallbackKey) => {
    const sourceKey = sourceActivityId || fallbackKey
    let activity = activityBySourceKey.get(sourceKey)
    if (!activity) {
      const key = `agenda-reflow:${sourceKey}`
      activity = { id: key, plannedMinutes: 0, untimed: plannedMinutes == null, sourceKey, title, type }
      activityBySourceKey.set(sourceKey, activity)
      activitySequence.push(activity)
      activityMeta.set(key, { sourceActivityId, sourcePlanningUnitId, title, type, fixedToSession })
    }
    activity.plannedMinutes += Number(plannedMinutes) || 0
    return activity
  }
  additionalActivities.forEach((activity, index) => {
    includeActivity(activity, `additional:${index}`)
  })
  const editedMinutesBySourceId = new Map()
  logicalGroups.forEach((group, groupIndex) => {
    const representativeItems = [...(group.bundles[0]?.items || [])].sort(compareOrder)
    representativeItems.forEach((item, itemIndex) => {
      if (isBabeliumItem(item) || isFixedAgendaItem(item)) return
      const isTarget = group === targetGroup && itemIndex === targetItemIndex
      const physicalItem = group === targetGroup
        ? [...physicalTarget.items].sort(compareOrder)[itemIndex] : item
      const itemChange = itemChanges[physicalItem?.id] || (isTarget ? changes : null)
      const title = itemChange ? String(itemChange.title || item.title).trim() || item.title : item.title
      const newMinutes = itemChange ? Number(itemChange.plannedMinutes) : item.plannedMinutes
      if (itemChange && item.sourceActivityId) {
        const edited = editedMinutesBySourceId.get(item.sourceActivityId) || { delta: 0, minutes: 0 }
        edited.delta += newMinutes - Number(item.plannedMinutes || 0)
        edited.minutes += newMinutes
        editedMinutesBySourceId.set(item.sourceActivityId, edited)
      }
      const activity = includeActivity({
        plannedMinutes: newMinutes,
        sourceActivityId: item.sourceActivityId || null,
        sourcePlanningUnitId: item.sourcePlanningUnitId || null,
        title,
        type: item.type || 'activity',
        fixedToSession: item.fixedToSession,
      }, `unlinked:${groupIndex}:${itemIndex}:${item.id}`)
      if (itemChange) {
        activity.title = title
        activityMeta.set(activity.id, {
          ...activityMeta.get(activity.id),
          title,
        })
      }
    })
  })

  const reflowableIds = new Set(reflowableBundles.map((bundle) => bundle.session.id))
  const lockedLogicalBundles = groupParallelSessionBundles(applicationBundles)
    .filter((group) => !group.bundles.some((bundle) => reflowableIds.has(bundle.session.id)))
    .map((group) => group.bundles[0])
    .filter((bundle) => !['cancelled', 'notHeld'].includes(bundle.session.status))
  lockedLogicalBundles.push(...groupParallelSessionBundles(reflowableBundles)
    .map((group) => ({ ...group.bundles[0], items: group.bundles[0].items.filter(isFixedAgendaItem) })))
  const lockedMinutesByActivityId = summarizeAssignedActivityProgress(lockedLogicalBundles)
    .assignedMinutesByActivityId
  // Una edició explícita amplia o redueix el pressupost de l’Agenda. El límit
  // de la Programació només serveix per reparar duplicats no editats.
  const activityMinutesChanges = {}
  for (const [sourceActivityId, edited] of editedMinutesBySourceId) {
    const sourceMinutes = Number(activityMinutesById[sourceActivityId])
    if (Number.isFinite(sourceMinutes) && sourceMinutes >= 0) {
      activityMinutesChanges[sourceActivityId] = Math.max(
        sourceMinutes + edited.delta,
        (lockedMinutesByActivityId[sourceActivityId] || 0) + edited.minutes,
      )
    }
  }
  const activities = activitySequence.flatMap((activity) => {
    const meta = activityMeta.get(activity.id)
    const sourceActivityId = meta?.sourceActivityId
    const sourceMinutes = Number(activityMinutesChanges[sourceActivityId] ?? activityMinutesById[sourceActivityId])
    const remainingSourceMinutes = Number.isFinite(sourceMinutes) && sourceMinutes >= 0
      && (activityMinutesChanges[sourceActivityId] != null || activityMinutesById[sourceActivityId] != null)
      ? Math.max(0, sourceMinutes - (lockedMinutesByActivityId[sourceActivityId] || 0))
      : Number.POSITIVE_INFINITY
    const plannedMinutes = Math.min(activity.plannedMinutes, remainingSourceMinutes)
    if (plannedMinutes <= 0) return activity.untimed ? [{ ...activity, plannedMinutes: null }] : []
    return [{
      ...activity,
      plannedMinutes,
    }]
  })

  const distribution = buildActivitySessionDistribution({
    activities,
    application,
    candidates,
    existingSessionBundles: reflowableBundles.map((bundle) => ({ ...bundle, items: (bundle.items || []).filter(isFixedAgendaItem) })),
    options,
  })
  const provisionalSessions = distribution.sessions.map((bundle) => ({
    ...bundle,
    items: bundle.items.map((item) => {
      if (isBabeliumItem(item) || isFixedAgendaItem(item)) return item
      const meta = activityMeta.get(item.sourceActivityId)
      return createSessionItem({
        ...item,
        sourceActivityId: meta?.sourceActivityId || null,
        sourcePlanningUnitId: meta?.sourcePlanningUnitId || null,
        title: meta?.title || item.title,
        type: meta?.type || item.type,
        fixedToSession: meta?.fixedToSession,
      }, options)
    }),
  }))
  const lockedBundles = applicationBundles.filter((bundle) => !reflowableBundles.includes(bundle))
  lockedBundles.push(...reflowableBundles.map((bundle) => ({ ...bundle, items: bundle.items.filter(isFixedAgendaItem) })))
  const segmentOffsetByActivityId = {}
  for (const group of groupParallelSessionBundles(lockedBundles.filter((bundle) =>
    !['cancelled', 'notHeld'].includes(bundle.session.status)))) {
    for (const item of group.bundles[0]?.items || []) {
      if (!item.sourceActivityId) continue
      segmentOffsetByActivityId[item.sourceActivityId] = Math.max(
        segmentOffsetByActivityId[item.sourceActivityId] || 0,
        Number(item.segmentIndex) || 0,
      )
    }
  }
  const logicalNewCountByActivityId = {}
  for (const group of groupParallelSessionBundles(provisionalSessions)) {
    for (const item of group.bundles[0]?.items || []) {
      if (!item.sourceActivityId || isFixedAgendaItem(item)) continue
      logicalNewCountByActivityId[item.sourceActivityId] =
        (logicalNewCountByActivityId[item.sourceActivityId] || 0) + 1
    }
  }
  const totalCountByActivityId = Object.fromEntries(Object.entries(logicalNewCountByActivityId)
    .map(([sourceActivityId, count]) => [
      sourceActivityId,
      (segmentOffsetByActivityId[sourceActivityId] || 0) + count,
    ]))
  const nextIndexByActivityId = { ...segmentOffsetByActivityId }
  const segmentByItemId = new Map()
  for (const group of groupParallelSessionBundles(provisionalSessions)) {
    ;(group.bundles[0]?.items || []).forEach((item, itemIndex) => {
      if (!item.sourceActivityId || isFixedAgendaItem(item)) return
      const segmentIndex = (nextIndexByActivityId[item.sourceActivityId] || 0) + 1
      nextIndexByActivityId[item.sourceActivityId] = segmentIndex
      for (const physicalBundle of group.bundles) {
        const physicalItem = physicalBundle.items[itemIndex]
        if (physicalItem) segmentByItemId.set(physicalItem.id, segmentIndex)
      }
    })
  }
  const sessions = provisionalSessions.map((bundle) => ({
    ...bundle,
    items: bundle.items.map((item) => !item.sourceActivityId || isFixedAgendaItem(item) ? item : createSessionItem({
      ...item,
      segmentCount: totalCountByActivityId[item.sourceActivityId],
      segmentIndex: segmentByItemId.get(item.id),
    }, options)),
  }))
  const changedLockedItems = lockedBundles.flatMap((bundle) => bundle.items || [])
    .filter((item) => item.sourceActivityId && totalCountByActivityId[item.sourceActivityId])
    .filter((item) => Number(item.segmentCount) !== totalCountByActivityId[item.sourceActivityId])
    .map((item) => createSessionItem({
      ...item,
      segmentCount: totalCountByActivityId[item.sourceActivityId],
    }, options))
  if (cancellation) {
    for (const bundle of reflowableBundles) {
      if (!getSessionBlockingEvent(options.calendarEvents || [], bundle.session)) continue
      sessions.push({ isExisting: true, session: bundle.session, items: (bundle.items || []).filter(isFixedAgendaItem) })
    }
    sessions.sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt))
  }
  const usedSessionIds = new Set(sessions.map((bundle) => bundle.session.id))
  return {
    ...distribution,
    changedLockedItems,
    changedTargetResults: [],
    activityMinutesChanges,
    editedItem: targetItem,
    removedItems: reflowableBundles.flatMap((bundle) => [...(bundle.items || []).filter((item) => !isFixedAgendaItem(item)), ...(bundle.removedBabeliumItems || [])]),
    removedResults: reflowableBundles.flatMap((bundle) => bundle.results || []),
    removedSessions: reflowableBundles.map((bundle) => bundle.session)
      .filter((session) => !usedSessionIds.has(session.id)),
    replacedItemCount: reflowableBundles.reduce((total, bundle) =>
      total + (bundle.items || []).length, 0),
    sessions,
    targetBundle,
  }
}

function canMoveReplacementContent(bundle, fromDate, now) {
  return canReflowSession(bundle, fromDate, now)
    && new Date(bundle.session.startsAt).getTime() > new Date(now).getTime()
    && !bundle.session.classroomOpenedAt && !bundle.session.attendanceConfirmedAt
    && !bundle.session.classroomClosedAt && !(bundle.results || []).length
}

/** Una anul·lació sense historial no consumeix minuts ni completa activitats. */
export function isUnperformedNoClassBundle(bundle, calendarEvents = []) {
  const session = bundle.session
  if (session.status === 'held' || session.classroomOpenedAt || session.attendanceConfirmedAt
    || session.classroomClosedAt || session.applicationNotes?.length || (bundle.results || []).length) return false
  return ['cancelled', 'notHeld'].includes(session.status)
    || Boolean(getSessionBlockingEvent(calendarEvents, session))
}

/** Els codis segueixen l'ordre complet de la Programació, també amb activitats fetes. */
export function getAgendaReplacementActivityOptions({
  activities = [], application, existingSessionBundles = [], targetSessionId,
  completedSourceActivityIds = [], options = {},
}) {
  const target = existingSessionBundles.find((bundle) => bundle.session.id === targetSessionId)
  if (!target) throw new Error('No s’ha trobat la sessió que vols substituir.')
  const targetDate = String(target.session.startsAt).slice(0, 10)
  const now = options.now || new Date().toISOString()
  const completed = new Set(completedSourceActivityIds)
  const groups = groupParallelSessionBundles(existingSessionBundles
    .filter((bundle) => bundle.session.applicationId === application.id
      && !isUnperformedNoClassBundle(bundle, options.calendarEvents))
    .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt)))
  return activities.map((activity, index) => {
    const lockedMinutes = groups.reduce((sum, group) => {
      const locked = group.bundles.some((bundle) =>
        (!group.bundles.some((current) => current.session.id === targetSessionId)
          && bundle.session.startsAt < target.session.startsAt) || !canMoveReplacementContent(bundle, targetDate, now))
      return sum + (group.bundles[0].items || []).filter((item) => item.sourceActivityId === activity.id && (locked || isFixedAgendaItem(item)))
        .reduce((total, item) => total + (Number(item.plannedMinutes) || 0), 0)
    }, 0)
    const availableMinutes = completed.has(activity.id) ? 0 : Math.max(0, (Number(activity.plannedMinutes) || 0) - lockedMinutes)
    return { ...activity, code: `A${index + 1}`, availableMinutes }
  }).filter((activity) => activity.type === 'activity')
}

/** Substitueix una sessió sense alterar la programació mestra ni l'historial. */
export function buildAgendaSessionReplacement({
  application, candidates = [], existingSessionBundles = [], options = {},
  targetSessionId, title, plannedMinutes, disposition = 'postpone', replacementActivity = null, replacementActivities = null, fixedToSession = false,
}) {
  const targetBundle = existingSessionBundles.find((bundle) =>
    bundle.session.id === targetSessionId && bundle.session.applicationId === application?.id)
  if (!targetBundle) throw new Error('No s’ha trobat la sessió que vols substituir.')
  const targetDate = String(targetBundle.session.startsAt).slice(0, 10)
  const now = options.now || new Date().toISOString()
  const targets = groupParallelSessionBundles(existingSessionBundles
    .filter((bundle) => bundle.session.applicationId === application.id))
    .find((group) => group.bundles.some((bundle) => bundle.session.id === targetSessionId)).bundles
  if (targets.some((bundle) => !canReflowSession(bundle, targetDate, now)
    || new Date(bundle.session.startsAt).getTime() < new Date(now).getTime()
    || bundle.session.classroomOpenedAt || bundle.session.attendanceConfirmedAt
    || bundle.session.classroomClosedAt || (bundle.results || []).length)) {
    throw new Error('Només es poden substituir sessions futures sense dades de classe.')
  }
  if (!['postpone', 'remove'].includes(disposition)) throw new Error('Cal decidir què fer amb les activitats previstes.')
  const selections = replacementActivities || [{ activity: replacementActivity, plannedMinutes, title }]
  if (!selections.length || new Set(selections.map((selection) => selection.activity?.id)).size !== selections.length) {
    throw new Error('Tria activitats diferents per substituir la sessió.')
  }
  const minutes = selections.reduce((total, selection) => total + Number(selection.plannedMinutes), 0)
  const capacity = Math.min(...targets.map((bundle) =>
    getProgrammableMinutes(bundle.session.durationMinutes, 5)
      - (bundle.session.babeliumEnabled ? BABELIUM_MINUTES : 0)
      - (bundle.items || []).filter(isFixedAgendaItem).reduce((total, item) => total + Number(item.plannedMinutes || 0), 0)))
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > capacity) {
    throw new Error(`La durada total de les activitats ha de ser entre 1 i ${capacity} minuts.`)
  }
  for (const selection of selections) {
    const activity = selection.activity
    const duration = Number(selection.plannedMinutes)
    if (!String(activity?.title || selection.title || '').trim() || !Number.isFinite(duration) || duration <= 0) {
      throw new Error('Cal indicar un títol i una durada positiva per a cada activitat.')
    }
    if (activity && (!activity.id || activity.planningUnitId !== application.planningUnitId
      || (!selection.isRecovery && (activity.type !== 'activity'
        || !Number.isFinite(Number(activity.availableMinutes)) || duration > Number(activity.availableMinutes))))) {
      throw new Error('L’activitat seleccionada no té prou minuts disponibles per a aquesta sessió.')
    }
  }
  const targetIds = new Set(targets.map((bundle) => bundle.session.id))
  const originalItems = targets.flatMap((bundle) => bundle.items || [])
  const replacementSessions = targets.map((bundle) => ({
    isExisting: true,
    session: bundle.session,
    items: [
      ...(bundle.items || []).filter((item) => isBabeliumItem(item) || isFixedAgendaItem(item)),
      ...selections.map((selection, index) => createSessionItem({
        applicationId: application.id, ownerUid: application.ownerUid,
        sessionId: bundle.session.id, type: selection.activity?.type || 'activity',
        title: selection.activity?.title || selection.title.trim(),
        sourceActivityId: selection.activity?.id || null,
        sourcePlanningUnitId: selection.activity?.planningUnitId || null,
        fixedToSession: selection.activity ? undefined : fixedToSession,
        plannedMinutes: Number(selection.plannedMinutes),
        order: Math.max(-1, ...(bundle.items || []).filter((item) => isBabeliumItem(item) || isFixedAgendaItem(item)).map((item) => Number(item.order) || 0)) + 1 + index,
      }, options)),
    ],
  }))
  const base = {
    changedLockedItems: [], changedTargetResults: [],
    removedItems: [...originalItems.filter((item) => !isBabeliumItem(item) && !isFixedAgendaItem(item)),
      ...targets.flatMap((bundle) => bundle.removedBabeliumItems || [])],
    removedResults: [], removedSessions: [], unscheduled: [], sessions: replacementSessions,
  }
  let adjustedBundles = existingSessionBundles
  const transferredOriginalItems = []
  const changedSourceSessions = []
  for (const { activity: replacementActivity, plannedMinutes: selectedMinutes, isRecovery } of selections) {
    if (!replacementActivity || isRecovery) continue
    // Traslladem els minuts ja previstos; la resta del temps de l'activitat es conserva.
    let remaining = Number(selectedMinutes)
    const updatedById = new Map()
    // Una còpia tapada per una anul·lació no és progrés ni consumeix el trasllat.
    // La traiem sencera perquè una restauració posterior no dupliqui l'activitat.
    for (const bundle of adjustedBundles) {
      if (bundle.session.applicationId !== application.id
        || !isUnperformedNoClassBundle(bundle, options.calendarEvents)) continue
      const obsolete = (bundle.items || []).filter((item) => item.sourceActivityId === replacementActivity.id && !isFixedAgendaItem(item))
      if (!obsolete.length) continue
      transferredOriginalItems.push(...obsolete)
      const updated = { ...bundle, items: bundle.items.filter((item) => !obsolete.includes(item)) }
      updatedById.set(bundle.session.id, updated)
      changedSourceSessions.push({ ...updated, isExisting: true })
    }
    const sourceGroups = groupParallelSessionBundles(adjustedBundles
      .filter((bundle) => bundle.session.applicationId === application.id
        && !isUnperformedNoClassBundle(bundle, options.calendarEvents))
      .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt)))
    for (const group of sourceGroups) {
      if (group.bundles.some((bundle) => (!group.bundles.some((current) => targetIds.has(current.session.id))
        && bundle.session.startsAt < targetBundle.session.startsAt)
        || !canMoveReplacementContent(bundle, targetDate, now))) continue
      const representative = group.bundles[0]
      const representativeItems = (representative.items || []).filter((item) => !isBabeliumItem(item))
      const deductions = new Map()
      for (const item of [...representativeItems].sort(compareOrder)) {
        if (item.sourceActivityId !== replacementActivity.id || isFixedAgendaItem(item) || remaining <= 0) continue
        const deduction = Math.min(remaining, Number(item.plannedMinutes) || 0)
        deductions.set(item.id, deduction)
        remaining -= deduction
      }
      if (!deductions.size) continue
      for (const bundle of group.bundles) {
        const deductionByItemId = new Map((bundle.items || []).filter((item) => !isBabeliumItem(item))
          .map((item, index) => [item.id, deductions.get(representativeItems[index]?.id)]))
        const items = (bundle.items || []).flatMap((item) => {
          const deduction = deductionByItemId.get(item.id)
          if (!deduction || item.sourceActivityId !== replacementActivity.id) return [item]
          transferredOriginalItems.push(item)
          const remainingMinutes = Number(item.plannedMinutes) - deduction
          return remainingMinutes > 0 ? [createSessionItem({ ...item,
            plannedMinutes: remainingMinutes, updatedAt: now }, options)] : []
        })
        const updated = { ...bundle, items }
        updatedById.set(bundle.session.id, updated)
        if (!targetIds.has(bundle.session.id)) changedSourceSessions.push({ ...updated, isExisting: true })
      }
    }
    adjustedBundles = adjustedBundles.map((bundle) => updatedById.get(bundle.session.id) || bundle)
  }
  let reflow = base
  if (disposition === 'postpone') {
    // La pràctica ocupa aquesta classe sencera; el contingut anterior comença a la següent.
    const lastStartsAt = targets.map((bundle) => bundle.session.startsAt).sort().at(-1)
    reflow = buildAgendaItemsReflow({
      application, candidates: candidates.filter((candidate) => candidate.startsAt > lastStartsAt), options,
      existingSessionBundles: adjustedBundles.map((bundle) => targetIds.has(bundle.session.id)
        ? { ...bundle, items: [] } : bundle),
      // Les dades poden arribar en un ordre diferent del que s'ha desat a la sessió.
      additionalActivities: (adjustedBundles.find((bundle) => bundle.session.id === targetSessionId)?.items || [])
        .filter((item) => !isBabeliumItem(item) && !isFixedAgendaItem(item)).sort(compareOrder),
      startAfterTarget: true, targetSessionId: targets.find((bundle) => bundle.session.startsAt === lastStartsAt).session.id,
    })
    reflow = {
      ...reflow,
      removedItems: [...base.removedItems, ...reflow.removedItems],
      sessions: [...replacementSessions, ...reflow.sessions],
    }
  }
  for (const { activity: replacementActivity } of selections) {
    if (!replacementActivity) continue
    const rewrittenIds = new Set(reflow.sessions.map((bundle) => bundle.session.id))
    const deletedIds = new Set(reflow.removedSessions.map((session) => session.id))
    reflow.sessions.push(...[...new Map(changedSourceSessions.map((bundle) => [bundle.session.id, bundle])).values()].filter((bundle) =>
      !rewrittenIds.has(bundle.session.id) && !deletedIds.has(bundle.session.id)))
    // L'element traslladat conserva el vincle a materials i al seguiment de la UP.
    const changedBySessionId = new Map(reflow.sessions.map((bundle) => [bundle.session.id, bundle]))
    const removedSessionIds = new Set(reflow.removedSessions.map((session) => session.id))
    const combined = existingSessionBundles.filter((bundle) => !removedSessionIds.has(bundle.session.id))
      .map((bundle) => changedBySessionId.get(bundle.session.id) || bundle)
    for (const bundle of reflow.sessions) {
      if (!combined.some((current) => current.session.id === bundle.session.id)) combined.push(bundle)
    }
    const activeGroups = groupParallelSessionBundles(combined
      .filter((bundle) => !isUnperformedNoClassBundle(bundle, options.calendarEvents))
      .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt)))
    const count = activeGroups.reduce((total, group) => total + (group.bundles[0].items || [])
      .filter((item) => item.sourceActivityId === replacementActivity.id).length, 0)
    let segmentIndex = 0
    const updates = new Map()
    for (const group of activeGroups) {
      group.bundles[0].items.filter((item) => !isBabeliumItem(item)).forEach((item, index) => {
        if (item.sourceActivityId !== replacementActivity.id) return
        segmentIndex += 1
        for (const bundle of group.bundles) {
          const physical = bundle.items.filter((item) => !isBabeliumItem(item))[index]
          updates.set(physical.id, createSessionItem({ ...physical,
            segmentIndex, segmentCount: count, updatedAt: now }, options))
        }
      })
    }
    reflow.sessions = reflow.sessions.map((bundle) => ({ ...bundle,
      items: bundle.items.map((item) => updates.get(item.id) || item) }))
    reflow.changedLockedItems = reflow.changedLockedItems.filter((item) => !updates.has(item.id))
    for (const bundle of combined.filter((bundle) => !changedBySessionId.has(bundle.session.id))) {
      for (const item of bundle.items || []) {
        const updated = updates.get(item.id)
        if (updated && (updated.segmentCount !== item.segmentCount || updated.segmentIndex !== item.segmentIndex)) {
          reflow.changedLockedItems.push(updated)
        }
      }
    }
    reflow.removedItems = [...new Map([...reflow.removedItems, ...transferredOriginalItems]
      .map((item) => [item.id, item])).values()]
  }
  return { ...reflow, kind: 'agenda-replacement', disposition, targetBundle, replacementActivity, replacementActivities: selections }
}

/** Substitueix un fragment futur i compacta tota la cronologia posterior. */
export function buildAgendaItemChangeReflow(input) {
  const bundle = input.existingSessionBundles.find((candidate) => candidate.session.id === input.targetSessionId)
  const grouped = combineAgendaSessionItems([...(bundle?.items || [])].sort(compareOrder), input.application?.planningUnitId)
    .find((item) => item.id === input.targetItemId || item.combinedItems?.some((part) => part.id === input.targetItemId))
  if (!grouped?.combinedItems) return { ...buildAgendaItemsReflow(input), kind: 'agenda-item-change' }
  const totalMinutes = Number(input.changes.plannedMinutes)
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) throw new Error('Cal indicar una durada superior a zero minuts.')
  // Manté les fonts i distribueix la nova durada entre els fragments originals.
  let remaining = totalMinutes
  const itemChanges = Object.fromEntries(grouped.combinedItems.map((item, index, parts) => {
    const plannedMinutes = index === parts.length - 1 ? remaining : Math.min(Number(item.plannedMinutes), remaining)
    remaining -= plannedMinutes
    return [item.id, { ...input.changes, plannedMinutes }]
  }))
  return {
    ...buildAgendaItemsReflow({
      ...input, targetItemId: grouped.id, changes: itemChanges[grouped.id], itemChanges,
    }),
    kind: 'agenda-item-change',
  }
}

/** Omple els buits d'una sessió futura avançant el contingut posterior. */
export function buildAgendaSessionCompaction(input) {
  const preview = buildAgendaItemsReflow(input)
  const gap = preview.unfilledSessionGaps.find((entry) => entry.sessionIds.includes(input.targetSessionId))
  const futureItem = gap && groupParallelSessionBundles((input.existingSessionBundles || [])
    .filter((bundle) => bundle.session.applicationId === input.application.id
      && bundle.session.startsAt > preview.targetBundle.session.startsAt
      && canReflowSession(bundle, String(preview.targetBundle.session.startsAt).slice(0, 10), input.options?.now))
    .sort((left, right) => left.session.startsAt.localeCompare(right.session.startsAt)))
    .flatMap((group) => [...group.bundles[0].items].sort(compareOrder)
      .map((item) => ({ item, sessionId: group.bundles[0].session.id })))
    .find(({ item }) => !isFixedAgendaItem(item) && !isBabeliumItem(item)
      && (item.sourceActivityId === gap.sourceKey || gap.sourceKey?.endsWith(`:${item.id}`)))
  const gapChoice = futureItem && gap.availableMinutes >= 10 && gap.remainingMinutes > gap.availableMinutes
    && gap.remainingMinutes < 20 ? {
      itemId: futureItem.item.id, sessionId: futureItem.sessionId, title: gap.title,
      availableMinutes: gap.availableMinutes, remainingMinutes: gap.remainingMinutes,
      reduceBy: gap.remainingMinutes - gap.availableMinutes,
      extendBy: gap.availableMinutes + 10 - gap.remainingMinutes,
    } : null
  if (input.gapResolution) {
    const selection = input.gapResolution
    if (!gapChoice || selection.itemId !== gapChoice.itemId || selection.sessionId !== gapChoice.sessionId
      || selection.availableMinutes !== gapChoice.availableMinutes || selection.remainingMinutes !== gapChoice.remainingMinutes
      || !['reduce', 'extend'].includes(selection.mode)) {
      throw new Error('La cronologia ha canviat. Torna a avançar l’activitat per revisar les opcions.')
    }
    const delta = selection.mode === 'reduce' ? -gapChoice.reduceBy : gapChoice.extendBy
    const updated = buildAgendaItemsReflow({ ...input, itemChanges: {
      [futureItem.item.id]: { plannedMinutes: Number(futureItem.item.plannedMinutes) + delta },
    } })
    return { ...updated, kind: 'agenda-compaction', gapChoice: null }
  }
  const noAdvanceReason = gap
    ? `Queden ${gap.availableMinutes} minuts lliures, però «${gap.title}» necessita almenys ${gap.requiredMinutes} minuts en aquesta sessió. No es divideix perquè deixaria un fragment de menys de 10 minuts. Les activitats fixades es mantenen al seu dia i hora.`
    : 'No hi ha cap activitat posterior que es pugui avançar. Les activitats fixades es mantenen al seu dia i hora.'
  return { ...preview, kind: 'agenda-compaction', noAdvanceReason, gapChoice }
}

/**
 * Afegeix una continuació a partir de la sessió següent i refà tota la part
 * futura. Els fragments amb la mateixa activitat es fusionen i la suma mai no
 * supera els minuts definits per a l’Agenda del grup.
 */
export function buildAgendaContinuationReflow(input) {
  if (input.moveFromTarget) {
    const applicationBundles = (input.existingSessionBundles || [])
      .filter((bundle) => bundle?.session?.applicationId === input.application?.id)
    const targetBundle = applicationBundles.find((bundle) => bundle.session.id === input.targetSessionId)
    const targetGroup = groupParallelSessionBundles(applicationBundles).find((group) =>
      group.bundles.some((bundle) => bundle.session.id === input.targetSessionId))
    const physicalTarget = targetGroup?.bundles.find((bundle) => bundle.session.id === input.targetSessionId)
      || targetBundle
    const targetItemIndex = physicalTarget?.items.findIndex((item) => item.id === input.targetItemId) ?? -1
    const targetItem = targetItemIndex >= 0 ? physicalTarget.items[targetItemIndex] : null
    const movedMinutes = Number(input.continuationMinutes)
    if (targetItem && isFixedAgendaItem(targetItem)) throw new Error('Aquesta activitat està fixada a aquesta sessió i no es pot traslladar.')
    if (!targetItem || !Number.isFinite(movedMinutes) || movedMinutes <= 0) {
      throw new Error('No s’ha trobat el fragment que vols continuar.')
    }
    if (movedMinutes > Number(targetItem.plannedMinutes)) {
      throw new Error('No pots traslladar més minuts dels que té el fragment actual.')
    }
    const targetSessionIds = new Set((targetGroup?.bundles || [targetBundle]).map((bundle) => bundle.session.id))
    const changedTargetItems = []
    const removedTargetItems = []
    const removedTargetResults = []
    const adjustedBundles = (input.existingSessionBundles || []).map((bundle) => {
      if (!targetSessionIds.has(bundle.session.id)) return bundle
      const physicalItem = bundle.items?.[targetItemIndex]
      if (!physicalItem || physicalItem.sourceActivityId !== targetItem.sourceActivityId) return bundle
      const remainingMinutes = Number(physicalItem.plannedMinutes) - movedMinutes
      if (remainingMinutes > 0) {
        const adjustedItem = createSessionItem({ ...physicalItem, plannedMinutes: remainingMinutes }, input.options)
        changedTargetItems.push(adjustedItem)
        return {
          ...bundle,
          items: bundle.items.map((item) => item.id === physicalItem.id ? adjustedItem : item),
        }
      }
      removedTargetItems.push(physicalItem)
      removedTargetResults.push(...(bundle.results || []).filter((result) => result.sessionItemId === physicalItem.id))
      return {
        ...bundle,
        items: bundle.items.filter((item) => item.id !== physicalItem.id),
        results: (bundle.results || []).filter((result) => result.sessionItemId !== physicalItem.id),
      }
    })
    const result = buildAgendaItemsReflow({
      ...input,
      existingSessionBundles: adjustedBundles,
      startAfterTarget: true,
      targetItemId: '',
    })
    return {
      ...result,
      changedLockedItems: [...result.changedLockedItems, ...changedTargetItems],
      kind: 'agenda-continuation',
      movedFromTarget: true,
      removedItems: [...result.removedItems, ...removedTargetItems],
      removedResults: [...result.removedResults, ...removedTargetResults],
    }
  }
  const target = (input.existingSessionBundles || []).find((bundle) => bundle.session.id === input.targetSessionId)
  const currentItem = target?.items.find((item) => item.id === input.targetItemId)
  const budgets = { ...input.activityMinutesById }
  const activityMinutesChanges = {}
  if (input.targetItemId) {
    if (!currentItem?.sourceActivityId) throw new Error('No s’ha trobat l’activitat actual que vols continuar.')
    const sourceId = currentItem.sourceActivityId
    const extraMinutes = (input.additionalActivities || []).filter((activity) => activity.sourceActivityId === sourceId)
      .reduce((total, activity) => total + Number(activity.plannedMinutes || 0), 0)
    const assigned = summarizeAssignedActivityProgress(input.existingSessionBundles).assignedMinutesByActivityId[sourceId] || 0
    budgets[sourceId] = Math.max(Number(budgets[sourceId]) || 0, assigned) + extraMinutes
    activityMinutesChanges[sourceId] = budgets[sourceId]
  }
  const preview = buildAgendaItemsReflow({ ...input, activityMinutesById: budgets, startAfterTarget: true, targetItemId: '' })
  return {
    ...preview,
    activityMinutesChanges: { ...preview.activityMinutesChanges, ...activityMinutesChanges },
    kind: 'agenda-continuation',
  }
}

export function getSessionCandidateKey(candidate) {
  return candidateKey(candidate)
}

/** Mou només el contingut ja programat, mantenint l'ordre real de l'Agenda. */
export function buildAgendaCancellationReflow(input) {
  return { ...buildAgendaItemsReflow({ ...input, cancellation: true }), kind: 'agenda-cancellation' }
}


/** Insereix una activitat pròpia a la sessió triada i ajorna només el contingut mòbil. */
export function buildAgendaOwnActivityInsertion(input) {
  const target = input.existingSessionBundles.find((bundle) => bundle.session.id === input.targetSessionId)
  const now = input.options?.now || new Date().toISOString()
  if (!target || !canReflowSession(target, String(target.session.startsAt).slice(0, 10), now)
    || target.session.classroomOpenedAt || target.session.attendanceConfirmedAt || target.session.classroomClosedAt
    || target.results?.length || getSessionBlockingEvent(input.options?.calendarEvents || [], target.session)) {
    throw new Error('Aquesta sessió no es pot modificar perquè no es fa o ja té dades de classe.')
  }
  const title = String(input.title || '').trim()
  const minutes = Number(input.plannedMinutes)
  const fixedItems = (target.items || []).filter(isFixedAgendaItem)
  const capacity = getProgrammableMinutes(target.session.durationMinutes, 5)
    - (target.session.babeliumEnabled || target.items.some(isBabeliumItem) ? BABELIUM_MINUTES : 0)
    - fixedItems.reduce((sum, item) => sum + Number(item.plannedMinutes || 0), 0)
  if (!title || !Number.isFinite(minutes) || minutes <= 0 || minutes > capacity) {
    throw new Error(`Escriu l’activitat i indica una durada entre 1 i ${Math.max(0, capacity)} minuts. Les activitats fixades conserven el seu temps.`)
  }
  // Es reserva el dia només durant aquesta inserció, també quan el docent la deixa desfixada.
  const reserved = createSessionItem({ ownerUid: target.session.ownerUid, applicationId: input.application.id,
    sessionId: target.session.id, title, type: 'activity', plannedMinutes: minutes, fixedToSession: true,
    order: Math.max(-1, ...fixedItems.map((item) => Number(item.order) || 0)) + 1 }, input.options)
  const preview = buildAgendaItemsReflow({ ...input, existingSessionBundles: input.existingSessionBundles.map((bundle) =>
    bundle.session.id === target.session.id ? { ...bundle, items: [...bundle.items, reserved] } : bundle) })
  if (preview.unscheduled.length) throw new Error('No hi ha prou classes disponibles per desplaçar totes les activitats. No s’ha desat cap canvi.')
  return { ...preview, kind: 'agenda-own-insertion', sessions: preview.sessions.map((bundle) => ({ ...bundle,
    items: bundle.items.map((item) => item.id === reserved.id ? createSessionItem({ ...item, fixedToSession: Boolean(input.fixedToSession) }, input.options) : item),
  })) }
}
