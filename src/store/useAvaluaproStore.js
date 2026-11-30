import { getTutorialBalanceGrades, resolveBalanceGrades } from '../lib/tutorialBalanceGrades.js'
import { buildActionNoteMark } from '../lib/actionNotes'
import { assignActiveSeatingPlan, getActiveSeatingPlans } from '../features/tutoring/activeSeatingPlans'
import { buildActionGradeMark, isActionGradedMark, recalculateActionCriteria } from '../lib/actionGrades'
import { buildCopyEvaluationActionsPatch, buildEvaluationActionsPatch } from '../lib/evaluationActions'
import { buildTransversalStructure } from '../lib/transversalEvaluation'
import { editHistory, historyValuesEqual } from '../lib/editHistory'
import { createHalfGroupProposal } from '../features/tutoring/halfGroupProposalUtils.js'
import { create } from 'zustand'
import { createId } from '../lib/ids'
import {
  acknowledgeTutoringCoordinationOperation,
  acknowledgeCloudSyncQueue,
  clearCloudWorkspaceManifest,
  clearCloudSyncQueue,
  loadCloudWorkspaceManifest,
  loadCloudSyncQueue,
  loadDataset,
  loadTutoringCoordinationCache,
  loadTutoringCoordinationStateCache,
  loadTutoringCoordinationOutbox,
  queueTutoringCoordinationOperation,
  recordCloudSyncQueueFailure,
  replaceTutoringCoordinationCache,
  replaceTutoringCoordinationStateCache,
  resetDatabase,
  patchCloudWorkspaceManifestCollections,
  saveCollections,
  saveCollectionsWithCloudQueue,
  saveCloudWorkspaceManifest,
  saveDataset,
  saveReconciledDatasetWithCloudQueue,
} from '../db/indexedDb'
import { prepareSemesterReportVersion } from '../features/tutoring/semesterReports/semesterReport.js'
import { COLLECTIONS, EMPTY_DATASET, seedDataset } from '../data/seedData'
import { clearPlanningLocalData } from '../data/local/planningIndexedDb'
import { clearSharedPlanningRepository } from '../data/planningRepository'
import { applyPlanningCloudOperation } from '../data/cloud/planningFirestore'
import { flushPlanningOutbox } from '../data/sync/planningSync'
import {
  canonicalizeSubjectName,
  canonicalizeSubjectScopedKey,
  getSubjectOption,
  getSubjectStructure,
} from '../data/subjects'
import {
  buildTeacherGradePackage,
  getTutorialMarkUpdatesFromTeacherPackage,
  previewTeacherGradePackage,
} from '../lib/teacherGradePackages'
import { normalizeTutorialExemptSubjects } from '../lib/tutorialExemptions'
import { pruneExpiredPlannedAbsences } from '../lib/plannedAbsences.js'
import {
  SHARED_TUTORING_COLLECTIONS,
  acknowledgeTutoringInvitationUpdate,
  listReceivedTeacherGradePackages,
  listReceivedTutoringInvitations,
  listSentTeacherGradePackages,
  listSentTutoringInvitationUpdates,
  createSociometricSurveyDocument,
  deleteSociometricSurveyDocument,
  ensureSociometricSurveyPublicForm,
  findCloudBackupByReason,
  listCloudBackups,
  listSociometricSurveyResponses,
  listTutoringSpacesForUser,
  leaveTutoringSpace,
  loadCloudBackup,
  loadCloudWorkspace,
  loadCloudWorkspaceMeta,
  ensureCloudCollectionManifest,
  loadTutoringSpace,
  markTeacherGradePackageImported,
  observeFirebaseUser,
  removeTutoringSpaceMember,
  respondTutoringInvitation,
  updateSociometricSurveyDocumentStatus,
  updateSociometricSurveySyncMeta,
  saveCloudBackup,
  saveCloudCollections,
  saveCloudOperations,
  saveTutoringSpace,
  saveTutoringCoordinationItem,
  saveTutoringCoordinationMemberState,
  sendTutoringInvitation,
  sendTeacherGradePackage,
  signInWithGoogle,
  signOutFromGoogle,
  subscribeToTutoringCoordinationItems,
  subscribeToTutoringCoordinationMemberStates,
  syncOwnedTutorialSurveyMembers,
  syncTutoringSpaceCollection,
  tombstoneTutoringSpaceRow,
} from '../lib/firebase'
import {
  buildTutorialRecordFromCoordinationItem,
  getTutoringReminderAcknowledgementKey,
  isCoordinationItemInTutorialRecords,
  mergeTutoringCoordinationItems,
} from '../lib/tutoringCoordination'
import { mergeSharedRows } from '../lib/sharedTutoringRows'
import { findSharedTutoringClassTarget, normalizeClassName } from '../lib/sharedTutoringClasses'
import { removeExpiredSociometricSurveys } from '../lib/sociometricRetention'
import {
  areCloudDocumentsEqual,
  getCloudDocumentsFingerprint,
  isFirestoreNetworkError,
  isFirestoreQuotaError,
} from '../lib/cloudSyncDiff'
import { compareCloudConflictDatasets } from '../lib/cloudConflictComparison'
import { reconcileCloudDatasets } from '../lib/cloudReconciliation'
import { getPendingCollectionNames } from '../lib/cloudSyncQueue'
import {
  canUseCloudWorkspaceManifest,
  getCloudCollectionRevisions,
  getCloudCollectionsToLoad,
  getCloudWorkspaceRevision,
} from '../lib/cloudWorkspaceManifest'
import { getActiveTutoringListenerSpaceIds } from '../lib/firestoreReadPolicy'
import { subscribeWithSingleTabLeader } from '../lib/singleTabResource'
import {
  getCloudStartupAction,
  getCloudWorkspacePreferences,
  getLocalDateKey,
  shouldCreateDailyCloudBackup,
} from '../lib/cloudStartup'
import {
  normalizeCooperativeGenerationMeta,
  normalizeCooperativeQualitySnapshot,
} from '../features/tutoring/cooperativeGroupHistoryUtils'
import { COOPERATIVE_ROLES } from '../features/tutoring/cooperativeGroupOutputUtils'
import { findAbsenceForSession, findAbsenceInSlot, getAbsenceTimeParts } from '../lib/attendance'
import {
  clearRecoveryTaskLinks,
  completeRecoveryTaskRecords,
  linkRecoveryToTaskRecords,
  reconcileMaterialPreparationReminders,
} from '../lib/classroomRecovery'
import { buildClassroomTaskActivation } from '../lib/classroomTracking'
import {
  STUDENT_PROFILE_MOMENT_SOURCE,
  buildStudentProfileFriendshipSnapshot,
  hasMatchingStudentProfileRelations,
  reconcileStudentProfileFriendships,
} from '../features/tutoring/studentProfileSociogram'

const PREFERENCES_KEY = 'avaluapro-v2-preferences'
const BACKUP_APP_ID = 'avaluapro-v2'
const BACKUP_VERSION = 2
const CLOUD_SYNC_DELAY_MS = 2500
const CLOUD_QUOTA_RETRY_DELAY_MS = 60 * 60 * 1000
const CLOUD_NETWORK_RETRY_MIN_DELAY_MS = 5000
const CLOUD_NETWORK_RETRY_MAX_DELAY_MS = 5 * 60 * 1000
const DAILY_CLOUD_BACKUP_LEASE_MS = 15 * 60 * 1000
const DEMO_SUBJECT = 'Ciències Físiques i de la Natura'
const DEFAULT_CLASS_COLORS = ['green', 'blue', 'red', 'purple', 'yellow', 'orange']
const DEFAULT_HALF_GROUPS = ['Grup A', 'Grup B']
const SHARED_TUTORING_SYNC_COLLECTIONS = new Set([...SHARED_TUTORING_COLLECTIONS, 'classes'])
const SOCIOMETRIC_SURVEY_STATUS = {
  ACTIVE: 'active',
  CLOSED: 'closed',
}
const SOCIOMETRIC_SURVEY_DURATION_MS = 24 * 60 * 60 * 1000
const SOCIOMETRIC_DEFAULT_POSITIVE_LIMIT = 4
const SOCIOMETRIC_DEFAULT_AVOID_LIMIT = 3
const SOCIOMETRIC_PUBLIC_FORM_SOURCE = 'sociometric-public-form'
const TEACHER_OBSERVATION_RELATION_SOURCE = 'teacher-observation'

let cloudSyncTimer = null
let cloudSyncInFlight = false
let cloudSyncBlockedUntil = 0
let cloudSyncRetryDelayMs = CLOUD_NETWORK_RETRY_MIN_DELAY_MS
let cloudBackupInFlight = false
let cloudStartupPromise = null
let cloudStartupUid = ''
const queuedCloudCollections = new Set()
let tutoringCoordinationUnsubscribers = []
let tutoringCoordinationActiveSpaceId = ''
let tutoringCoordinationSubscriptionGeneration = 0
let tutoringCoordinationOnlineListenerReady = false

function getQueuedCloudCollections() {
  return Array.from(queuedCloudCollections)
}

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(PREFERENCES_KEY)) || {}
  } catch {
    return {}
  }
}

function writePreferences(preferences) {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
  } catch (error) {
    console.warn('No s’han pogut guardar les preferències locals.', error)
  }
}

function acquireDailyCloudBackupLease(uid, now = Date.now()) {
  if (!uid) return null
  const key = `avaluapro-daily-cloud-backup:${uid}:${getLocalDateKey(now)}`
  const owner = createId('backup-lease')
  try {
    const current = JSON.parse(localStorage.getItem(key) || 'null')
    if (current?.expiresAt > now) return null
    localStorage.setItem(key, JSON.stringify({ owner, expiresAt: now + DAILY_CLOUD_BACKUP_LEASE_MS }))
    const confirmed = JSON.parse(localStorage.getItem(key) || 'null')
    return confirmed?.owner === owner ? { key, owner } : null
  } catch {
    return { key: '', owner }
  }
}

function releaseDailyCloudBackupLease(lease) {
  if (!lease?.key) return
  try {
    const current = JSON.parse(localStorage.getItem(lease.key) || 'null')
    if (current?.owner === lease.owner) localStorage.removeItem(lease.key)
  } catch {
    // La còpia ja s'ha resolt; una preferència local malmesa no l'ha de fer fallar.
  }
}

function getClassTimelineSelection(dataset, classId, preferences = {}) {
  const classSemesters = dataset.semesters
    .filter((semester) => semester.classId === classId)
    .sort((a, b) => (a.order || 0) - (b.order || 0))
  const classUts = dataset.uts
    .filter((ut) => ut.classId === classId)
    .sort((a, b) => {
      const semesterA = classSemesters.find((semester) => semester.id === a.semesterId)
      const semesterB = classSemesters.find((semester) => semester.id === b.semesterId)
      return (
        (semesterA?.order || 0) - (semesterB?.order || 0) ||
        (a.order || 0) - (b.order || 0) ||
        a.name.localeCompare(b.name, 'ca')
      )
    })
  const classMemory = preferences.lastUiByClass?.[classId] || {}
  const lastPosition = preferences.lastPosition?.activeClassId === classId ? preferences.lastPosition : {}
  const requestedSemesterId =
    lastPosition.activeSemesterId || classMemory.activeSemesterId || preferences.activeSemesterId
  const activeSemester =
    classSemesters.find((semester) => semester.id === requestedSemesterId) ||
    classSemesters[0]
  const requestedUtId = lastPosition.activeUtId || classMemory.activeUtId || preferences.activeUtId
  const activeUt =
    classUts.find((ut) => ut.id === requestedUtId && (!activeSemester?.id || ut.semesterId === activeSemester.id)) ||
    classUts.find((ut) => ut.semesterId === activeSemester?.id) ||
    classUts[0]

  return {
    activeSemesterId: activeSemester?.id || '',
    activeUtId:
      activeUt?.id ||
      dataset.uts
        .filter((ut) => ut.semesterId === activeSemester?.id)
        .sort((a, b) => (a.order || 0) - (b.order || 0))[0]?.id ||
      '',
  }
}

function getInitialUi(dataset) {
  const preferences = readPreferences()
  const firstClass = dataset.classes[0]
  const preferredClass = dataset.classes.find(
    (classItem) =>
      classItem.id === preferences.lastPosition?.activeClassId || classItem.id === preferences.activeClassId,
  )
  const activeClassId = preferredClass?.id || firstClass?.id || ''
  const timelineSelection = getClassTimelineSelection(dataset, activeClassId, preferences)

  return {
    activeClassId,
    activeSemesterId: timelineSelection.activeSemesterId,
    activeUtId: timelineSelection.activeUtId,
    activeMode: preferences.activeMode || 'evaluation',
    // Les preferències antigues poden conservar l'identificador del Briefing IA,
    // retirat de l'aplicació. En aquest cas tornem directament al panell global.
    activeInsight: preferences.activeInsight === 'aiBriefing' ? 'dashboard' : preferences.activeInsight || 'dashboard',
    activeTutoringPanel: preferences.activeTutoringPanel || 'evaluation',
  }
}

function getInitialProfile() {
  const preferences = readPreferences()

  return {
    defaultSubject: preferences.defaultSubject || '',
  }
}

function buildCloudBackupLabel(state, reason = 'manual') {
  const dateLabel = new Date().toLocaleDateString('ca-ES')
  const typeLabel = reason.startsWith('pre-update-')
    ? 'Còpia de seguretat pre actualització'
    : reason === 'auto-daily'
      ? 'Còpia automàtica diària'
      : 'Còpia manual al núvol'
  return `${typeLabel} · ${dateLabel} · ${state.classes.length} classes · ${state.students.length} alumnes`
}

function getInitialOnboarding(hasStoredData) {
  const preferences = readPreferences()
  const demoMode =
    Object.prototype.hasOwnProperty.call(preferences, 'demoMode')
      ? Boolean(preferences.demoMode)
      : !hasStoredData

  return {
    demoMode,
    guideOpen:
      Object.prototype.hasOwnProperty.call(preferences, 'guideOpen')
        ? Boolean(preferences.guideOpen)
        : demoMode,
    guideMode: preferences.guideMode || (demoMode ? 'demo' : 'own'),
    tutoringGuideSeen: Boolean(preferences.tutoringGuideSeen),
  }
}

function getInitialBackupMeta() {
  const preferences = readPreferences()

  return preferences.backupMeta || null
}

function toTitleCase(value = '') {
  return String(value)
    .toLocaleLowerCase('ca')
    .replace(/(^|[\s'’.-])(\p{L})/gu, (match, prefix, letter) => `${prefix}${letter.toLocaleUpperCase('ca')}`)
}

function formatStudentNameForDisplay(rawName = '') {
  const cleanName = String(rawName).replace(/\s+/g, ' ').trim()
  if (!cleanName.includes(',')) return toTitleCase(cleanName)
  const [surnames, ...rest] = cleanName.split(',')
  return `${toTitleCase(surnames)}, ${toTitleCase(rest.join(',').trim())}`.trim()
}

function normalizeStudentOption(option = {}) {
  return {
    id: String(option.id || option.studentId || '').trim(),
    name: formatStudentNameForDisplay(option.name || option.studentName || ''),
  }
}

function normalizeSociometricSurvey(survey = {}) {
  const now = new Date().toISOString()
  const status = Object.values(SOCIOMETRIC_SURVEY_STATUS).includes(survey.status)
    ? survey.status
    : SOCIOMETRIC_SURVEY_STATUS.ACTIVE
  const studentOptions = (Array.isArray(survey.studentOptions) ? survey.studentOptions : [])
    .map(normalizeStudentOption)
    .filter((option) => option.id && option.name)

  return {
    accessTokens: (Array.isArray(survey.accessTokens) ? survey.accessTokens : [])
      .map((access) => ({
        studentId: String(access.studentId || '').trim(),
        studentName: formatStudentNameForDisplay(access.studentName || ''),
        token: String(access.token || '').trim(),
      }))
      .filter((access) => access.studentId && access.studentName && access.token),
    id: String(survey.id || createId('survey')).replaceAll('/', '_'),
    avoidLimit: Math.max(0, Number(survey.avoidLimit) || SOCIOMETRIC_DEFAULT_AVOID_LIMIT),
    classId: String(survey.classId || '').trim(),
    className: String(survey.className || '').trim(),
    createdAt: survey.createdAt || now,
    expiresAt: survey.expiresAt || '',
    expiresAtEpochMs: Number(survey.expiresAtEpochMs) || 0,
    importedRelationCount: Math.max(0, Number(survey.importedRelationCount) || 0),
    lastSyncedAt: survey.lastSyncedAt || '',
    memberUids: Array.isArray(survey.memberUids)
      ? survey.memberUids.map((uid) => String(uid || '').trim()).filter(Boolean)
      : [],
    ownerEmailLower: normalizeEmail(survey.ownerEmailLower || survey.ownerEmail || ''),
    ownerUid: String(survey.ownerUid || '').trim(),
    positiveLimit: Math.max(0, Number(survey.positiveLimit) || SOCIOMETRIC_DEFAULT_POSITIVE_LIMIT),
    responseCount: Math.max(0, Number(survey.responseCount) || 0),
    status,
    studentOptionIds: Array.isArray(survey.studentOptionIds)
      ? survey.studentOptionIds.map((studentId) => String(studentId || '').trim()).filter(Boolean)
      : studentOptions.map((option) => option.id),
    studentOptions,
    updatedAt: survey.updatedAt || survey.createdAt || now,
  }
}

function normalizeDataset(dataset) {
  let normalizedDataset = { ...dataset }
  normalizedDataset = COLLECTIONS.reduce(
    (nextDataset, collection) => ({
      ...nextDataset,
      [collection]: Array.isArray(nextDataset[collection]) ? nextDataset[collection] : [],
    }),
    normalizedDataset,
  )
  const usedUtIds = new Set([
    ...normalizedDataset.tasks.map((task) => task.utId),
    ...normalizedDataset.competencies.map((competency) => competency.utId),
  ])
  normalizedDataset = {
    ...normalizedDataset,
    classes: normalizedDataset.classes.map((classItem) => ({
      ...classItem,
      subject: canonicalizeSubjectName(classItem.subject),
      tutors: classItem.tutors || '',
      isTutoringGroup: Boolean(classItem.isTutoringGroup || classItem.subject === 'Tutoria'),
      tutorialLinkedClassId: classItem.tutorialLinkedClassId || classItem.id,
      sharedTutoringMemberEmails: Array.isArray(classItem.sharedTutoringMemberEmails)
        ? classItem.sharedTutoringMemberEmails
        : [],
      sharedTutoringMemberUids: Array.isArray(classItem.sharedTutoringMemberUids)
        ? classItem.sharedTutoringMemberUids
        : [],
      sharedTutoringAppliedChangeIds:
        classItem.sharedTutoringAppliedChangeIds && typeof classItem.sharedTutoringAppliedChangeIds === 'object'
          ? classItem.sharedTutoringAppliedChangeIds
          : {},
      sharedTutoringSpaceId: classItem.sharedTutoringSpaceId || '',
      halfGroups:
        Array.isArray(classItem.halfGroups) && classItem.halfGroups.length > 0
          ? classItem.halfGroups
          : DEFAULT_HALF_GROUPS,
    })),
    students: normalizedDataset.students.map((student) => ({
      ...student,
      name: formatStudentNameForDisplay(student.name),
      isSkiStudyStudent: Boolean(student.isSkiStudyStudent),
      tutorialExemptSubjects: normalizeTutorialExemptSubjects(student.tutorialExemptSubjects),
      tutorialModifiedCompetencies: Array.isArray(student.tutorialModifiedCompetencies)
        ? student.tutorialModifiedCompetencies.map(canonicalizeSubjectScopedKey).filter(Boolean)
        : [],
    })),
    tutorialMarks: normalizedDataset.tutorialMarks.map((mark) => ({
      ...mark,
      subject: canonicalizeSubjectName(mark.subject),
      competencyKey: mark.competencyKey ? canonicalizeSubjectScopedKey(mark.competencyKey) : mark.competencyKey,
      criterionKey: mark.criterionKey ? canonicalizeSubjectScopedKey(mark.criterionKey) : mark.criterionKey,
    })),
    sociometricSurveys: removeExpiredSociometricSurveys(
      normalizedDataset.sociometricSurveys.map(normalizeSociometricSurvey),
    ),
    uts: normalizedDataset.uts.filter((ut) => ut.name !== 'Transversals' || usedUtIds.has(ut.id)),
  }

  dataset.classes.forEach((classItem) => {
    if (classItem.utModelReady) return
    const timeline = ensureFixedCourseForClass(normalizedDataset, classItem.id)
    normalizedDataset = {
      ...normalizedDataset,
      classes: normalizedDataset.classes.map((item) =>
        item.id === classItem.id ? { ...item, utModelReady: true } : item,
      ),
      semesters: timeline.semesters,
      uts: timeline.uts,
    }
  })

  const indicatorsById = new Map(dataset.indicators.map((indicator) => [indicator.id, indicator]))
  const tasksById = new Map(normalizedDataset.tasks.map((task) => [task.id, task]))
  const seenCriterionMarks = new Set()
  const marks = []

  normalizedDataset.marks.forEach((mark) => {
    if (mark.type === 'competency-note' && mark.classId && mark.studentId && mark.competencyName && typeof mark.text === 'string') {
      marks.push({
        id: mark.id || createId('note'),
        type: 'competency-note',
        classId: mark.classId,
        studentId: mark.studentId,
        competencyName: mark.competencyName,
        competencyKind: mark.competencyKind || 'specific',
        text: mark.text,
      })
      return
    }
    if (mark.type === 'competency-modification' && mark.studentId && mark.competencyId) {
      marks.push({
        id: mark.id || createId('mod'),
        studentId: mark.studentId,
        competencyId: mark.competencyId,
        type: 'competency-modification',
        value: 'modified',
      })
      return
    }

    const criterionId = mark.criterionId || indicatorsById.get(mark.indicatorId)?.criterionId
    if (!criterionId) return
    const key = `${mark.studentId}_${criterionId}`
    if (seenCriterionMarks.has(key)) return
    seenCriterionMarks.add(key)
    marks.push({ id: mark.id, studentId: mark.studentId, criterionId, value: mark.value,
      ...(mark.actionNotes ? { actionNotes: mark.actionNotes } : {}),
      ...(mark.actionGrades != null || isActionGradedMark(mark) ? { gradingMode: mark.gradingMode || 'actions', actionGrades: mark.actionGrades || {} } : {}),
    })
  })

  const taskRecords = normalizedDataset.taskRecords.map((record) => {
    const task = tasksById.get(record.taskId)
    if (!task) return record

    return {
      ...record,
      classId: record.classId || task.classId,
      utId: record.utId || task.utId,
    }
  })

  return { ...normalizedDataset, marks: recalculateActionCriteria(marks, normalizedDataset.criteria), taskRecords }
}

function setUiWithPreferences(set, patch) {
  set((state) => {
    const nextUi = { ...state.ui, ...patch }
    const preferences = readPreferences()
    const nextPreferences = {
      ...preferences,
      ...nextUi,
      lastPosition: {
        activeClassId: nextUi.activeClassId,
        activeInsight: nextUi.activeInsight,
        activeMode: nextUi.activeMode,
        activeSemesterId: nextUi.activeSemesterId,
        activeUtId: nextUi.activeUtId,
        savedAt: new Date().toISOString(),
      },
    }
    if (nextUi.activeClassId) {
      nextPreferences.lastUiByClass = {
        ...(preferences.lastUiByClass || {}),
        [nextUi.activeClassId]: {
          activeInsight: nextUi.activeInsight,
          activeMode: nextUi.activeMode,
          activeSemesterId: nextUi.activeSemesterId,
          activeUtId: nextUi.activeUtId,
        },
      }
    }
    writePreferences(nextPreferences)
    return { ui: nextUi }
  })
}

function setProfileWithPreferences(set, patch) {
  set((state) => {
    const nextProfile = { ...state.profile, ...patch }
    const preferences = readPreferences()
    writePreferences({ ...preferences, ...nextProfile })
    return { profile: nextProfile }
  })
}

async function persistCollections(set, get, collections, { syncSharedTutoring = true, throwOnError = false } = {}) {
  const state = get()
  const dataset = collections.reduce(
    (nextDataset, collection) => ({ ...nextDataset, [collection]: state[collection] }),
    {},
  )

  try {
    if (state.cloud.user) {
      await saveCollectionsWithCloudQueue(dataset, collections, state.cloud.user.uid)
      const queuedOperations = await loadCloudSyncQueue(state.cloud.user.uid)
      const pendingCollections = getPendingCollectionNames(queuedOperations)
      if (queuedOperations.length > 0) {
        scheduleCloudSync(set, get, pendingCollections, queuedOperations.length)
      }
      if (syncSharedTutoring) await syncSharedTutoringClassesForCollections(set, get, collections)
    } else {
      await saveCollections(dataset, collections)
      set({ error: '' })
    }
  } catch (error) {
    if (state.cloud.user) {
      set((current) => ({
        error: error.message || 'No s’han pogut guardar o sincronitzar les dades.',
        cloud: {
          ...current.cloud,
          status: 'error',
          error: error.message || 'No s’han pogut sincronitzar les dades amb Firebase.',
        },
      }))
    } else {
      set({ error: error.message || 'No s’han pogut guardar les dades locals.' })
    }
    if (throwOnError) throw error
  }
}

async function syncSharedTutoringClassesForCollections(set, get, collections) {
  const shouldSyncSharedTutoring = collections.some((collection) => SHARED_TUTORING_SYNC_COLLECTIONS.has(collection))
  if (!shouldSyncSharedTutoring) return

  const state = get()
  const user = state.cloud.user
  if (!user?.uid || !user?.email) return

  const sharedClasses = state.classes.filter(
    (classItem) =>
      classItem.sharedTutoringSpaceId &&
      (classItem.isTutoringGroup || classItem.subject === 'Tutoria'),
  )
  if (sharedClasses.length === 0) return
  const changeCollections = collections.includes('classes')
    ? [...SHARED_TUTORING_COLLECTIONS]
    : collections.filter((collection) => SHARED_TUTORING_COLLECTIONS.includes(collection))

  try {
    const syncedSpaces = await Promise.all(
      sharedClasses.map((classItem) =>
        saveTutoringSpace({
          changeCollections,
          classItem,
          dataset: getSharedTutoringDatasetForClass(get(), classItem.id),
          memberEmails: classItem.sharedTutoringMemberEmails || [user.email],
          spaceId: classItem.sharedTutoringSpaceId,
          user,
        }),
      ),
    )
    const conflictCount = syncedSpaces.reduce(
      (total, space) => total + (space.sharedConflictSummary?.count || 0),
      0,
    )
    const sharedTutoringSpaces = await listTutoringSpacesForUser(user.email, 20)
    set((current) => ({
      cloud: {
        ...current.cloud,
        sharedTutoringError:
          conflictCount > 0
            ? `S’han conservat ${conflictCount} canvis remots recents. Sincronitza la tutoria abans de continuar editant.`
            : '',
        sharedTutoringSpaces,
        sharedTutoringStatus: conflictCount > 0 ? 'conflict' : 'synced',
      },
    }))
  } catch (error) {
    set((current) => ({
      cloud: {
        ...current.cloud,
        sharedTutoringError: error.message || 'No s’ha pogut sincronitzar la tutoria compartida.',
        sharedTutoringStatus: 'error',
      },
    }))
  }
}

function scheduleCloudSync(set, get, collections, pendingOperationCount = 0) {
  collections.forEach((collection) => queuedCloudCollections.add(collection))
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer)

  const quotaBlocked = Date.now() < cloudSyncBlockedUntil

  set((current) => ({
    error: '',
    cloud: {
      ...current.cloud,
      status: quotaBlocked ? 'error' : cloudSyncInFlight ? 'syncing' : 'pending',
      error: quotaBlocked
        ? 'Les dades són desades al dispositiu, però la quota de Firebase continua temporalment esgotada. AvaluaPro tornarà a provar-ho automàticament quan acabi l’espera.'
        : '',
      errorKind: quotaBlocked ? 'quota' : '',
      pendingCollections: getQueuedCloudCollections(),
      pendingOperationCount,
      retryAvailableAt: quotaBlocked ? new Date(cloudSyncBlockedUntil).toISOString() : '',
    },
  }))

  if (quotaBlocked) {
    cloudSyncTimer = setTimeout(() => {
      cloudSyncTimer = null
      flushQueuedCloudSync(set, get)
    }, Math.max(1000, cloudSyncBlockedUntil - Date.now()))
    return
  }

  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null
    flushQueuedCloudSync(set, get)
  }, CLOUD_SYNC_DELAY_MS)
}

function stopTutoringCoordinationSubscriptions(expectedSpaceId = '') {
  if (expectedSpaceId && tutoringCoordinationActiveSpaceId !== expectedSpaceId) return false
  tutoringCoordinationSubscriptionGeneration += 1
  tutoringCoordinationUnsubscribers.forEach((unsubscribe) => unsubscribe())
  tutoringCoordinationUnsubscribers = []
  tutoringCoordinationActiveSpaceId = ''
  return true
}

async function loadCachedTutoringCoordination(
  set,
  get,
  status = 'cached',
  expectedGeneration = tutoringCoordinationSubscriptionGeneration,
) {
  const state = get()
  const user = state.cloud.user
  if (!user?.uid) return

  const allowedSpaceIds = new Set((state.cloud.sharedTutoringSpaces || []).map((space) => space.id))
  const [cachedItemsRaw, cachedMemberStatesRaw, pendingOperations] = await Promise.all([
    loadTutoringCoordinationCache(user.uid),
    loadTutoringCoordinationStateCache(user.uid),
    loadTutoringCoordinationOutbox(user.uid),
  ])
  const cachedItems = cachedItemsRaw.filter((item) => allowedSpaceIds.has(item.spaceId))
  const cachedMemberStates = cachedMemberStatesRaw.filter((item) => allowedSpaceIds.has(item.spaceId))
  const pendingMemberStates = pendingOperations
    .filter((operation) => operation.type === 'memberState' && allowedSpaceIds.has(operation.spaceId))
    .map((operation) => operation.state)
  if (expectedGeneration !== tutoringCoordinationSubscriptionGeneration) return

  set((current) => ({
    cloud: (() => {
      const memberStateByKey = new Map(
        [
          ...cachedMemberStates,
          ...current.cloud.tutoringCoordinationMemberStates.filter((item) => allowedSpaceIds.has(item.spaceId)),
        ]
          .map((item) => [`${item.spaceId}:${item.uid}`, item]),
      )
      pendingMemberStates.forEach((item) => memberStateByKey.set(`${item.spaceId}:${item.uid}`, item))
      return {
        ...current.cloud,
        tutoringCoordinationItems: cachedItems,
        tutoringCoordinationMemberStates: Array.from(memberStateByKey.values()),
        tutoringCoordinationPendingCount: pendingOperations.length,
        tutoringCoordinationStatus: pendingOperations.length > 0 ? 'pending' : status,
      }
    })(),
  }))
}

function ensureTutoringCoordinationOnlineListener(set, get) {
  if (tutoringCoordinationOnlineListenerReady) return
  window.addEventListener('online', () => flushTutoringCoordinationOutbox(set, get))
  tutoringCoordinationOnlineListenerReady = true
}

async function flushTutoringCoordinationOutbox(set, get) {
  const user = get().cloud.user
  if (!user?.uid) return
  const operations = (await loadTutoringCoordinationOutbox(user.uid)).sort((a, b) =>
    String(a.createdAt || '').localeCompare(String(b.createdAt || '')),
  )

  for (const operation of operations) {
    try {
      if (operation.type === 'memberState') {
        await saveTutoringCoordinationMemberState({ spaceId: operation.spaceId, state: operation.state })
      } else {
        await saveTutoringCoordinationItem({ item: operation.item, spaceId: operation.spaceId })
        set((current) => ({
          cloud: {
            ...current.cloud,
            tutoringCoordinationItems: current.cloud.tutoringCoordinationItems.map((item) =>
              item.id === operation.item.id && item.spaceId === operation.spaceId
                ? { ...item, syncError: '', syncStatus: 'synced' }
                : item,
            ),
          },
        }))
      }
      await acknowledgeTutoringCoordinationOperation(operation.id, operation.revision)
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          tutoringCoordinationError:
            error.message || 'No s’ha pogut sincronitzar la coordinació de cotutoria.',
          tutoringCoordinationStatus: 'pending',
        },
      }))
      break
    }
  }

  const pending = await loadTutoringCoordinationOutbox(user.uid)
  set((current) => ({
    cloud: {
      ...current.cloud,
      tutoringCoordinationPendingCount: pending.length,
      tutoringCoordinationStatus: pending.length > 0
        ? 'pending'
        : tutoringCoordinationActiveSpaceId
          ? 'live'
          : 'cached',
      ...(pending.length === 0 ? { tutoringCoordinationError: '' } : {}),
    },
  }))
}

async function startTutoringCoordinationSubscriptions(set, get, activeSpaceId = '') {
  const state = get()
  const user = state.cloud.user
  if (!user?.uid) {
    stopTutoringCoordinationSubscriptions()
    return
  }

  const allowedSpaceIds = (state.cloud.sharedTutoringSpaces || []).map((space) => space.id)
  const spaceIds = getActiveTutoringListenerSpaceIds(allowedSpaceIds, activeSpaceId)
  if (spaceIds.length === 0) {
    stopTutoringCoordinationSubscriptions()
    const generation = tutoringCoordinationSubscriptionGeneration
    await loadCachedTutoringCoordination(set, get, 'cached', generation)
    return
  }
  if (tutoringCoordinationActiveSpaceId === spaceIds[0] && tutoringCoordinationUnsubscribers.length > 0) return

  stopTutoringCoordinationSubscriptions()
  tutoringCoordinationActiveSpaceId = spaceIds[0]
  const subscriptionGeneration = tutoringCoordinationSubscriptionGeneration
  await loadCachedTutoringCoordination(set, get, 'loading', subscriptionGeneration)
  if (
    subscriptionGeneration !== tutoringCoordinationSubscriptionGeneration
    || tutoringCoordinationActiveSpaceId !== spaceIds[0]
  ) return

  const spaceId = spaceIds[0]
  const applyItems = async (remoteItems) => {
    const pendingOperations = await loadTutoringCoordinationOutbox(user.uid)
    if (subscriptionGeneration !== tutoringCoordinationSubscriptionGeneration) return
    const pendingItems = pendingOperations
      .filter((operation) => operation.type === 'item' && operation.spaceId === spaceId)
      .map((operation) => operation.item)
    const mergedItems = mergeTutoringCoordinationItems(remoteItems, pendingItems)
    await replaceTutoringCoordinationCache(user.uid, spaceId, mergedItems)
    if (subscriptionGeneration !== tutoringCoordinationSubscriptionGeneration) return
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationError: '',
        tutoringCoordinationItems: [
          ...current.cloud.tutoringCoordinationItems.filter((item) => item.spaceId !== spaceId),
          ...mergedItems,
        ],
        tutoringCoordinationStatus: pendingItems.length > 0 ? 'pending' : 'live',
      },
    }))
  }
  const applyMemberStates = async (memberStates) => {
    const pendingOperations = await loadTutoringCoordinationOutbox(user.uid)
    if (subscriptionGeneration !== tutoringCoordinationSubscriptionGeneration) return
    const pendingStates = pendingOperations
      .filter((operation) => operation.type === 'memberState' && operation.spaceId === spaceId)
      .map((operation) => operation.state)
    const memberStateByUid = new Map(memberStates.map((item) => [item.uid, item]))
    pendingStates.forEach((item) => memberStateByUid.set(item.uid, item))
    await replaceTutoringCoordinationStateCache(user.uid, spaceId, Array.from(memberStateByUid.values()))
    if (subscriptionGeneration !== tutoringCoordinationSubscriptionGeneration) return
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationMemberStates: [
          ...current.cloud.tutoringCoordinationMemberStates.filter((item) => item.spaceId !== spaceId),
          ...memberStateByUid.values(),
        ],
      },
    }))
  }
  const handleSubscriptionError = (error) => {
    if (subscriptionGeneration !== tutoringCoordinationSubscriptionGeneration) return
    const accessRevoked = String(error?.code || '').includes('permission-denied')
    if (accessRevoked) replaceTutoringCoordinationCache(user.uid, spaceId, []).catch(() => {})
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationError: error.message || 'No s’han pogut rebre les novetats de cotutoria.',
        tutoringCoordinationItems: accessRevoked
          ? current.cloud.tutoringCoordinationItems.filter((item) => item.spaceId !== spaceId)
          : current.cloud.tutoringCoordinationItems,
        tutoringCoordinationStatus: 'error',
      },
    }))
  }

  const stopSharedSubscription = subscribeWithSingleTabLeader({
    getPayloadKey: (payload) => payload?.kind || 'unknown',
    onError: handleSubscriptionError,
    onPayload: (payload) => {
      if (payload?.kind === 'items') applyItems(payload.value || []).catch(handleSubscriptionError)
      if (payload?.kind === 'memberStates') applyMemberStates(payload.value || []).catch(handleSubscriptionError)
    },
    scope: `tutoring-coordination:${user.uid}:${spaceId}`,
    start: ({ emit, fail }) => {
      const unsubscribeItems = subscribeToTutoringCoordinationItems(
        spaceId,
        (remoteItems) => emit({ kind: 'items', value: remoteItems }),
        fail,
      )
      const unsubscribeMemberStates = subscribeToTutoringCoordinationMemberStates(
        spaceId,
        (memberStates) => emit({ kind: 'memberStates', value: memberStates }),
        fail,
      )
      return () => {
        unsubscribeItems()
        unsubscribeMemberStates()
      }
    },
  })
  tutoringCoordinationUnsubscribers.push(stopSharedSubscription)

  ensureTutoringCoordinationOnlineListener(set, get)
  await flushTutoringCoordinationOutbox(set, get)
}

async function flushQueuedCloudSync(set, get) {
  if (cloudSyncInFlight) return

  const state = get()
  if (!state.cloud.user) return
  const userUid = state.cloud.user.uid
  let queuedOperations
  try {
    queuedOperations = await loadCloudSyncQueue(userUid)
  } catch (error) {
    set((current) => ({
      cloud: {
        ...current.cloud,
        status: 'error',
        error: error.message || 'No s’ha pogut llegir la cua local de sincronització.',
      },
    }))
    return
  }
  if (queuedOperations.length === 0) {
    queuedCloudCollections.clear()
    set((current) => ({
      cloud: {
        ...current.cloud,
        status: current.cloud.user ? 'synced' : 'signed-out',
        error: '',
        errorKind: '',
        pendingCollections: [],
        pendingOperationCount: 0,
        retryAvailableAt: '',
      },
    }))
    return
  }

  const collectionsToSync = getPendingCollectionNames(queuedOperations)
  queuedCloudCollections.clear()
  collectionsToSync.forEach((collection) => queuedCloudCollections.add(collection))
  cloudSyncInFlight = true

  set((current) => ({
    cloud: {
      ...current.cloud,
      status: 'syncing',
      error: '',
      errorKind: '',
      pendingCollections: collectionsToSync,
      pendingOperationCount: queuedOperations.length,
    },
  }))

  try {
    const syncStats = await saveCloudOperations(userUid, queuedOperations, {
      profile: get().profile,
      preferences: readPreferences(),
      user: state.cloud.user,
    })
    await acknowledgeCloudSyncQueue(queuedOperations)
    const syncedCollectionNames = Object.keys(syncStats.collectionRevisions || {})
    if (syncedCollectionNames.length > 0) {
      await patchCloudWorkspaceManifestCollections(userUid, {
        collectionRevisions: syncStats.collectionRevisions,
        collectionFingerprints: await getCloudCollectionFingerprints(
          getDatasetFromState(get()),
          syncedCollectionNames,
        ),
      })
    }
    const remainingOperations = await loadCloudSyncQueue(userUid)
    cloudSyncInFlight = false
    cloudSyncRetryDelayMs = CLOUD_NETWORK_RETRY_MIN_DELAY_MS
    if (get().cloud.user?.uid !== userUid) return
    queuedCloudCollections.clear()
    getPendingCollectionNames(remainingOperations).forEach((collection) => queuedCloudCollections.add(collection))

    if (remainingOperations.length > 0) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          status: 'pending',
          error: '',
          errorKind: '',
          pendingCollections: getQueuedCloudCollections(),
          pendingOperationCount: remainingOperations.length,
        },
      }))
      cloudSyncTimer = setTimeout(() => {
        flushQueuedCloudSync(set, get)
      }, CLOUD_SYNC_DELAY_MS)
      return
    }

    set((current) => ({
      error: '',
      cloud: {
        ...current.cloud,
        status: 'synced',
        error: '',
        errorKind: '',
        lastSyncedAt: new Date().toISOString(),
        lastSyncStats: syncStats,
        pendingCollections: [],
        pendingOperationCount: 0,
        retryAvailableAt: '',
      },
    }))
    await get().maybeCreateDailyCloudBackup({ triggeredByConfirmedChange: true })
  } catch (error) {
    const successfulIds = new Set(error.successfulOperationIds || [])
    const failedIds = new Set(error.failedOperationIds || [])
    const successfulEntries = queuedOperations.filter((entry) => successfulIds.has(entry.id))
    const failedEntries = failedIds.size > 0
      ? queuedOperations.filter((entry) => failedIds.has(entry.id))
      : queuedOperations.filter((entry) => !successfulIds.has(entry.id))
    await acknowledgeCloudSyncQueue(successfulEntries).catch(() => {})
    await recordCloudSyncQueueFailure(failedEntries, error).catch(() => {})
    const remainingOperations = await loadCloudSyncQueue(userUid).catch(() => failedEntries)
    cloudSyncInFlight = false
    if (get().cloud.user?.uid !== userUid) return
    const quotaExceeded = isFirestoreQuotaError(error)
    const networkUnavailable = isFirestoreNetworkError(error)
    if (quotaExceeded) cloudSyncBlockedUntil = Date.now() + CLOUD_QUOTA_RETRY_DELAY_MS
    const message = quotaExceeded
      ? 'Les dades s’han desat al dispositiu, però no al núvol perquè s’ha esgotat temporalment la quota de Firebase. AvaluaPro tornarà a provar-ho automàticament d’aquí a una hora.'
      : networkUnavailable
        ? 'Les dades s’han desat al dispositiu. Es tornaran a sincronitzar automàticament quan es recuperi la connexió.'
        : error.message || 'No s’han pogut sincronitzar les dades amb Firebase.'
    set((current) => ({
      error: '',
      cloud: {
        ...current.cloud,
        status: 'error',
        error: message,
        errorKind: quotaExceeded ? 'quota' : networkUnavailable ? 'network' : 'sync',
        pendingCollections: getPendingCollectionNames(remainingOperations),
        pendingOperationCount: remainingOperations.length,
        retryAvailableAt: quotaExceeded ? new Date(cloudSyncBlockedUntil).toISOString() : '',
      },
    }))
    if (quotaExceeded && get().cloud.user?.uid === userUid) {
      cloudSyncTimer = setTimeout(() => {
        cloudSyncTimer = null
        flushQueuedCloudSync(set, get)
      }, CLOUD_QUOTA_RETRY_DELAY_MS)
    } else if (get().cloud.user?.uid === userUid) {
      const retryDelay = cloudSyncRetryDelayMs
      cloudSyncRetryDelayMs = Math.min(cloudSyncRetryDelayMs * 2, CLOUD_NETWORK_RETRY_MAX_DELAY_MS)
      cloudSyncTimer = setTimeout(() => {
        flushQueuedCloudSync(set, get)
      }, retryDelay)
    }
  }
}

async function resumePersistentCloudSync(set, get, uid) {
  if (!uid || get().cloud.user?.uid !== uid) return
  try {
    const entries = await loadCloudSyncQueue(uid)
    if (get().cloud.user?.uid !== uid || entries.length === 0) return
    queuedCloudCollections.clear()
    getPendingCollectionNames(entries).forEach((collection) => queuedCloudCollections.add(collection))
    scheduleCloudSync(set, get, getPendingCollectionNames(entries), entries.length)
  } catch (error) {
    set((current) => ({
      cloud: {
        ...current.cloud,
        status: 'error',
        error: error.message || 'No s’ha pogut recuperar la cua local de sincronització.',
      },
    }))
  }
}

async function applyCloudWorkspace(set, get, uid, workspace) {
  if (!workspace?.exists || get().cloud.user?.uid !== uid) return false

  const pendingOperations = await loadCloudSyncQueue(uid)
  if (pendingOperations.length > 0 || get().cloud.user?.uid !== uid) return false

  const dataset = normalizeDataset(workspace.dataset)
  const preferences = getCloudWorkspacePreferences(
    readPreferences(),
    workspace.meta?.preferences || {},
  )
  const profile = {
    ...getInitialProfile(),
    ...(workspace.meta?.profile || {}),
  }

  await resetDatabase()
  await saveDataset(dataset)
  writePreferences({ ...preferences, ...profile })
  const ui = getInitialUi(dataset)

  set((current) => ({
    ...dataset,
    ui,
    profile,
    onboarding: getInitialOnboarding(dataset.classes.length > 0),
    status: 'ready',
    error: '',
    cloud: {
      ...current.cloud,
      status: 'synced',
      error: '',
      errorKind: '',
      lastSyncedAt: new Date().toISOString(),
      pendingCollections: [],
      pendingOperationCount: 0,
      retryAvailableAt: '',
    },
  }))
  await cacheVerifiedCloudWorkspace(uid, dataset, workspace.meta)
  return true
}

async function applyReconciledCloudWorkspace(set, get, uid, workspace) {
  if (!workspace?.exists || get().cloud.user?.uid !== uid) return false

  const pendingOperations = await loadCloudSyncQueue(uid)
  if (pendingOperations.length > 0 || get().cloud.user?.uid !== uid) return false

  const localDataset = normalizeDataset(getDatasetFromState(get()))
  const cloudDataset = normalizeDataset(workspace.dataset)
  const reconciliation = reconcileCloudDatasets(localDataset, cloudDataset, COLLECTIONS)
  if (!reconciliation.canReconcile) return false

  // La dada local i la cua de pujada es desen en una sola transacció. Si el
  // navegador es tanca a mig procés, no queda una fusió sense sincronitzar.
  await saveReconciledDatasetWithCloudQueue(reconciliation.dataset, cloudDataset, uid)
  const queuedOperations = await loadCloudSyncQueue(uid)
  const preferences = getCloudWorkspacePreferences(
    readPreferences(),
    workspace.meta?.preferences || {},
  )
  const profile = {
    ...getInitialProfile(),
    ...(workspace.meta?.profile || {}),
  }
  writePreferences({ ...preferences, ...profile })
  const ui = getInitialUi(reconciliation.dataset)

  set((current) => ({
    ...reconciliation.dataset,
    ui,
    profile,
    onboarding: getInitialOnboarding(reconciliation.dataset.classes.length > 0),
    status: 'ready',
    error: '',
    cloud: {
      ...current.cloud,
      status: queuedOperations.length > 0 ? 'pending' : 'synced',
      error: '',
      errorKind: '',
      lastSyncedAt: queuedOperations.length > 0 ? current.cloud.lastSyncedAt : new Date().toISOString(),
      lastSyncStats: { reconciliation: reconciliation.stats },
      pendingCollections: getPendingCollectionNames(queuedOperations),
      pendingOperationCount: queuedOperations.length,
      retryAvailableAt: '',
    },
  }))

  await flushQueuedCloudSync(set, get)
  return true
}

function getComparableCloudWorkspace(dataset) {
  return COLLECTIONS.reduce((result, collectionName) => ({
    ...result,
    [collectionName]: [...(dataset[collectionName] || [])]
      .sort((first, second) => String(first.id || '').localeCompare(String(second.id || ''))),
  }), {})
}

function cloudWorkspacesMatch(localDataset, remoteDataset) {
  // Tant l'estat local com el remot poden provenir de versions antigues que
  // encara no desaven els camps opcionals. Normalitzar els dos costats evita
  // presentar com a conflicte un valor absent i el seu valor predeterminat.
  const normalizedLocalDataset = normalizeDataset(localDataset)
  const normalizedRemoteDataset = normalizeDataset(remoteDataset)
  return areCloudDocumentsEqual(
    getComparableCloudWorkspace(normalizedLocalDataset),
    getComparableCloudWorkspace(normalizedRemoteDataset),
  )
}

async function getCloudWorkspaceFingerprint(dataset) {
  return getCloudDocumentsFingerprint(getComparableCloudWorkspace(normalizeDataset(dataset)))
}

async function getCloudCollectionFingerprints(dataset, collectionNames = COLLECTIONS) {
  const normalizedDataset = normalizeDataset(dataset)
  const entries = await Promise.all(collectionNames.map(async (collectionName) => [
    collectionName,
    await getCloudDocumentsFingerprint(
      [...(normalizedDataset[collectionName] || [])]
        .sort((first, second) => String(first.id || '').localeCompare(String(second.id || ''))),
    ),
  ]))
  return Object.fromEntries(entries)
}

async function cacheVerifiedCloudWorkspace(uid, dataset, remoteMeta) {
  const workspaceRevision = getCloudWorkspaceRevision(remoteMeta)
  const collectionRevisions = getCloudCollectionRevisions(remoteMeta)
  if (!workspaceRevision || !collectionRevisions) {
    await clearCloudWorkspaceManifest(uid)
    return false
  }

  await saveCloudWorkspaceManifest(uid, {
    workspaceRevision,
    datasetFingerprint: await getCloudWorkspaceFingerprint(dataset),
    collectionRevisions,
    collectionFingerprints: await getCloudCollectionFingerprints(dataset),
  })
  return true
}

async function synchronizeAfterSignIn(set, get, uid) {
  if (!uid || get().cloud.user?.uid !== uid) return
  if (cloudStartupPromise && cloudStartupUid === uid) return cloudStartupPromise

  cloudStartupUid = uid
  cloudStartupPromise = (async () => {
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        let pendingOperations = await loadCloudSyncQueue(uid)
        if (getCloudStartupAction({ pendingOperationCount: pendingOperations.length }) === 'flush-local') {
          await flushQueuedCloudSync(set, get)
          pendingOperations = await loadCloudSyncQueue(uid)
          if (pendingOperations.length > 0 || get().cloud.user?.uid !== uid) return
        }

        set((current) => ({
          cloud: { ...current.cloud, status: 'syncing', error: '', errorKind: '' },
        }))
        const knownMeta = await loadCloudWorkspaceMeta(uid)
        if (get().cloud.user?.uid !== uid) return

        const localDataset = getDatasetFromState(get())
        const localManifest = await loadCloudWorkspaceManifest(uid)
        const remoteRevision = getCloudWorkspaceRevision(knownMeta.meta)
        const remoteCollectionRevisions = getCloudCollectionRevisions(knownMeta.meta)
        const localFingerprint = localManifest && remoteRevision
          ? await getCloudWorkspaceFingerprint(localDataset)
          : ''
        const localCollectionFingerprints = localManifest && remoteCollectionRevisions
          ? await getCloudCollectionFingerprints(localDataset)
          : {}
        if (canUseCloudWorkspaceManifest({
          uid,
          remoteMeta: knownMeta.meta,
          localManifest,
          localFingerprint,
          localWorkspaceExists: localDataset.classes.length > 0,
          localWorkspaceIsDemo: get().onboarding.demoMode,
          pendingOperationCount: (await loadCloudSyncQueue(uid)).length,
        })) {
          set((current) => ({
            cloud: {
              ...current.cloud,
              status: 'synced',
              error: '',
              errorKind: '',
              lastSyncedAt: new Date().toISOString(),
              lastSyncStats: { startup: 'manifest' },
              pendingCollections: [],
              pendingOperationCount: 0,
            },
          }))
          return
        }

        const collectionsToLoad = localDataset.classes.length > 0 && !get().onboarding.demoMode
          ? getCloudCollectionsToLoad({
              uid,
              remoteMeta: knownMeta.meta,
              localManifest,
              localFingerprints: localCollectionFingerprints,
            })
          : null
        if (Array.isArray(collectionsToLoad)) {
          if (collectionsToLoad.length === 0) {
            await cacheVerifiedCloudWorkspace(uid, localDataset, knownMeta.meta)
            set((current) => ({
              cloud: {
                ...current.cloud,
                status: 'synced',
                error: '',
                errorKind: '',
                lastSyncedAt: new Date().toISOString(),
                lastSyncStats: { startup: 'collection-manifest', loadedCollections: 0 },
                pendingCollections: [],
                pendingOperationCount: 0,
              },
            }))
            return
          }

          const partialWorkspace = await loadCloudWorkspace(uid, {
            collectionNames: collectionsToLoad,
            knownMeta,
            verifyRevision: true,
          })
          if (partialWorkspace.stale) continue
          if (!cloudWorkspacesMatch(localDataset, getDatasetFromState(get()))) continue
          const mergedDataset = normalizeDataset({
            ...localDataset,
            ...partialWorkspace.dataset,
          })
          const applied = await applyCloudWorkspace(set, get, uid, {
            ...partialWorkspace,
            dataset: mergedDataset,
          })
          if (!applied) continue
          set((current) => ({
            cloud: {
              ...current.cloud,
              lastSyncStats: {
                startup: 'collection-manifest',
                loadedCollections: collectionsToLoad.length,
              },
            },
          }))
          return
        }

        const workspace = await loadCloudWorkspace(uid, { knownMeta, verifyRevision: true })
        if (get().cloud.user?.uid !== uid) return
        if (workspace.stale) continue
        if (!cloudWorkspacesMatch(localDataset, getDatasetFromState(get()))) continue
        if (!getCloudCollectionRevisions(workspace.meta)) {
          const manifestResult = await ensureCloudCollectionManifest(uid, workspace.meta)
          if (manifestResult.stale) continue
          workspace.meta = manifestResult.meta
        }
        const action = getCloudStartupAction({
          cloudWorkspaceExists: workspace.exists,
          localWorkspaceExists: localDataset.classes.length > 0,
          localWorkspaceIsDemo: get().onboarding.demoMode,
          pendingOperationCount: (await loadCloudSyncQueue(uid)).length,
          workspacesMatch: cloudWorkspacesMatch(localDataset, workspace.dataset),
        })
        if (action === 'pull-cloud') {
          await applyCloudWorkspace(set, get, uid, workspace)
          return
        }
        if (action === 'keep-local') {
          set((current) => ({
            cloud: { ...current.cloud, status: 'signed-in', error: '', errorKind: '' },
          }))
          return
        }
        if (action === 'already-synced') {
          await cacheVerifiedCloudWorkspace(uid, localDataset, workspace.meta)
          set((current) => ({
            cloud: {
              ...current.cloud,
              status: 'synced',
              error: '',
              errorKind: '',
              lastSyncedAt: new Date().toISOString(),
              pendingCollections: [],
              pendingOperationCount: 0,
            },
          }))
          return
        }
        if (action === 'auto-reconcile') {
          const reconciled = await applyReconciledCloudWorkspace(set, get, uid, workspace)
          if (reconciled) return
          set((current) => ({
            cloud: {
              ...current.cloud,
              status: 'review',
              error: 'Hi ha edicions incompatibles del mateix registre sense una data fiable. S’han conservat les dades d’aquest dispositiu sense substituir-les.',
              errorKind: 'conflict',
              pendingCollections: [],
              pendingOperationCount: 0,
            },
          }))
          return
        }
      }
      await resumePersistentCloudSync(set, get, uid)
    } catch (error) {
      if (get().cloud.user?.uid !== uid) return
      set((current) => ({
        cloud: {
          ...current.cloud,
          status: 'error',
          error: error.message || 'No s’ha pogut carregar l’última còpia de Firebase.',
          errorKind: isFirestoreNetworkError(error) ? 'network' : 'sync',
        },
      }))
    }
  })().finally(() => {
    if (get().cloud.user?.uid === uid) {
      set((current) => ({
        cloud: { ...current.cloud, startupComplete: true },
      }))
    }
    if (cloudStartupUid === uid) {
      cloudStartupPromise = null
      cloudStartupUid = ''
    }
  })

  return cloudStartupPromise
}

async function synchronizePlanningAfterResume(uid) {
  if (!uid) return null
  return flushPlanningOutbox(uid, applyPlanningCloudOperation, {
    isOnline: globalThis.navigator?.onLine !== false,
  })
}

function getDatasetFromState(state) {
  return COLLECTIONS.reduce(
    (nextDataset, collection) => ({ ...nextDataset, [collection]: state[collection] || [] }),
    {},
  )
}

function getBackupDatasetFromState(state) {
  return {
    ...getDatasetFromState(state),
    sociometricSurveys: [],
  }
}

function getTutoringRosterStudents(state, classId) {
  const targetClass = state.classes.find((classItem) => classItem.id === classId)
  const rosterClassId = targetClass?.tutorialLinkedClassId || classId

  return state.students
    .filter((student) => student.classId === rosterClassId)
    .sort((a, b) => a.name.localeCompare(b.name, 'ca'))
}

function normalizeEmail(value = '') {
  return String(value).trim().toLowerCase()
}

function normalizeName(value = '') {
  return normalizeClassName(value)
}

function getTutorialMarkKey(mark) {
  return [mark.classId, mark.studentId, mark.subject, mark.competencyKey || mark.criterionKey || ''].join('::')
}

function isAutoLinkedEvaluationTutorialMark(mark) {
  return mark?.source?.type === 'linked-evaluation'
}

function buildLinkedEvaluationTutorialMarksForClass(state, classId) {
  const targetClass = state.classes.find((classItem) => classItem.id === classId)
  const linkedClassId = targetClass?.tutorialLinkedClassId || classId
  const linkedClass = state.classes.find((classItem) => classItem.id === linkedClassId)
  const linkedSubject = getSubjectOption(linkedClass?.subject)?.name || linkedClass?.subject

  if (!targetClass || !linkedClass || !linkedSubject || !getSubjectStructure(linkedSubject)) return []

  try {
    const packageData = buildTeacherGradePackage({
      classId: linkedClass.id,
      sender: getTeacherSender(state),
      state,
    })
    const targetStudents = getTutoringRosterStudents(state, classId)
    const updates = getTutorialMarkUpdatesFromTeacherPackage({
      packageData,
      targetClassId: classId,
      targetStudents,
    })
    const now = new Date().toISOString()

    return updates
      .filter((update) => update.value)
      .map((update) => ({
        id: `tmark_auto_${[classId, update.studentId, update.subject, update.competencyKey]
          .join('_')
          .replaceAll('/', '_')
          .replace(/\s+/g, '_')}`,
        classId,
        competencyKey: update.competencyKey,
        criterionKey: null,
        modified: Boolean(update.modified),
        source: {
          ...(update.source || {}),
          linkedClassId: linkedClass.id,
          linkedClassName: linkedClass.name,
          syncedAt: now,
          type: 'linked-evaluation',
        },
        studentId: update.studentId,
        subject: update.subject,
        updatedAt: now,
        value: update.value,
      }))
  } catch (error) {
    console.warn('No s’han pogut preparar notes automàtiques de la classe vinculada.', error)
    return []
  }
}

function mergeSharedTutorialMarks(baseMarks = [], autoLinkedMarks = []) {
  const marksByKey = new Map()

  baseMarks.forEach((mark) => {
    marksByKey.set(getTutorialMarkKey(mark), mark)
  })

  autoLinkedMarks.forEach((mark) => {
    const current = marksByKey.get(getTutorialMarkKey(mark))
    if (!current || isAutoLinkedEvaluationTutorialMark(current)) {
      marksByKey.set(getTutorialMarkKey(mark), mark)
    }
  })

  return Array.from(marksByKey.values())
}

function buildSociometricPublicRelations({ responses = [], students = [], survey }) {
  const studentIds = new Set(students.map((student) => student.id))
  const classId = survey?.classId || ''
  const importedAt = new Date().toISOString()
  const relationDrafts = []
  const skipped = []

  responses.forEach((response) => {
    const sourceStudentId = String(response.studentId || '').trim()
    if (!sourceStudentId || !studentIds.has(sourceStudentId)) {
      skipped.push({ reason: 'source-not-found', responseId: response.id || response.responseId || '' })
      return
    }

    const avoidIds = new Set(
      (Array.isArray(response.avoidStudentIds) ? response.avoidStudentIds : [])
        .map((studentId) => String(studentId || '').trim())
        .filter((studentId) => studentId && studentId !== sourceStudentId && studentIds.has(studentId)),
    )
    const positiveIds = new Set(
      (Array.isArray(response.positiveStudentIds) ? response.positiveStudentIds : [])
        .map((studentId) => String(studentId || '').trim())
        .filter((studentId) => studentId && studentId !== sourceStudentId && studentIds.has(studentId) && !avoidIds.has(studentId)),
    )

    positiveIds.forEach((targetStudentId) => {
      relationDrafts.push({
        classId,
        importedAt,
        source: SOCIOMETRIC_PUBLIC_FORM_SOURCE,
        sourceLabel: 'Qüestionari públic',
        sourceStudentId,
        strength: 2,
        targetStudentId,
        type: 'friendship',
      })
    })

    avoidIds.forEach((targetStudentId) => {
      relationDrafts.push({
        classId,
        importedAt,
        source: SOCIOMETRIC_PUBLIC_FORM_SOURCE,
        sourceLabel: 'Qüestionari públic',
        sourceStudentId,
        strength: 2,
        targetStudentId,
        type: 'avoid',
      })
    })
  })

  return { relationDrafts, skipped }
}

function getSharedTutoringDatasetForClass(state, classId) {
  const targetClass = state.classes.find((classItem) => classItem.id === classId)
  const rosterClassId = targetClass?.tutorialLinkedClassId || classId
  const students = state.students.filter((student) => student.classId === rosterClassId)
  const studentIds = new Set(students.map((student) => student.id))
  const storedTutorialMarks = state.tutorialMarks.filter(
    (mark) => mark.classId === classId || studentIds.has(mark.studentId),
  )
  const linkedEvaluationTutorialMarks = buildLinkedEvaluationTutorialMarksForClass(state, classId)
  const agendaNotes = (state.agendaNotes || [])
    .filter(
      (note) =>
        studentIds.has(note.studentId) &&
        (note.classId === classId || note.classId === rosterClassId) &&
        (note.type === 'team' || note.type === 'tutoring'),
    )
    .map((note) => {
      const sharedNote = { ...note }
      delete sharedNote.reminder
      return sharedNote
    })

  return {
    students,
    agendaNotes,
    tutorialSemesterReports: (state.tutorialSemesterReports || []).filter(report => report.classId === classId || studentIds.has(report.studentId)),
    tutorialRecords: state.tutorialRecords.filter(
      (record) => record.classId === classId || studentIds.has(record.studentId),
    ),
    tutorialMarks: mergeSharedTutorialMarks(storedTutorialMarks, linkedEvaluationTutorialMarks),
    tutorialRelations: state.tutorialRelations.filter(
      (relation) =>
        relation.classId === classId ||
        studentIds.has(relation.sourceStudentId) ||
        studentIds.has(relation.targetStudentId),
    ),
    sociometricSurveys: (state.sociometricSurveys || [])
      .filter((survey) => survey.classId === classId)
      .map((survey) => {
        const sharedSurvey = { ...survey }
        delete sharedSurvey.accessTokens
        return sharedSurvey
      }),
    tutorialGroupSets: (state.tutorialGroupSets || []).filter((groupSet) => groupSet.classId === classId),
    tutorialSociometricMoments: (state.tutorialSociometricMoments || []).filter((moment) => moment.classId === classId),
    tutorialSociogramLayouts: (state.tutorialSociogramLayouts || []).filter((layout) => layout.classId === classId),
    tutorialStudentRoles: (state.tutorialStudentRoles || []).filter(
      (role) => role.classId === classId || studentIds.has(role.studentId),
    ),
    tutorialSeatingPlans: (state.tutorialSeatingPlans || []).filter((plan) => plan.classId === classId),
    studentAntecedents: (state.studentAntecedents || []).filter(
      (antecedent) => antecedent.classId === classId || studentIds.has(antecedent.studentId),
    ),
  }
}

function getSharedTutoringClassForRow(state, classId) {
  if (!classId) return null

  return state.classes.find(
    (classItem) =>
      classItem.sharedTutoringSpaceId &&
      (classItem.id === classId || classItem.tutorialLinkedClassId === classId),
  ) || null
}

async function tombstoneSharedRowIfNeeded(state, collectionName, row) {
  if (!state.cloud.user || !row?.id) return null
  const sharedClass = getSharedTutoringClassForRow(state, row.classId)
  if (!sharedClass?.sharedTutoringSpaceId) return null

  return tombstoneTutoringSpaceRow({
    classId: sharedClass.id,
    collectionName,
    documentId: row.id,
    spaceId: sharedClass.sharedTutoringSpaceId,
    user: state.cloud.user,
  })
}

function mapSharedTutoringDatasetToClass(sharedCollections = {}, classId, rosterClassId = classId) {
  return {
    students: (sharedCollections.students || []).map((student) => ({ ...student, classId: rosterClassId })),
    agendaNotes: (sharedCollections.agendaNotes || []).map((note) => ({ ...note, classId })),
    tutorialSemesterReports: (sharedCollections.tutorialSemesterReports || []).map(report => ({ ...report, classId })),
    tutorialRecords: (sharedCollections.tutorialRecords || []).map((record) => ({ ...record, classId })),
    tutorialMarks: (sharedCollections.tutorialMarks || []).map((mark) => ({ ...mark, classId })),
    tutorialRelations: (sharedCollections.tutorialRelations || []).map((relation) => ({ ...relation, classId })),
    sociometricSurveys: (sharedCollections.sociometricSurveys || []).map((survey) => ({
      ...survey,
      accessTokens: [],
      classId,
    })),
    tutorialGroupSets: (sharedCollections.tutorialGroupSets || []).map((groupSet) => ({ ...groupSet, classId })),
    tutorialSociometricMoments: (sharedCollections.tutorialSociometricMoments || []).map((moment) => ({ ...moment, classId })),
    tutorialSociogramLayouts: (sharedCollections.tutorialSociogramLayouts || []).map((layout) => ({ ...layout, classId })),
    tutorialStudentRoles: (sharedCollections.tutorialStudentRoles || []).map((role) => ({ ...role, classId })),
    tutorialSeatingPlans: (sharedCollections.tutorialSeatingPlans || []).map((plan) => ({ ...plan, classId })),
    studentAntecedents: (sharedCollections.studentAntecedents || []).map((antecedent) => ({ ...antecedent, classId })),
  }
}

function mergeSharedSociometricSurveys(localSurveys = [], sharedSurveys = []) {
  const localById = new Map(localSurveys.map((survey) => [survey.id, survey]))
  return mergeSharedRows(localSurveys, sharedSurveys).map((survey) => {
    const localSurvey = localById.get(survey.id)
    return localSurvey?.accessTokens?.length > 0
      ? { ...survey, accessTokens: localSurvey.accessTokens }
      : survey
  })
}

async function syncOwnedSurveyMembersForSpace(state, classItem, space) {
  if (!classItem || !space || space.ownerUid !== state.cloud.user?.uid) return
  const memberUids = Array.isArray(space.memberUids) ? space.memberUids : [state.cloud.user.uid]
  const sociometricSurveyIds = (state.sociometricSurveys || [])
    .filter((survey) => survey.classId === classItem.id && survey.ownerUid === state.cloud.user.uid)
    .map((survey) => survey.id)
  await syncOwnedTutorialSurveyMembers({
    classId: classItem.id,
    memberUids,
    sociometricSurveyIds,
    user: state.cloud.user,
  })
  const surveyRows = getSharedTutoringDatasetForClass(state, classItem.id).sociometricSurveys
  if (surveyRows.length > 0) {
    await syncTutoringSpaceCollection({
      collectionName: 'sociometricSurveys',
      rows: surveyRows,
      spaceId: space.id,
      user: state.cloud.user,
    })
  }
}

function buildTutorialSociometricMoment({
  capturedAt = new Date().toISOString(),
  classId,
  label = '',
  relations = [],
  source = 'manual',
  sourceSurveyId = '',
  students = [],
}) {
  const cleanRelations = (relations || [])
    .filter((relation) => relation.classId === classId)
    .map((relation) => ({
      classId,
      createdAt: relation.createdAt || '',
      id: relation.id || '',
      importedAt: relation.importedAt || '',
      note: relation.note || '',
      source: relation.source || '',
      sourceLabel: relation.sourceLabel || '',
      sourceStudentId: relation.sourceStudentId || '',
      sourceSurveyId: relation.sourceSurveyId || '',
      strength: Number(relation.strength) || 2,
      targetStudentId: relation.targetStudentId || '',
      type: relation.type || '',
      updatedAt: relation.updatedAt || '',
    }))
  const studentIds = new Set((students || []).map((student) => student.id))
  const relationCount = cleanRelations.length
  const responseLikeCount = new Set(
    cleanRelations
      .filter((relation) => relation.source === SOCIOMETRIC_PUBLIC_FORM_SOURCE)
      .map((relation) => relation.sourceStudentId)
      .filter(Boolean),
  ).size
  const dayLabel = capturedAt.slice(0, 10)

  return {
    capturedAt,
    classId,
    createdAt: capturedAt,
    id: createId('smoment'),
    label:
      String(label || '').trim() ||
      (source === 'survey-sync'
        ? `Qüestionari sincronitzat · ${dayLabel}`
        : `Moment sociomètric · ${dayLabel}`),
    relationCount,
    relationsSnapshot: cleanRelations,
    responseCount: responseLikeCount,
    rosterCount: studentIds.size,
    source,
    sourceSurveyId: String(sourceSurveyId || '').trim(),
    studentIds: [...studentIds],
    updatedAt: capturedAt,
  }
}

function getTeacherSender(state) {
  const user = state.cloud.user

  return {
    email: user?.email || '',
    name: user?.displayName || user?.email || '',
    uid: user?.uid || '',
  }
}

function parseBackupDataset(backup) {
  const source = backup?.collections || backup?.dataset || backup
  if (!source || typeof source !== 'object') {
    throw new Error('El fitxer no sembla una còpia de seguretat vàlida d’Avaluapro.')
  }

  return COLLECTIONS.reduce((dataset, collection) => {
    if (!Array.isArray(source[collection])) {
      if (
        (collection === 'seatingCharts' ||
          collection === 'tutorialRecords' ||
          collection === 'tutorialSemesterReports' ||
          collection === 'tutorialMarks' ||
          collection === 'tutorialRelations' ||
          collection === 'tutorialGroupSets' ||
          collection === 'tutorialSociogramLayouts' ||
          collection === 'tutorialStudentRoles' ||
          collection === 'tutorialSeatingPlans' ||
          collection === 'studentAntecedents' ||
          collection === 'absenceRecords' ||
          collection === 'sociometricSurveys') &&
        source[collection] === undefined
      ) {
        return { ...dataset, [collection]: [] }
      }

      throw new Error(`La còpia de seguretat no conté la col·lecció "${collection}" correctament.`)
    }

    return { ...dataset, [collection]: source[collection] }
  }, {})
}

function createCourseTimeline(classId) {
  const firstSemesterId = createId('sem')
  const secondSemesterId = createId('sem')

  return {
    semesters: [
      { id: firstSemesterId, classId, name: '1r Semestre', order: 1 },
      { id: secondSemesterId, classId, name: '2n Semestre', order: 2 },
    ],
    uts: [
      { id: createId('ut'), classId, semesterId: firstSemesterId, name: 'UT1', order: 1 },
      { id: createId('ut'), classId, semesterId: firstSemesterId, name: 'UT2', order: 2 },
      { id: createId('ut'), classId, semesterId: secondSemesterId, name: 'UT3', order: 1 },
      { id: createId('ut'), classId, semesterId: secondSemesterId, name: 'UT4', order: 2 },
    ],
  }
}

function createSubjectStructureForUts({ classId, subjectName, uts, existingCompetencyCount = 0 }) {
  const subjectStructure = getSubjectStructure(subjectName)
  if (!subjectStructure) return { competencies: [], criteria: [] }

  const competencies = []
  const criteria = []

  uts.forEach((ut) => {
    subjectStructure.forEach((competencyTemplate, index) => {
      const competencyId = createId('comp')
      competencies.push({
        id: competencyId,
        classId,
        utId: ut.id,
        name: competencyTemplate.name,
        color: competencyTemplate.color,
        order: existingCompetencyCount + index + 1,
        source: subjectName,
      })
      competencyTemplate.criteria.forEach((criterionName, criterionIndex) => {
        criteria.push({
          id: createId('crit'),
          competencyId,
          name: criterionName,
          order: criterionIndex + 1,
          rubric: { A: '', B: '', C: '', D: '' },
        })
      })
    })
  })

  return { competencies, criteria }
}

function getNextClassOrder(classes) {
  return classes.reduce((maxOrder, classItem) => Math.max(maxOrder, classItem.order || 0), 0) + 1
}

function ensureFixedCourseForClass(state, classId) {
  const existingSemesters = state.semesters
    .filter((semester) => semester.classId === classId)
    .sort((a, b) => a.order - b.order)
  const nextSemesters = [...state.semesters]
  const nextUts = [...state.uts]

  let firstSemester = existingSemesters.find((semester) => semester.order === 1)
  let secondSemester = existingSemesters.find((semester) => semester.order === 2)

  if (!firstSemester) {
    firstSemester = { id: createId('sem'), classId, name: '1r Semestre', order: 1 }
    nextSemesters.push(firstSemester)
  }

  if (!secondSemester) {
    secondSemester = { id: createId('sem'), classId, name: '2n Semestre', order: 2 }
    nextSemesters.push(secondSemester)
  }

  const requiredUts = [
    { name: 'UT1', semesterId: firstSemester.id, order: 1 },
    { name: 'UT2', semesterId: firstSemester.id, order: 2 },
    { name: 'UT3', semesterId: secondSemester.id, order: 1 },
    { name: 'UT4', semesterId: secondSemester.id, order: 2 },
  ]

  requiredUts.forEach((requiredUt) => {
    const exists = nextUts.some(
      (ut) => ut.classId === classId && ut.name === requiredUt.name,
    )
    if (!exists) {
      nextUts.push({ id: createId('ut'), classId, ...requiredUt })
    }
  })

  return {
    semesters: nextSemesters,
    uts: nextUts,
    classUts: nextUts
      .filter((ut) => ut.classId === classId && ['UT1', 'UT2', 'UT3', 'UT4'].includes(ut.name))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}

function ensureSubjectStructureForClass(state, classId, subjectName, classUts) {
  const subjectStructure = getSubjectStructure(subjectName)
  if (!subjectStructure) return { competencies: state.competencies, criteria: state.criteria }

  const nextCompetencies = [...state.competencies]
  const nextCriteria = [...state.criteria]

  classUts.forEach((ut) => {
    const disabledNames = new Set(ut.disabledCompetencyNames || [])
    const existingUtCompetencies = nextCompetencies.filter((competency) => competency.utId === ut.id)
    const existingNames = new Set(existingUtCompetencies.map((competency) => competency.name))
    const missingStructure = subjectStructure.filter(
      (competency) => !existingNames.has(competency.name) && !disabledNames.has(competency.name),
    )
    const created = createSubjectStructureForUts({
      classId,
      subjectName,
      uts: [ut],
      existingCompetencyCount: existingUtCompetencies.length,
    })
    const missingNames = new Set(missingStructure.map((competency) => competency.name))
    const filteredCompetencies = created.competencies.filter((competency) =>
      missingNames.has(competency.name),
    )
    const filteredCompetencyIds = new Set(filteredCompetencies.map((competency) => competency.id))
    const filteredCriteria = created.criteria.filter((criterion) =>
      filteredCompetencyIds.has(criterion.competencyId),
    )

    nextCompetencies.push(...filteredCompetencies)
    nextCriteria.push(...filteredCriteria)
  })

  return { competencies: nextCompetencies, criteria: nextCriteria }
}

export const useAvaluaproStore = create((set, get) => ({
  ...EMPTY_DATASET,
  applyEditHistoryChanges: async (changes, side) => {
    if (changes.some(change => !historyValuesEqual(
      get()[change.metadata.collection].find(row => row.id === change.metadata.id) || null, change.expected,
    ))) throw new Error('Aquestes dades han canviat després. No es poden sobreescriure amb l’historial.')
    const collections = [...new Set(changes.map(change => change.metadata.collection))]
    const patch = {}
    for (const collection of collections) {
      const rows = new Map(get()[collection].map(row => [row.id, row]))
      for (const change of changes.filter(item => item.metadata.collection === collection)) {
        if (change[side]) rows.set(change[side].id, structuredClone(change[side]))
        else rows.delete(change.metadata.id)
      }
      patch[collection] = [...rows.values()]
    }
    const previous = Object.fromEntries(collections.map(collection => [collection, get()[collection]]))
    const current = get()
    const dataset = { ...current, ...patch }
    const activeClassId = dataset.classes.some(row => row.id === current.ui.activeClassId)
      ? current.ui.activeClassId : dataset.classes[0]?.id || ''
    const ui = { ...current.ui, activeClassId, ...getClassTimelineSelection(dataset, activeClassId, current.ui) }
    set({ ...patch, ui })
    try {
      await persistCollections(set, get, collections, { throwOnError: true })
      writePreferences({ ...readPreferences(), ...ui })
    } catch (error) { set({ ...previous, ui: current.ui }); throw error }
  },
  ui: {
    activeClassId: '',
    activeSemesterId: '',
    activeUtId: '',
    activeMode: 'evaluation',
    activeInsight: 'dashboard',
    activeTutoringPanel: 'evaluation',
  },
  profile: {
    defaultSubject: '',
  },
  onboarding: {
    demoMode: false,
    guideOpen: false,
    guideMode: 'demo',
    tutoringGuideSeen: false,
  },
  backupMeta: null,
  cloud: {
    user: null,
    status: 'signed-out',
    startupComplete: false,
    error: '',
    errorKind: '',
    lastSyncedAt: '',
    lastSyncStats: null,
    retryAvailableAt: '',
    lastCloudBackupAt: '',
    backupStatus: 'idle',
    backupError: '',
    recentBackups: [],
    pendingCollections: [],
    pendingOperationCount: 0,
    teacherPackages: [],
    sentTeacherPackages: [],
    teacherPackagesError: '',
    teacherPackagesStatus: 'idle',
    sharedTutoringSpaces: [],
    sharedTutoringInvitations: [],
    sharedTutoringInvitationUpdates: [],
    sharedTutoringError: '',
    sharedTutoringInvitationError: '',
    sharedTutoringInvitationStatus: 'idle',
    sharedTutoringStatus: 'idle',
    tutoringCoordinationError: '',
    tutoringCoordinationItems: [],
    tutoringCoordinationMemberStates: [],
    tutoringCoordinationPendingCount: 0,
    tutoringCoordinationStatus: 'idle',
  },
  status: 'idle',
  error: '',

  initialize: async () => {
    set({ status: 'loading', error: '' })
    try {
      const storedDataset = await loadDataset()
      const hasData = storedDataset.classes.length > 0
      if (!hasData) {
        writePreferences({
          ...readPreferences(),
          defaultSubject: DEMO_SUBJECT,
          demoMode: true,
          guideOpen: true,
        })
      }
      const dataset = normalizeDataset(hasData ? storedDataset : seedDataset)
      await saveDataset(dataset)
      observeFirebaseUser(
        (user) => {
          set((state) => {
            const keepLoginError = !user && state.cloud.status === 'error' && state.cloud.error
            return {
              cloud: {
                ...state.cloud,
                user,
                status: user ? 'signed-in' : keepLoginError ? 'error' : 'signed-out',
                startupComplete: !user,
                error: user ? '' : keepLoginError ? state.cloud.error : '',
                errorKind: user ? '' : keepLoginError ? state.cloud.errorKind : '',
              },
            }
          })
          if (user) {
            setTimeout(() => {
              synchronizeAfterSignIn(set, get, user.uid)
              synchronizePlanningAfterResume(user.uid).catch(() => {})
              get().loadCloudBackups()
              get().loadReceivedTeacherGradePackages()
              get().loadSentTeacherGradePackages()
              get().loadSharedTutoringSpaces()
              get().loadSharedTutoringInvitations()
            }, 0)
          }
        },
        (error) => {
          set((state) => ({
            cloud: {
              ...state.cloud,
              user: null,
              status: 'error',
              error: error.message || 'No s’ha pogut completar l’inici de sessió amb Google.',
            },
          }))
        },
      )
      set({
        ...dataset,
        ui: getInitialUi(dataset),
        profile: getInitialProfile(),
        onboarding: getInitialOnboarding(hasData),
        backupMeta: getInitialBackupMeta(),
        status: 'ready',
      })
      if (get().cloud.user) {
        await get().loadCloudBackups()
      }
    } catch (error) {
      set({ error: error.message || 'No s’han pogut carregar les dades locals.', status: 'error' })
    }
  },

  signInWithGoogle: async () => {
    set((state) => ({ cloud: { ...state.cloud, status: 'signing-in', error: '' } }))
    try {
      const user = await signInWithGoogle()
      set((state) => ({
        cloud: {
          ...state.cloud,
          user: user || state.cloud.user,
          status: user ? 'signed-in' : 'signing-in',
          startupComplete: false,
          error: '',
          errorKind: '',
        },
      }))
      if (user?.uid) await synchronizeAfterSignIn(set, get, user.uid)
    } catch (error) {
      set((state) => ({
        cloud: {
          ...state.cloud,
          status: 'error',
          error: error.message || 'No s’ha pogut iniciar sessió amb Google.',
        },
      }))
    }
  },

  refreshCloudWorkspace: async () => {
    const uid = get().cloud.user?.uid
    if (!uid || globalThis.navigator?.onLine === false) return null
    const [workspaceResult, planningResult] = await Promise.allSettled([
      synchronizeAfterSignIn(set, get, uid),
      synchronizePlanningAfterResume(uid),
    ])
    if (workspaceResult.status === 'rejected') throw workspaceResult.reason
    return planningResult.status === 'fulfilled' ? planningResult.value : null
  },

  signOutFromGoogle: async () => {
    try {
      const signedInUid = get().cloud.user?.uid
      if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
      stopTutoringCoordinationSubscriptions()
      queuedCloudCollections.clear()
      cloudStartupPromise = null
      cloudStartupUid = ''
      cloudSyncBlockedUntil = 0
      cloudSyncRetryDelayMs = CLOUD_NETWORK_RETRY_MIN_DELAY_MS
      await clearPlanningLocalData(signedInUid)
      clearSharedPlanningRepository(signedInUid)
      await clearCloudWorkspaceManifest(signedInUid)
      await signOutFromGoogle()
      set((state) => ({
        cloud: {
          ...state.cloud,
          user: null,
          status: 'signed-out',
          startupComplete: false,
          error: '',
          errorKind: '',
          lastSyncedAt: '',
          pendingCollections: [],
          pendingOperationCount: 0,
          teacherPackages: [],
          sentTeacherPackages: [],
          teacherPackagesError: '',
          teacherPackagesStatus: 'idle',
          sharedTutoringSpaces: [],
          sharedTutoringInvitations: [],
          sharedTutoringInvitationUpdates: [],
          sharedTutoringError: '',
          sharedTutoringInvitationError: '',
          sharedTutoringInvitationStatus: 'idle',
          sharedTutoringStatus: 'idle',
          tutoringCoordinationError: '',
          tutoringCoordinationItems: [],
          tutoringCoordinationMemberStates: [],
          tutoringCoordinationPendingCount: 0,
          tutoringCoordinationStatus: 'idle',
        },
      }))
    } catch (error) {
      set((state) => ({
        cloud: {
          ...state.cloud,
          status: 'error',
          error: error.message || 'No s’ha pogut tancar la sessió.',
        },
      }))
    }
  },

  pushAllToCloud: async (confirmationAcknowledged = false) => {
    const state = get()
    if (!state.cloud.user) return
    if (!confirmationAcknowledged) {
      throw new Error('Cal confirmar explícitament la reconciliació completa abans de continuar.')
    }
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
    queuedCloudCollections.clear()
    const queuedBeforeReconciliation = await loadCloudSyncQueue(state.cloud.user.uid)

    set((current) => ({ cloud: { ...current.cloud, status: 'syncing', error: '' } }))
    try {
      const syncStats = await saveCloudCollections(state.cloud.user.uid, getDatasetFromState(state), COLLECTIONS, {
        profile: state.profile,
        preferences: readPreferences(),
        user: state.cloud.user,
      })
      await acknowledgeCloudSyncQueue(queuedBeforeReconciliation)
      const remainingOperations = await loadCloudSyncQueue(state.cloud.user.uid)
      getPendingCollectionNames(remainingOperations).forEach((collection) => queuedCloudCollections.add(collection))
      set((current) => ({
        cloud: {
          ...current.cloud,
          status: remainingOperations.length > 0 ? 'pending' : 'synced',
          error: '',
          errorKind: '',
          lastSyncedAt: new Date().toISOString(),
          lastSyncStats: syncStats,
          pendingCollections: getPendingCollectionNames(remainingOperations),
          pendingOperationCount: remainingOperations.length,
        },
      }))
      if (remainingOperations.length > 0) {
        scheduleCloudSync(set, get, getPendingCollectionNames(remainingOperations), remainingOperations.length)
      } else {
        if (syncStats.workspaceRevision) {
          await saveCloudWorkspaceManifest(state.cloud.user.uid, {
            workspaceRevision: syncStats.workspaceRevision,
            datasetFingerprint: await getCloudWorkspaceFingerprint(getDatasetFromState(get())),
            collectionRevisions: syncStats.collectionRevisions,
            collectionFingerprints: await getCloudCollectionFingerprints(getDatasetFromState(get())),
          })
        }
        await get().maybeCreateDailyCloudBackup({ triggeredByConfirmedChange: true })
      }
      return syncStats
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          status: 'error',
          error: error.message || 'No s’han pogut pujar les dades a Firebase.',
        },
      }))
      throw error
    }
  },

  retryCloudSync: async () => {
    if (!get().cloud.user || cloudSyncInFlight) return
    cloudSyncBlockedUntil = 0
    set((current) => ({
      cloud: { ...current.cloud, status: 'pending', error: '', errorKind: '', retryAvailableAt: '' },
    }))
    await flushQueuedCloudSync(set, get)
  },

  createCloudBackup: async (reason = 'manual', options = {}) => {
    const state = get()
    if (!state.cloud.user) throw new Error('Cal iniciar sessió amb Google abans de crear una còpia al núvol.')
    if (cloudBackupInFlight) throw new Error('Ja hi ha una còpia al núvol en curs.')
    cloudBackupInFlight = true

    set((current) => ({
      cloud: { ...current.cloud, backupStatus: 'saving', backupError: '' },
    }))
    try {
      const backup = get().createBackup()
      const fingerprint = await getCloudDocumentsFingerprint({
        collections: backup.collections,
        profile: backup.profile,
      })
      const stableBackupId = options.backupId
        ? `${options.backupId}_${fingerprint.slice(0, 12)}`
        : ''
      const savedBackup = await saveCloudBackup(state.cloud.user.uid, backup, {
        reason,
        label: options.label || buildCloudBackupLabel(state, reason),
        backupId: stableBackupId,
        fingerprint,
      })
      let recentBackups
      try {
        recentBackups = await listCloudBackups(state.cloud.user.uid, 5)
      } catch {
        // La còpia ja ha quedat escrita. Si la quota de lectures està esgotada,
        // la confirmem amb el resultat de l’escriptura en lloc de repetir-la.
        recentBackups = [
          savedBackup,
          ...get().cloud.recentBackups.filter((item) => item.id !== savedBackup.id),
        ].slice(0, 5)
      }
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupStatus: 'saved',
          backupError: '',
          lastCloudBackupAt: savedBackup.createdAt,
          recentBackups,
        },
      }))
      return savedBackup
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupStatus: 'error',
          backupError: error.message || 'No s’ha pogut crear la còpia al núvol.',
        },
      }))
      throw error
    } finally {
      cloudBackupInFlight = false
    }
  },

  ensureCloudBackup: async ({ backupId = '', label = '', reason = 'manual' } = {}) => {
    const state = get()
    const uid = state.cloud.user?.uid
    if (!uid) throw new Error('Cal iniciar sessió amb Google abans de crear una còpia al núvol.')

    let existingBackup = state.cloud.recentBackups.find(
      (backup) => (backupId && backup.id === backupId) || backup.reason === reason,
    )
    if (!existingBackup) {
      try {
        // La còpia prèvia pot haver quedat fora de les cinc còpies visibles.
        // La cerquem pel motiu estable amb una consulta d'un sol document, en
        // lloc de rellegir fins a cent capçaleres a cada inici de sessió.
        existingBackup = await findCloudBackupByReason(uid, reason)
      } catch {
        // La còpia usa un identificador estable derivat de les dades. Si no podem
        // confirmar-la, repetir l’escriptura continua sent idempotent.
      }
    }
    if (existingBackup) {
      const visibleBackups = [
        existingBackup,
        ...get().cloud.recentBackups.filter((backup) => backup.id !== existingBackup.id),
      ].slice(0, 5)
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupStatus: 'saved',
          backupError: '',
          lastCloudBackupAt: current.cloud.lastCloudBackupAt || existingBackup.createdAt,
          recentBackups: visibleBackups,
        },
      }))
      return existingBackup
    }

    return get().createCloudBackup(reason, { backupId, label })
  },

  maybeCreateDailyCloudBackup: async ({ triggeredByConfirmedChange = false } = {}) => {
    const initialState = get()
    const uid = initialState.cloud.user?.uid
    if (!uid || cloudBackupInFlight) return null

    try {
      let recentBackups = await listCloudBackups(uid, 5)
      set((current) => ({
        cloud: {
          ...current.cloud,
          recentBackups,
          lastCloudBackupAt: recentBackups[0]?.createdAt || current.cloud.lastCloudBackupAt,
        },
      }))
      if (!shouldCreateDailyCloudBackup({
        appStatus: get().status,
        cloudStatus: get().cloud.status,
        triggeredByConfirmedChange,
        isDemo: get().onboarding.demoMode,
        pendingOperationCount: get().cloud.pendingOperationCount,
        recentBackups,
      })) return null

      const backup = get().createBackup()
      const fingerprint = await getCloudDocumentsFingerprint({
        collections: backup.collections,
        profile: backup.profile,
      })
      if (recentBackups[0]?.fingerprint && recentBackups[0].fingerprint === fingerprint) return null

      const lease = acquireDailyCloudBackupLease(uid)
      if (!lease) return null
      try {
        recentBackups = await listCloudBackups(uid, 5)
        const pendingOperations = await loadCloudSyncQueue(uid)
        if (!shouldCreateDailyCloudBackup({
          appStatus: get().status,
          cloudStatus: get().cloud.status,
          triggeredByConfirmedChange,
          isDemo: get().onboarding.demoMode,
          pendingOperationCount: pendingOperations.length,
          recentBackups,
        })) return null
        if (recentBackups[0]?.fingerprint && recentBackups[0].fingerprint === fingerprint) return null
        return await get().createCloudBackup('auto-daily')
      } finally {
        releaseDailyCloudBackupLease(lease)
      }
    } catch (error) {
      console.warn('No s’ha pogut crear la còpia automàtica diària.', error)
      return null
    }
  },

  loadCloudBackups: async () => {
    const state = get()
    if (!state.cloud.user) return []
    try {
      const recentBackups = await listCloudBackups(state.cloud.user.uid, 5)
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupError: '',
          recentBackups,
          lastCloudBackupAt: recentBackups[0]?.createdAt || current.cloud.lastCloudBackupAt,
        },
      }))
      return recentBackups
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupStatus: 'error',
          backupError: error.message || 'No s’han pogut carregar les còpies del núvol.',
        },
      }))
      return []
    }
  },

  exportCloudBackup: async (backupId) => {
    const state = get()
    if (!state.cloud.user) throw new Error('Cal iniciar sessió amb Google abans de descarregar una còpia del núvol.')
    return loadCloudBackup(state.cloud.user.uid, backupId)
  },

  compareCurrentCloudWorkspace: async () => {
    const state = get()
    if (!state.cloud.user) throw new Error('Cal iniciar sessió amb Google abans de comparar les dades.')
    const workspace = await loadCloudWorkspace(state.cloud.user.uid)
    if (!workspace.exists) throw new Error('Encara no hi ha cap còpia de dades desada a Firebase.')
    return compareCloudConflictDatasets(
      normalizeDataset(getDatasetFromState(state)),
      normalizeDataset(workspace.dataset),
      COLLECTIONS,
    )
  },

  restoreCloudBackup: async (backupId) => {
    const state = get()
    if (!state.cloud.user) throw new Error('Cal iniciar sessió amb Google abans de restaurar una còpia del núvol.')
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
    queuedCloudCollections.clear()

    set((current) => ({
      cloud: { ...current.cloud, backupStatus: 'restoring', backupError: '' },
    }))
    try {
      const backup = await loadCloudBackup(state.cloud.user.uid, backupId)
      await get().restoreBackup(backup, { filename: `copia-nuvol-${backupId}.json` })
      const recentBackups = await listCloudBackups(state.cloud.user.uid, 5)
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupStatus: 'restored',
          backupError: '',
          recentBackups,
          lastCloudBackupAt: recentBackups[0]?.createdAt || current.cloud.lastCloudBackupAt,
        },
      }))
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          backupStatus: 'error',
          backupError: error.message || 'No s’ha pogut restaurar la còpia del núvol.',
        },
      }))
      throw error
    }
  },

  pullFromCloud: async () => {
    const state = get()
    if (!state.cloud.user) return
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
    queuedCloudCollections.clear()

    set((current) => ({ cloud: { ...current.cloud, status: 'syncing', error: '' } }))
    try {
      const workspace = await loadCloudWorkspace(state.cloud.user.uid, { verifyRevision: true })
      if (!workspace.exists) throw new Error('Encara no hi ha cap còpia de dades desada a Firebase.')
      if (workspace.stale) throw new Error('Les dades del núvol han canviat durant la càrrega. Torna-ho a provar.')
      if (!getCloudCollectionRevisions(workspace.meta)) {
        const manifestResult = await ensureCloudCollectionManifest(state.cloud.user.uid, workspace.meta)
        if (manifestResult.stale) {
          throw new Error('Les dades del núvol han canviat durant la càrrega. Torna-ho a provar.')
        }
        workspace.meta = manifestResult.meta
      }
      const dataset = normalizeDataset(workspace.dataset)
      await clearCloudSyncQueue(state.cloud.user.uid)
      await resetDatabase()
      await saveDataset(dataset)
      const preferences = getCloudWorkspacePreferences(
        readPreferences(),
        workspace.meta?.preferences || {},
      )
      const profile = {
        ...getInitialProfile(),
        ...(workspace.meta?.profile || {}),
      }
      writePreferences({ ...preferences, ...profile })
      const ui = getInitialUi(dataset)
      writePreferences({ ...readPreferences(), ...ui })
      set((current) => ({
        ...dataset,
        ui,
        profile,
        onboarding: getInitialOnboarding(dataset.classes.length > 0),
        status: 'ready',
        error: '',
        cloud: {
          ...current.cloud,
          status: 'synced',
          error: '',
          errorKind: '',
          lastSyncedAt: new Date().toISOString(),
          pendingCollections: [],
          pendingOperationCount: 0,
        },
      }))
      await cacheVerifiedCloudWorkspace(state.cloud.user.uid, dataset, workspace.meta)
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          status: 'error',
          error: error.message || 'No s’han pogut carregar les dades de Firebase.',
        },
      }))
    }
  },

  setActiveClass: async (classId) => {
    set({ searchNavigation: null })
    const state = get()
    const activeClass = state.classes.find((classItem) => classItem.id === classId)
    const timeline = activeClass?.subject ? ensureFixedCourseForClass(state, classId) : null
    const workingSemesters = timeline?.semesters || state.semesters
    const workingUts = timeline?.uts || state.uts
    const preferences = readPreferences()
    const selection = getClassTimelineSelection(
      { ...state, semesters: workingSemesters, uts: workingUts },
      classId,
      preferences,
    )
    const ui = {
      activeClassId: classId,
      activeSemesterId: selection.activeSemesterId,
      activeUtId: selection.activeUtId,
      activeMode:
        state.ui.activeMode === 'tutoring' && !(activeClass?.isTutoringGroup || activeClass?.subject === 'Tutoria')
          ? 'evaluation'
          : state.ui.activeMode,
    }

    set((current) => ({
      semesters: workingSemesters,
      uts: workingUts,
      ui: { ...current.ui, ...ui },
    }))
    setUiWithPreferences(set, ui)
    if (activeClass?.subject) {
      await persistCollections(set, get, ['semesters', 'uts'])
    }
  },

  setupInitialWorkspace: async ({ subject, classes = [] }) => {
    const cleanSubject = canonicalizeSubjectName(subject)
    const cleanClasses = classes
      .map((classItem, index) => ({
        name: classItem.name?.trim() || `Classe ${index + 1}`,
        color: classItem.color || DEFAULT_CLASS_COLORS[index % DEFAULT_CLASS_COLORS.length],
      }))
      .filter((classItem) => classItem.name)
    if (!cleanSubject || cleanClasses.length === 0) return false

    const newClasses = []
    const newSemesters = []
    const newUts = []
    const newCompetencies = []
    const newCriteria = []
    const newTasks = []
    const baseOrder = getNextClassOrder(get().classes) - 1

    cleanClasses.forEach((classItem, index) => {
      const id = createId('class')
      const timeline = createCourseTimeline(id)
      const subjectStructure = createSubjectStructureForUts({
        classId: id,
        subjectName: cleanSubject,
        uts: timeline.uts,
      })

      newClasses.push({
        id,
        name: classItem.name,
        subject: cleanSubject,
        color: classItem.color,
        halfGroups: DEFAULT_HALF_GROUPS,
        order: baseOrder + index + 1,
        utModelReady: true,
        isTutoringGroup: false,
        tutorialLinkedClassId: id,
      })
      newSemesters.push(...timeline.semesters)
      newUts.push(...timeline.uts)
      newCompetencies.push(...subjectStructure.competencies)
      newCriteria.push(...subjectStructure.criteria)
      if (timeline.uts[0]) {
        newTasks.push({
          id: createId('task'),
          classId: id,
          utId: timeline.uts[0].id,
          title: 'Coneixements previs',
          date: new Date().toISOString().slice(0, 10),
          order: 1,
        })
      }
    })

    const firstClass = newClasses[0]
    const firstSemester = newSemesters.find((semester) => semester.classId === firstClass.id)
    const firstUt = newUts.find((item) => item.semesterId === firstSemester?.id)
    const ui = {
      activeClassId: firstClass.id,
      activeSemesterId: firstSemester?.id || '',
      activeUtId: firstUt?.id || '',
      activeMode: 'evaluation',
      activeInsight: 'dashboard',
    }
    const profile = { defaultSubject: cleanSubject }

    set((state) => ({
      classes: [...state.classes, ...newClasses],
      semesters: [...state.semesters, ...newSemesters],
      uts: [...state.uts, ...newUts],
      competencies: [...state.competencies, ...newCompetencies],
      criteria: [...state.criteria, ...newCriteria],
      tasks: [...state.tasks, ...newTasks],
      ui,
      profile,
      onboarding: { demoMode: false, guideOpen: true, guideMode: 'own', tutoringGuideSeen: false },
    }))
    writePreferences({ ...readPreferences(), ...ui, ...profile, demoMode: false, guideOpen: true, guideMode: 'own', tutoringGuideSeen: false })
    await persistCollections(set, get, ['classes', 'semesters', 'uts', 'competencies', 'criteria', 'tasks'])
    return true
  },

  reorderClass: async (classId, direction) => {
    const orderedClasses = [...get().classes].sort((a, b) => (a.order || 0) - (b.order || 0))
    const currentIndex = orderedClasses.findIndex((classItem) => classItem.id === classId)
    const targetIndex = currentIndex + direction
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= orderedClasses.length) return

    const nextOrdered = [...orderedClasses]
    const [movedClass] = nextOrdered.splice(currentIndex, 1)
    nextOrdered.splice(targetIndex, 0, movedClass)
    const orderById = new Map(nextOrdered.map((classItem, index) => [classItem.id, index + 1]))

    setWithEditHistory(set, get, (current) => ({
      classes: current.classes.map((classItem) => ({
        ...classItem,
        order: orderById.get(classItem.id) || classItem.order,
      })),
    }))
    await persistCollections(set, get, ['classes'])
  },

  reorderClassToIndex: async (classId, targetIndex) => {
    const orderedClasses = [...get().classes].sort((a, b) => (a.order || 0) - (b.order || 0))
    const currentIndex = orderedClasses.findIndex((classItem) => classItem.id === classId)
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= orderedClasses.length || currentIndex === targetIndex) return

    const nextOrdered = [...orderedClasses]
    const [movedClass] = nextOrdered.splice(currentIndex, 1)
    nextOrdered.splice(targetIndex, 0, movedClass)
    const orderById = new Map(nextOrdered.map((classItem, index) => [classItem.id, index + 1]))

    setWithEditHistory(set, get, (current) => ({
      classes: current.classes.map((classItem) => ({
        ...classItem,
        order: orderById.get(classItem.id) || classItem.order,
      })),
    }))
    await persistCollections(set, get, ['classes'])
  },

  setActiveSemester: (semesterId) => {
    const preferences = readPreferences()
    const activeClassId = get().ui.activeClassId
    const classMemory = preferences.lastUiByClass?.[activeClassId] || {}
    const semesterUts = get()
      .uts.filter((item) => item.semesterId === semesterId)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
    const ut = semesterUts.find((item) => item.id === classMemory.activeUtId) || semesterUts[0]
    setUiWithPreferences(set, { activeSemesterId: semesterId, activeUtId: ut?.id || '' })
  },

  setActiveUt: (activeUtId) => {
    const ut = get().uts.find((item) => item.id === activeUtId)
    setUiWithPreferences(set, { activeSemesterId: ut?.semesterId || get().ui.activeSemesterId, activeUtId })
  },
  searchNavigation: null,
  requestSearchNavigation: (target) => set({ searchNavigation: { id: createId('search-navigation'), ownerUid: get().cloud.user?.uid || '', target } }),
  clearSearchNavigation: (id) => set((state) => state.searchNavigation?.id === id ? { searchNavigation: null } : {}),
  setActiveMode: (activeMode) => { set({ searchNavigation: null }); setUiWithPreferences(set, { activeMode }) },
  setActiveInsight: (activeInsight) => setUiWithPreferences(set, { activeInsight }),
  setActiveTutoringPanel: (activeTutoringPanel) => { set({ searchNavigation: null }); setUiWithPreferences(set, { activeTutoringPanel }) },
  setDefaultSubject: (defaultSubject) => setProfileWithPreferences(set, { defaultSubject }),
  setGuideOpen: (guideOpen) => {
    set((state) => ({ onboarding: { ...state.onboarding, guideOpen } }))
    writePreferences({ ...readPreferences(), guideOpen })
  },
  openGuide: (guideMode = null) => {
    const nextGuideMode = guideMode || get().onboarding.guideMode || 'own'
    set((state) => ({ onboarding: { ...state.onboarding, guideOpen: true, guideMode: nextGuideMode } }))
    writePreferences({ ...readPreferences(), guideOpen: true, guideMode: nextGuideMode })
  },
  setGuideMode: (guideMode) => {
    set((state) => ({ onboarding: { ...state.onboarding, guideMode } }))
    writePreferences({ ...readPreferences(), guideMode })
  },
  setTutoringGuideSeen: (tutoringGuideSeen = true) => {
    set((state) => ({ onboarding: { ...state.onboarding, tutoringGuideSeen } }))
    writePreferences({ ...readPreferences(), tutoringGuideSeen })
  },
  startOwnData: async () => {
    const shouldStart = window.confirm(
      [
        'Això esborrarà les dades demo del dispositiu i començaràs amb una base buida.',
        '',
        'Després podràs triar la teva matèria, crear classes i afegir alumnes.',
        '',
        'Vols començar amb les teves pròpies dades?',
      ].join('\n'),
    )
    if (!shouldStart) return false

    if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
    queuedCloudCollections.clear()
    if (get().cloud.user?.uid) await clearCloudSyncQueue(get().cloud.user.uid)
    await resetDatabase()
    await saveDataset(EMPTY_DATASET)
    const ui = {
      activeClassId: '',
      activeSemesterId: '',
      activeUtId: '',
      activeMode: 'evaluation',
      activeInsight: 'dashboard',
    }
    const profile = { defaultSubject: '' }
    const onboarding = { demoMode: false, guideOpen: false, guideMode: 'own', tutoringGuideSeen: false }
    writePreferences({ ...ui, ...profile, demoMode: false, guideOpen: false, guideMode: 'own', tutoringGuideSeen: false, backupMeta: null })
    set({
      ...EMPTY_DATASET,
      ui,
      profile,
      onboarding,
      backupMeta: null,
      status: 'ready',
      error: '',
    })
    return true
  },

  addUt: async (semesterId) => {
    const semester = get().semesters.find((item) => item.id === semesterId)
    if (!semester) return
    const semesterUts = get().uts.filter((ut) => ut.semesterId === semesterId)
    const classUtCount = get().uts.filter((ut) => ut.classId === semester.classId).length
    const newUt = {
      id: createId('ut'),
      classId: semester.classId,
      semesterId,
      name: `UT${classUtCount + 1}`,
      order: semesterUts.length + 1,
    }

    setWithEditHistory(set, get, (state) => ({ uts: [...state.uts, newUt], ui: { ...state.ui, activeUtId: newUt.id } }))
    await persistCollections(set, get, ['uts'])
    writePreferences({ ...readPreferences(), ...get().ui })
  },

  updateUt: async (utId, patch) => {
    setWithEditHistory(set, get, (state) => ({
      uts: state.uts.map((ut) => (ut.id === utId ? { ...ut, ...patch } : ut)),
    }))
    await persistCollections(set, get, ['uts'])
  },

  deleteUt: async (utId) => {
    const state = get()
    const ut = state.uts.find((item) => item.id === utId)
    if (!ut) return
    const competencyIds = state.competencies.filter((competency) => competency.utId === utId).map((item) => item.id)
    const criterionIds = state.criteria
      .filter((criterion) => competencyIds.includes(criterion.competencyId))
      .map((item) => item.id)
    const taskIds = state.tasks.filter((task) => task.utId === utId).map((task) => task.id)
    const remainingUts = state.uts
      .filter((item) => item.classId === ut.classId && item.id !== utId)
      .sort((a, b) => a.order - b.order)
    const nextUt = remainingUts[0]
    const nextSemester = nextUt ? state.semesters.find((semester) => semester.id === nextUt.semesterId) : null

    setWithEditHistory(set, get, (current) => ({
      uts: current.uts.filter((item) => item.id !== utId),
      competencies: current.competencies.filter((competency) => competency.utId !== utId),
      criteria: current.criteria.filter((criterion) => !competencyIds.includes(criterion.competencyId)),
      marks: current.marks.filter((mark) => !criterionIds.includes(mark.criterionId)),
      tasks: current.tasks.filter((task) => task.utId !== utId),
      taskRecords: current.taskRecords.filter((record) => !taskIds.includes(record.taskId)),
      ui:
        current.ui.activeUtId === utId && nextUt
          ? { ...current.ui, activeSemesterId: nextSemester?.id || current.ui.activeSemesterId, activeUtId: nextUt.id }
          : current.ui,
    }))
    await persistCollections(set, get, ['uts', 'competencies', 'criteria', 'marks', 'tasks', 'taskRecords'])
    if (nextUt && get().ui.activeUtId === nextUt.id) writePreferences({ ...readPreferences(), ...get().ui })
  },

  createBackup: () => ({
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    profile: get().profile,
    preferences: readPreferences(),
    collections: getBackupDatasetFromState(get()),
  }),

  restoreBackup: async (backup, meta = {}) => {
    try {
      const dataset = normalizeDataset(parseBackupDataset(backup))
      if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
      queuedCloudCollections.clear()
      if (get().cloud.user?.uid) await clearCloudSyncQueue(get().cloud.user.uid)
      await resetDatabase()
      await saveDataset(dataset)
      const ui = getInitialUi(dataset)
      const profile = {
        ...getInitialProfile(),
        ...(backup?.profile || {}),
      }
      const backupMeta = {
        filename: meta.filename || backup?.migration?.trackingV1?.sourceFile || '',
        importedAt: new Date().toISOString(),
        app: backup?.app || '',
        version: backup?.version || '',
      }
      writePreferences({ ...readPreferences(), ...(backup?.preferences || {}), ...ui, ...profile, backupMeta })
      set({ ...dataset, ui, profile, backupMeta, status: 'ready', error: '' })
    } catch (error) {
      set({ error: error.message || 'No s’ha pogut restaurar la còpia de seguretat.' })
      throw error
    }
  },

  addClass: async ({ name, subject, color = 'blue', tutors = '' } = {}) => {
    const id = createId('class')
    const classSubject = canonicalizeSubjectName(subject || get().profile.defaultSubject)
    const timeline = createCourseTimeline(id)
    const subjectStructure = createSubjectStructureForUts({
      classId: id,
      subjectName: classSubject,
      uts: timeline.uts,
    })
    const initialTask = timeline.uts[0]
      ? [
          {
            id: createId('task'),
            classId: id,
            utId: timeline.uts[0].id,
            title: 'Coneixements previs',
            date: new Date().toISOString().slice(0, 10),
            order: 1,
          },
        ]
      : []

    setWithEditHistory(set, get, (state) => ({
      classes: [
        ...state.classes,
        {
          id,
          name: name?.trim() || `Grup ${state.classes.length + 1}`,
          subject: classSubject,
          color,
          tutors: tutors?.trim() || '',
          halfGroups: DEFAULT_HALF_GROUPS,
          order: getNextClassOrder(state.classes),
          utModelReady: true,
          isTutoringGroup: false,
          tutorialLinkedClassId: id,
        },
      ],
      semesters: [...state.semesters, ...timeline.semesters],
      uts: [...state.uts, ...timeline.uts],
      competencies: [...state.competencies, ...subjectStructure.competencies],
      criteria: [...state.criteria, ...subjectStructure.criteria],
      tasks: [...state.tasks, ...initialTask],
      ui: {
        ...state.ui,
        activeClassId: id,
        activeSemesterId: timeline.semesters[0].id,
        activeUtId: timeline.uts[0].id,
      },
    }))
    writePreferences({ ...readPreferences(), ...get().ui })
    await persistCollections(set, get, ['classes', 'semesters', 'uts', 'competencies', 'criteria', 'tasks'])
  },

  updateClass: async (classId, patch) => {
    const normalizedPatch = Object.prototype.hasOwnProperty.call(patch, 'subject')
      ? { ...patch, subject: canonicalizeSubjectName(patch.subject) }
      : patch
    setWithEditHistory(set, get, (state) => {
      const currentClass = state.classes.find((classItem) => classItem.id === classId)
      const subjectChanged =
        Object.prototype.hasOwnProperty.call(normalizedPatch, 'subject') && normalizedPatch.subject !== currentClass?.subject
      const nextSubject = normalizedPatch.subject ?? currentClass?.subject
      const timeline = subjectChanged ? ensureFixedCourseForClass(state, classId) : null
      const subjectStructure = subjectChanged
        ? ensureSubjectStructureForClass(
            { ...state, semesters: timeline.semesters, uts: timeline.uts },
            classId,
            nextSubject,
            timeline.classUts,
          )
        : null
      const nextIsTutoringGroup =
        normalizedPatch.isTutoringGroup ?? Boolean(currentClass?.isTutoringGroup || nextSubject === 'Tutoria')
      const shouldLeaveTutoringMode =
        state.ui.activeClassId === classId &&
        state.ui.activeMode === 'tutoring' &&
        !nextIsTutoringGroup &&
        nextSubject !== 'Tutoria'

      return {
        classes: state.classes.map((classItem) =>
          classItem.id === classId ? { ...classItem, ...normalizedPatch } : classItem,
        ),
        semesters: timeline?.semesters || state.semesters,
        uts: timeline?.uts || state.uts,
        competencies: subjectStructure?.competencies || state.competencies,
        criteria: subjectStructure?.criteria || state.criteria,
        ui: shouldLeaveTutoringMode ? { ...state.ui, activeMode: 'evaluation' } : state.ui,
      }
    })
    writePreferences({ ...readPreferences(), ...get().ui })
    await persistCollections(set, get, ['classes', 'semesters', 'uts', 'competencies', 'criteria'])
  },

  deleteClass: async (classId) => {
    const state = get()
    const classToDelete = state.classes.find((classItem) => classItem.id === classId)
    if (!classToDelete) return

    const ownedSociometricSurveys = (state.sociometricSurveys || []).filter(
      (survey) => survey.classId === classId && survey.ownerUid,
    )
    if (ownedSociometricSurveys.length > 0 && !state.cloud.user?.uid) {
      throw new Error(
        'Aquesta classe té qüestionaris sociomètrics al núvol. Inicia sessió per eliminar-los abans d’eliminar la classe.',
      )
    }
    const surveysOwnedByAnotherUser = ownedSociometricSurveys.filter(
      (survey) => survey.ownerUid !== state.cloud.user?.uid,
    )
    if (surveysOwnedByAnotherUser.length > 0) {
      throw new Error(
        'Aquesta classe conté qüestionaris creats per un altre docent. El propietari els ha d’eliminar abans.',
      )
    }
    for (const survey of ownedSociometricSurveys) {
      await deleteSociometricSurveyDocument({ surveyId: survey.id, user: state.cloud.user })
    }

    const studentIds = new Set(state.students.filter((student) => student.classId === classId).map((student) => student.id))
    const utIds = new Set(state.uts.filter((ut) => ut.classId === classId).map((ut) => ut.id))
    const competencyIds = new Set(
      state.competencies
        .filter((competency) => competency.classId === classId || utIds.has(competency.utId))
        .map((competency) => competency.id),
    )
    const criterionIds = new Set(
      state.criteria.filter((criterion) => competencyIds.has(criterion.competencyId)).map((criterion) => criterion.id),
    )
    const taskIds = new Set(state.tasks.filter((task) => task.classId === classId || utIds.has(task.utId)).map((task) => task.id))
    const remainingClasses = state.classes
      .filter((classItem) => classItem.id !== classId)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((classItem, index) => ({ ...classItem, order: index + 1 }))
    const nextClass = remainingClasses[0]
    const nextSemester = nextClass
      ? state.semesters
          .filter((semester) => semester.classId === nextClass.id)
          .sort((a, b) => a.order - b.order)[0]
      : null
    const nextUt = nextSemester
      ? state.uts
          .filter((ut) => ut.semesterId === nextSemester.id)
          .sort((a, b) => a.order - b.order)[0]
      : null
    const ui =
      state.ui.activeClassId === classId
        ? {
            ...state.ui,
            activeClassId: nextClass?.id || '',
            activeSemesterId: nextSemester?.id || '',
            activeUtId: nextUt?.id || '',
          }
        : state.ui

    set({
      classes: remainingClasses,
      students: state.students.filter((student) => student.classId !== classId),
      semesters: state.semesters.filter((semester) => semester.classId !== classId),
      uts: state.uts.filter((ut) => ut.classId !== classId),
      competencies: state.competencies.filter((competency) => !competencyIds.has(competency.id)),
      criteria: state.criteria.filter((criterion) => !criterionIds.has(criterion.id)),
      indicators: state.indicators.filter((indicator) => !criterionIds.has(indicator.criterionId)),
      marks: state.marks.filter((mark) => !studentIds.has(mark.studentId) && !criterionIds.has(mark.criterionId)),
      tasks: state.tasks.filter((task) => !taskIds.has(task.id)),
      taskRecords: state.taskRecords.filter(
        (record) => !studentIds.has(record.studentId) && !taskIds.has(record.taskId),
      ),
      absenceRecords: state.absenceRecords.filter(
        (record) => record.classId !== classId && !studentIds.has(record.studentId),
      ),
      behaviorEvents: state.behaviorEvents.filter(
        (event) => event.classId !== classId && !studentIds.has(event.studentId),
      ),
      agendaNotes: state.agendaNotes.filter((note) => note.classId !== classId && !studentIds.has(note.studentId)),
      tutorialSemesterReports: (state.tutorialSemesterReports || []).filter(report => report.classId !== classId && !studentIds.has(report.studentId)),
      tutorialRecords: state.tutorialRecords.filter(
        (record) => record.classId !== classId && !studentIds.has(record.studentId),
      ),
      tutorialMarks: state.tutorialMarks.filter(
        (mark) => mark.classId !== classId && !studentIds.has(mark.studentId),
      ),
      tutorialRelations: state.tutorialRelations.filter(
        (relation) =>
          relation.classId !== classId &&
          !studentIds.has(relation.sourceStudentId) &&
          !studentIds.has(relation.targetStudentId),
      ),
      tutorialGroupSets: (state.tutorialGroupSets || []).filter((groupSet) => groupSet.classId !== classId),
      tutorialSociometricMoments: (state.tutorialSociometricMoments || []).filter((moment) => moment.classId !== classId),
      tutorialSociogramLayouts: (state.tutorialSociogramLayouts || []).filter((layout) => layout.classId !== classId),
      tutorialStudentRoles: (state.tutorialStudentRoles || []).filter(
        (role) => role.classId !== classId && !studentIds.has(role.studentId),
      ),
      tutorialSeatingPlans: (state.tutorialSeatingPlans || []).filter((plan) => plan.classId !== classId),
      seatingCharts: state.seatingCharts.filter((chart) => chart.classId !== classId),
      studentAntecedents: state.studentAntecedents.filter(
        (antecedent) => antecedent.classId !== classId && !studentIds.has(antecedent.studentId),
      ),
      sociometricSurveys: (state.sociometricSurveys || []).filter((survey) => survey.classId !== classId),
      ui,
    })
    writePreferences({ ...readPreferences(), ...ui })
    await persistCollections(set, get, COLLECTIONS)
  },

  setEvaluationScope: (scope) => {
    set((state) => ({ ui: { ...state.ui, evaluationScope: scope === 'transversal' ? 'transversal' : 'specific' } }))
  },

  setClassTransversalCompetencies: async (classId, names) => {
    const patch = buildTransversalStructure(get(), classId, names, createId)
    if (!patch) return
    setWithEditHistory(set, get, () => patch)
    await persistCollections(set, get, ['classes', 'competencies', 'criteria'], { throwOnError: true })
  },

  updateActionGrades: async (studentId, criterionId, grades) => {
    const state = get()
    const criterion = state.criteria.find(item => item.id === criterionId)
    if (!criterion || !state.students.some(item => item.id === studentId)) throw new Error('No s’ha trobat l’alumne o el criteri.')
    const existing = state.marks.find(mark => mark.studentId === studentId && mark.criterionId === criterionId)
    const mark = buildActionGradeMark({ existing, criterion, studentId, grades, createId })
    setWithEditHistory(set, get, current => ({ marks: existing
      ? current.marks.map(item => item.id === existing.id ? mark : item)
      : [...current.marks, mark] }))
    await persistCollections(set, get, ['marks'], { throwOnError: true })
  },

  updateActionNote: async (studentId, criterionId, action, note) => {
    const state = get()
    const criterion = state.criteria.find(item => item.id === criterionId)
    const competency = state.competencies.find(item => item.id === criterion?.competencyId)
    const ut = state.uts.find(item => item.id === competency?.utId)
    if (!state.students.some(item => item.id === studentId && item.classId === ut?.classId)
      || !criterion?.selectedActionIds?.includes(action.id)) {
      throw new Error('No s’ha trobat l’alumne o l’acció seleccionada.')
    }
    const existing = state.marks.find(item => item.studentId === studentId && item.criterionId === criterionId)
    const mark = buildActionNoteMark({ existing, studentId, criterionId, action, ...note,
      updatedAt: new Date().toISOString(), createId })
    if (!mark) return
    setWithEditHistory(set, get, current => ({ marks: existing
      ? current.marks.map(item => item.id === existing.id ? mark : item)
      : [...current.marks, mark] }))
    await persistCollections(set, get, ['marks'], { throwOnError: true })
  },

  updateMark: async (studentId, criterionId, value) => {
    if (get().criteria.find(item => item.id === criterionId)?.selectedActionIds?.length) {
      throw new Error('Aquest criteri es calcula amb la nota mínima de les accions. Qualifica les accions individualment.')
    }
    setWithEditHistory(set, get, (state) => {
      const existing = state.marks.find(
        (mark) => mark.studentId === studentId && mark.criterionId === criterionId,
      )
      const marks = value || existing?.actionGrades || Object.keys(existing?.actionNotes || {}).length
        ? existing
          ? state.marks.map((mark) => (mark.id === existing.id ? { ...mark, value, ...(mark.actionGrades ? { gradingMode: 'criterion' } : {}) } : mark))
          : [...state.marks, { id: createId('mark'), studentId, criterionId, value }]
        : state.marks.filter((mark) => mark.id !== existing?.id)
      return { marks }
    })
    await persistCollections(set, get, ['marks'])
  },

  updateCompetencyNote: async ({ classId, studentId, competencyName, competencyKind = 'specific', text }) => {
    if (!classId || !studentId || !competencyName) return
    const trimmedText = String(text || '').trim()
    setWithEditHistory(set, get, (state) => {
      const existing = state.marks.find((mark) =>
        mark.type === 'competency-note' && mark.classId === classId &&
        mark.studentId === studentId && mark.competencyName === competencyName &&
        mark.competencyKind === competencyKind,
      )
      if (existing?.text === trimmedText || (!existing && !trimmedText)) return {}
      return {
        marks: trimmedText
          ? existing
            ? state.marks.map((mark) => mark.id === existing.id ? { ...mark, text: trimmedText } : mark)
            : [...state.marks, { id: createId('note'), type: 'competency-note', classId,
              studentId, competencyName, competencyKind, text: trimmedText }]
          : state.marks.filter((mark) => mark.id !== existing?.id),
      }
    })
    await persistCollections(set, get, ['marks'], { throwOnError: true })
  },

  updateMarksBulk: async (updates) => {
    if (updates.length === 0) return
    const automaticIds = new Set(get().criteria.filter(item => item.selectedActionIds?.length).map(item => item.id))
    if (updates.some(update => automaticIds.has(update.criterionId))) {
      throw new Error('No es poden importar notes de criteri que es calculen a partir de les accions.')
    }

    setWithEditHistory(set, get, (state) => {
      const updateMap = new Map(updates.map((update) => [`${update.studentId}_${update.criterionId}`, update.value]))
      const touchedKeys = new Set(updateMap.keys())
      const previousMarks = new Map(state.marks.map(mark => [`${mark.studentId}_${mark.criterionId}`, mark]))
      const marks = state.marks
        .filter((mark) => !touchedKeys.has(`${mark.studentId}_${mark.criterionId}`))
        .concat(
          updates.flatMap(update => {
            const previous = previousMarks.get(`${update.studentId}_${update.criterionId}`)
            const actionNotes = previous?.actionNotes
            if (!update.value && !Object.keys(actionNotes || {}).length) return []
            return [{
              id: previous?.id || createId('mark'),
              studentId: update.studentId,
              criterionId: update.criterionId,
              value: update.value,
              ...(actionNotes ? { actionNotes } : {}),
            }]
          }),
        )

      return { marks }
    })
    await persistCollections(set, get, ['marks'])
  },

  toggleCompetencyModification: async (studentId, competencyId) => {
    if (!studentId || !competencyId) return

    setWithEditHistory(set, get, (state) => {
      const existing = state.marks.find(
        (mark) =>
          mark.type === 'competency-modification' &&
          mark.studentId === studentId &&
          mark.competencyId === competencyId,
      )

      return {
        marks: existing
          ? state.marks.filter((mark) => mark.id !== existing.id)
          : [
              ...state.marks,
              {
                id: createId('mod'),
                studentId,
                competencyId,
                type: 'competency-modification',
                value: 'modified',
              },
            ],
      }
    })
    await persistCollections(set, get, ['marks'])
  },

  setCompetencyModification: async (studentId, competencyId, modified) => {
    if (!studentId || !competencyId) return

    setWithEditHistory(set, get, (state) => {
      const existing = state.marks.find(
        (mark) =>
          mark.type === 'competency-modification' &&
          mark.studentId === studentId &&
          mark.competencyId === competencyId,
      )

      if (modified && existing) return {}
      if (!modified && !existing) return {}

      return {
        marks: modified
          ? [
              ...state.marks,
              {
                id: createId('mod'),
                studentId,
                competencyId,
                type: 'competency-modification',
                value: 'modified',
              },
            ]
          : state.marks.filter((mark) => mark.id !== existing.id),
      }
    })
    await persistCollections(set, get, ['marks'])
  },

  updateTutorialMark: async ({ classId, studentId, subject, competencyKey, criterionKey, value }) => {
    const targetKey = competencyKey || criterionKey
    if (!classId || !studentId || !subject || !targetKey) return
    const state = get()
    const existingMark = state.tutorialMarks.find(
      (mark) =>
        mark.classId === classId &&
        mark.studentId === studentId &&
        mark.subject === subject &&
        (mark.competencyKey === targetKey || (!competencyKey && mark.criterionKey === targetKey)),
    )
    if (!value && existingMark) {
      await tombstoneSharedRowIfNeeded(state, 'tutorialMarks', existingMark)
    }

    setWithEditHistory(set, get, (state) => {
      const existing = state.tutorialMarks.find(
        (mark) =>
          mark.classId === classId &&
          mark.studentId === studentId &&
          mark.subject === subject &&
          (mark.competencyKey === targetKey || (!competencyKey && mark.criterionKey === targetKey)),
      )
      const cleanValue = value || ''
      const tutorialMarks = cleanValue
        ? existing
          ? state.tutorialMarks.map((mark) =>
              mark.id === existing.id
                ? {
                    ...mark,
                    ...(getTutorialBalanceGrades(mark) ? { standardGrade: null, progressGrade: null, modified: false } : {}),
                    competencyKey: competencyKey || mark.competencyKey,
                    criterionKey: criterionKey || mark.criterionKey,
                    value: cleanValue,
                    updatedAt: new Date().toISOString(),
                  }
                : mark,
            )
          : [
              ...state.tutorialMarks,
              {
                id: createId('tmark'),
                classId,
                studentId,
                subject,
                competencyKey: competencyKey || null,
                criterionKey: criterionKey || null,
                value: cleanValue,
                updatedAt: new Date().toISOString(),
              },
            ]
        : state.tutorialMarks.filter((mark) => mark.id !== existing?.id)

      return {
        tutorialMarks,
        ...(getTutorialBalanceGrades(existing) ? { students: state.students.map(student => student.id === studentId
          ? { ...student, tutorialModifiedCompetencies: (student.tutorialModifiedCompetencies || []).filter(key => key !== targetKey), updatedAt: new Date().toISOString() }
          : student) } : {}),
      }
    })
    await persistCollections(set, get, getTutorialBalanceGrades(existingMark) ? ['tutorialMarks', 'students'] : ['tutorialMarks'])
  },

  importTutorialMarks: async (updates) => {
    const cleanUpdates = updates
      .map((update) => ({
        classId: update.classId,
        source: update.source || null,
        studentId: update.studentId,
        subject: update.subject,
        competencyKey: update.competencyKey,
        modified: Boolean(update.modified),
        value: update.value || '',
        ...((update.standardGrade || update.progressGrade) ? resolveBalanceGrades(update.standardGrade, update.progressGrade) : {}),
      }))
      .filter((update) => update.classId && update.studentId && update.subject && update.competencyKey)
    if (cleanUpdates.length === 0) return

    setWithEditHistory(set, get, (state) => {
      const updateMap = new Map(
        cleanUpdates.map((update) => [
          `${update.classId}_${update.studentId}_${update.subject}_${update.competencyKey}`,
          update,
        ]),
      )
      const touchedKeys = new Set(updateMap.keys())
      const untouchedMarks = state.tutorialMarks.filter(
        (mark) => !touchedKeys.has(`${mark.classId}_${mark.studentId}_${mark.subject}_${mark.competencyKey}`),
      )
      const now = new Date().toISOString()
      const tutorialMarks = [
        ...untouchedMarks,
        ...cleanUpdates
          .filter((update) => update.value)
          .map((update) => ({
            id: createId('tmark'),
            classId: update.classId,
            studentId: update.studentId,
            subject: update.subject,
            competencyKey: update.competencyKey,
            criterionKey: null,
            source: update.source || null,
            modified: Boolean(update.modified),
            ...(getTutorialBalanceGrades(update) ? { standardGrade: update.standardGrade, progressGrade: update.progressGrade } : {}),
            value: update.value,
            updatedAt: now,
          })),
      ]

      const pairedUpdates = cleanUpdates.filter(getTutorialBalanceGrades)
      if (!pairedUpdates.length) return { tutorialMarks }
      const students = state.students.map(student => {
        const updates = pairedUpdates.filter(update => update.studentId === student.id)
        if (!updates.length) return student
        const modified = new Set(student.tutorialModifiedCompetencies || [])
        updates.forEach(update => update.modified ? modified.add(update.competencyKey) : modified.delete(update.competencyKey))
        return { ...student, tutorialModifiedCompetencies: [...modified], updatedAt: now }
      })
      return { tutorialMarks, students }
    })
    await persistCollections(set, get, cleanUpdates.some(getTutorialBalanceGrades) ? ['tutorialMarks', 'students'] : ['tutorialMarks'], { throwOnError: true })
  },

  createTeacherGradePackage: (classId = get().ui.activeClassId) =>
    buildTeacherGradePackage({
      classId,
      sender: getTeacherSender(get()),
      state: get(),
    }),

  previewTeacherGradePackage: (packageData, classId = get().ui.activeClassId, manualMatches = {}) =>
    previewTeacherGradePackage({
      manualMatches,
      packageData,
      targetStudents: getTutoringRosterStudents(get(), classId),
    }),

  importTeacherGradePackage: async (packageData, classId = get().ui.activeClassId, manualMatches = {}) => {
    const state = get()
    const targetStudents = getTutoringRosterStudents(state, classId)
    const preview = previewTeacherGradePackage({ manualMatches, packageData, targetStudents })
    const updates = getTutorialMarkUpdatesFromTeacherPackage({
      manualMatches,
      packageData,
      targetClassId: classId,
      targetStudents,
    })
    if (updates.length === 0) {
      throw new Error(
        'Aquest paquet no té cap nota importable per a aquesta tutoria. Revisa coincidències d’alumnes i notes incloses.',
      )
    }

    await get().importTutorialMarks(updates)

    return {
      ...preview.summary,
      importedGrades: updates.length,
      sourceClassName: preview.packageData.source?.className || '',
      subject: preview.packageData.source?.subject || '',
    }
  },

  sendTeacherGradePackageToTutor: async ({ classId = get().ui.activeClassId, recipientEmail }) => {
    const state = get()
    if (!state.cloud.user) throw new Error('Cal iniciar sessió amb Google abans d’enviar el paquet al núvol.')

    set((current) => ({
      cloud: { ...current.cloud, teacherPackagesError: '', teacherPackagesStatus: 'sending' },
    }))

    try {
      const packageData = get().createTeacherGradePackage(classId)
      const sentPackage = await sendTeacherGradePackage({
        packageData,
        recipientEmail,
        user: state.cloud.user,
      })

      set((current) => ({
        cloud: {
          ...current.cloud,
          teacherPackagesError: '',
          teacherPackagesStatus: 'sent',
        },
      }))
      get().loadSentTeacherGradePackages()

      return sentPackage
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          teacherPackagesError: error.message || 'No s’ha pogut enviar el paquet de notes.',
          teacherPackagesStatus: 'error',
        },
      }))
      throw error
    }
  },

  loadReceivedTeacherGradePackages: async () => {
    const state = get()
    if (!state.cloud.user?.email) return []

    set((current) => ({
      cloud: { ...current.cloud, teacherPackagesError: '', teacherPackagesStatus: 'loading' },
    }))

    try {
      const teacherPackages = await listReceivedTeacherGradePackages(state.cloud.user.email, 20)
      set((current) => ({
        cloud: {
          ...current.cloud,
          teacherPackages,
          teacherPackagesError: '',
          teacherPackagesStatus: 'loaded',
        },
      }))
      return teacherPackages
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          teacherPackagesError: error.message || 'No s’han pogut carregar els paquets rebuts.',
          teacherPackagesStatus: 'error',
        },
      }))
      return []
    }
  },

  loadSentTeacherGradePackages: async () => {
    const state = get()
    if (!state.cloud.user?.uid) return []

    set((current) => ({
      cloud: { ...current.cloud, teacherPackagesError: '', teacherPackagesStatus: 'loading' },
    }))

    try {
      const sentTeacherPackages = await listSentTeacherGradePackages(state.cloud.user.uid, 20)
      set((current) => ({
        cloud: {
          ...current.cloud,
          sentTeacherPackages,
          teacherPackagesError: '',
          teacherPackagesStatus: 'loaded',
        },
      }))
      return sentTeacherPackages
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          teacherPackagesError: error.message || 'No s’han pogut carregar els paquets enviats.',
          teacherPackagesStatus: 'error',
        },
      }))
      return []
    }
  },

  importReceivedTeacherGradePackage: async ({ classId = get().ui.activeClassId, manualMatches = {}, packageId }) => {
    const state = get()
    if (!state.cloud.user?.email) throw new Error('Cal iniciar sessió amb Google abans d’importar paquets rebuts.')
    const receivedPackage = state.cloud.teacherPackages.find((packageItem) => packageItem.id === packageId)
    if (!receivedPackage?.packageData) throw new Error('No s’ha trobat aquest paquet rebut.')

    const result = await get().importTeacherGradePackage(receivedPackage.packageData, classId, manualMatches)
    await markTeacherGradePackageImported({ packageId, userEmail: state.cloud.user.email })
    await get().loadReceivedTeacherGradePackages()

    return result
  },

  loadSharedTutoringSpaces: async () => {
    const state = get()
    if (!state.cloud.user?.email) return []

    set((current) => ({
      cloud: { ...current.cloud, sharedTutoringError: '', sharedTutoringStatus: 'loading' },
    }))

    try {
      const sharedTutoringSpaces = await listTutoringSpacesForUser(state.cloud.user.email, 20)
      const spacesById = new Map(sharedTutoringSpaces.map((space) => [space.id, space]))
      set((current) => ({
        classes: current.classes.map((classItem) => {
          const space = spacesById.get(classItem.sharedTutoringSpaceId)
          return space
            ? {
                ...classItem,
                sharedTutoringMemberEmails: space.memberEmails || [],
                sharedTutoringMemberUids: space.memberUids || [],
              }
            : classItem
        }),
        cloud: {
          ...current.cloud,
          sharedTutoringError: '',
          sharedTutoringSpaces,
          sharedTutoringStatus: 'loaded',
        },
      }))
      await saveCollections({ classes: get().classes }, ['classes'])
      await Promise.all(
        get().classes.map((classItem) => {
          const space = spacesById.get(classItem.sharedTutoringSpaceId)
          return space
            ? syncOwnedSurveyMembersForSpace(get(), classItem, space).catch((error) => {
                console.warn('No s’han pogut actualitzar els membres dels formularis tutorials.', error)
              })
            : null
        }),
      )
      await loadCachedTutoringCoordination(set, get)
      ensureTutoringCoordinationOnlineListener(set, get)
      await flushTutoringCoordinationOutbox(set, get)
      return sharedTutoringSpaces
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError: error.message || 'No s’han pogut carregar les tutories compartides.',
          sharedTutoringStatus: 'error',
        },
      }))
      return []
    }
  },

  activateTutoringCoordination: async (spaceId) => {
    await startTutoringCoordinationSubscriptions(set, get, spaceId)
  },

  deactivateTutoringCoordination: (spaceId = '') => {
    const stopped = stopTutoringCoordinationSubscriptions(spaceId)
    if (!stopped) return
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationStatus: current.cloud.tutoringCoordinationPendingCount > 0 ? 'pending' : 'cached',
      },
    }))
  },

  addTutoringCoordinationItem: async ({
    assigneeUid = 'all',
    classId = get().ui.activeClassId,
    dueAt = '',
    kind = 'message',
    studentId = '',
    text = '',
  }) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    const cleanText = String(text || '').trim()
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió per escriure al cotutor.')
    if (!classItem?.sharedTutoringSpaceId) throw new Error('Primer cal compartir aquesta tutoria amb el cotutor.')
    if (!cleanText) throw new Error('Escriu el missatge o recordatori.')
    const createdAt = new Date().toISOString()
    const item = {
      assigneeUid: kind === 'reminder' ? assigneeUid || 'all' : '',
      authorEmail: user.email,
      authorName: user.displayName || user.email.split('@')[0],
      authorUid: user.uid,
      completedAt: '',
      completedByEmail: '',
      completedByUid: '',
      createdAt,
      deletedAt: '',
      deletedByUid: '',
      dueAt: kind === 'reminder' ? dueAt || '' : '',
      id: createId('coord').replaceAll('/', '_'),
      kind: ['reminder', 'urgent'].includes(kind) ? kind : 'message',
      spaceId: classItem.sharedTutoringSpaceId,
      status: kind === 'reminder' ? 'open' : 'sent',
      studentId: studentId || '',
      syncStatus: 'pending',
      text: cleanText,
      updatedAt: createdAt,
    }
    const operation = {
      createdAt,
      id: `coord-item:${user.uid}:${item.spaceId}:${item.id}`,
      item,
      revision: createdAt,
      spaceId: item.spaceId,
      type: 'item',
    }
    await queueTutoringCoordinationOperation(user.uid, operation)
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationItems: [
          ...current.cloud.tutoringCoordinationItems.filter(
            (currentItem) => currentItem.id !== item.id || currentItem.spaceId !== item.spaceId,
          ),
          item,
        ],
        tutoringCoordinationPendingCount: current.cloud.tutoringCoordinationPendingCount + 1,
        tutoringCoordinationStatus: 'pending',
      },
    }))
    await flushTutoringCoordinationOutbox(set, get)
    return item
  },

  setTutoringCoordinationReminderCompleted: async (itemId, completed) => {
    const state = get()
    const user = state.cloud.user
    const currentItem = state.cloud.tutoringCoordinationItems.find((item) => item.id === itemId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió per actualitzar el recordatori.')
    if (!currentItem || currentItem.kind !== 'reminder') return
    if (currentItem.syncStatus === 'pending') throw new Error('Espera que el recordatori s’hagi enviat.')
    const updatedAt = new Date().toISOString()
    const item = {
      ...currentItem,
      completedAt: completed ? updatedAt : '',
      completedByEmail: completed ? user.email : '',
      completedByUid: completed ? user.uid : '',
      status: completed ? 'completed' : 'open',
      syncStatus: 'pending',
      updatedAt,
    }
    const operation = {
      createdAt: updatedAt,
      id: `coord-item:${user.uid}:${item.spaceId}:${item.id}`,
      item,
      revision: updatedAt,
      spaceId: item.spaceId,
      type: 'item',
    }
    await queueTutoringCoordinationOperation(user.uid, operation)
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationItems: current.cloud.tutoringCoordinationItems.map((currentItem) =>
          currentItem.id === item.id && currentItem.spaceId === item.spaceId ? item : currentItem,
        ),
        tutoringCoordinationStatus: 'pending',
      },
    }))
    await flushTutoringCoordinationOutbox(set, get)
  },

  acknowledgeTutoringCoordinationReminder: async (itemId, stage) => {
    const state = get()
    const user = state.cloud.user
    const currentItem = state.cloud.tutoringCoordinationItems.find((item) => item.id === itemId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió per acceptar el recordatori.')
    if (!currentItem || currentItem.kind !== 'reminder' || currentItem.status !== 'open') return
    const acknowledgementKey = getTutoringReminderAcknowledgementKey(currentItem, stage)
    if (!acknowledgementKey) throw new Error('No s’ha pogut identificar aquest avís.')

    const currentMemberState = state.cloud.tutoringCoordinationMemberStates.find(
      (item) => item.spaceId === currentItem.spaceId && item.uid === user.uid,
    )
    if (currentMemberState?.reminderAcknowledgements?.[acknowledgementKey]) return

    const updatedAt = new Date().toISOString()
    const recentAcknowledgements = Object.fromEntries(
      Object.entries(currentMemberState?.reminderAcknowledgements || {})
        .sort(([, first], [, second]) => String(second).localeCompare(String(first)))
        .slice(0, 399),
    )
    const memberState = {
      email: user.email,
      lastReadAt: currentMemberState?.lastReadAt || '',
      reminderAcknowledgements: {
        ...recentAcknowledgements,
        [acknowledgementKey]: updatedAt,
      },
      spaceId: currentItem.spaceId,
      uid: user.uid,
      updatedAt,
    }
    const operation = {
      createdAt: updatedAt,
      id: `coord-reminder-ack:${user.uid}:${currentItem.spaceId}:${acknowledgementKey}`,
      revision: updatedAt,
      spaceId: currentItem.spaceId,
      state: memberState,
      type: 'memberState',
    }
    await queueTutoringCoordinationOperation(user.uid, operation)
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationMemberStates: [
          ...current.cloud.tutoringCoordinationMemberStates.filter(
            (item) => item.spaceId !== memberState.spaceId || item.uid !== user.uid,
          ),
          memberState,
        ],
        tutoringCoordinationStatus: 'pending',
      },
    }))
    await flushTutoringCoordinationOutbox(set, get)
  },

  editTutoringCoordinationItem: async (itemId, { studentId = '', text = '', dueAt } = {}) => {
    const state = get()
    const user = state.cloud.user
    const currentItem = state.cloud.tutoringCoordinationItems.find((item) => item.id === itemId)
    const cleanText = String(text || '').trim()
    if (!user?.uid) throw new Error('Cal iniciar sessió per editar el missatge.')
    if (!currentItem) return
    if (currentItem.deletedAt) throw new Error('Aquest missatge ja està eliminat.')
    if (currentItem.syncStatus === 'pending') throw new Error('Espera que el missatge s’hagi enviat.')
    if (!cleanText) throw new Error('El missatge no pot quedar buit.')
    if (cleanText.length > 1600) throw new Error('El missatge no pot superar els 1.600 caràcters.')
    if (dueAt !== undefined && (currentItem.kind !== 'reminder' || currentItem.status !== 'open'
      || !dueAt || Number.isNaN(new Date(dueAt).getTime()))) {
      throw new Error('Revisa la data i l’hora del recordatori pendent.')
    }
    if (cleanText === currentItem.text && (studentId || '') === (currentItem.studentId || '')
      && (dueAt === undefined || dueAt === currentItem.dueAt)) return currentItem

    const updatedAt = new Date().toISOString()
    const item = {
      ...currentItem,
      studentId: studentId || '',
      ...(dueAt !== undefined ? { dueAt: new Date(dueAt).toISOString() } : {}),
      syncStatus: 'pending',
      text: cleanText,
      updatedAt,
    }
    const operation = {
      createdAt: updatedAt,
      id: `coord-item:${user.uid}:${item.spaceId}:${item.id}`,
      item,
      revision: updatedAt,
      spaceId: item.spaceId,
      type: 'item',
    }
    await queueTutoringCoordinationOperation(user.uid, operation)
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationItems: current.cloud.tutoringCoordinationItems.map((currentItem) =>
          currentItem.id === item.id && currentItem.spaceId === item.spaceId ? item : currentItem,
        ),
        tutoringCoordinationStatus: 'pending',
      },
    }))
    await flushTutoringCoordinationOutbox(set, get)
    return item
  },

  sendTutoringCoordinationItemToTracking: async (itemId, classId = get().ui.activeClassId) => {
    const state = get()
    const user = state.cloud.user
    const currentItem = state.cloud.tutoringCoordinationItems.find((item) => item.id === itemId)
    const classItem = state.classes.find((item) => item.id === classId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió per desar-ho al seguiment tutorial.')
    if (!currentItem || currentItem.deletedAt) throw new Error('Aquest missatge ja no està disponible.')
    if (!currentItem.studentId) throw new Error('Cal relacionar el missatge amb un alumne.')
    if (!classItem || classItem.sharedTutoringSpaceId !== currentItem.spaceId) {
      throw new Error('El missatge no correspon a aquesta tutoria.')
    }
    const studentBelongsToClass = state.students.some(
      (student) => student.id === currentItem.studentId && student.classId === classId,
    )
    if (!studentBelongsToClass) throw new Error('L’alumne relacionat no pertany a aquesta tutoria.')
    if (isCoordinationItemInTutorialRecords(currentItem.id, state.tutorialRecords)) {
      return { created: false }
    }

    const record = buildTutorialRecordFromCoordinationItem({
      classId,
      importedByEmail: user.email,
      importedByUid: user.uid,
      item: currentItem,
    })
    if (!record) throw new Error('No s’ha pogut preparar el registre tutorial.')
    set((current) => ({ tutorialRecords: [...current.tutorialRecords, record] }))
    await persistCollections(set, get, ['tutorialRecords'])
    return { created: true, record }
  },

  deleteTutoringCoordinationItem: async (itemId) => {
    const state = get()
    const user = state.cloud.user
    const currentItem = state.cloud.tutoringCoordinationItems.find((item) => item.id === itemId)
    if (!user?.uid) throw new Error('Cal iniciar sessió per eliminar el missatge.')
    if (!currentItem) return
    if (currentItem.authorUid !== user.uid) throw new Error('Només pots eliminar els missatges que has escrit tu.')
    if (currentItem.syncStatus === 'pending') throw new Error('Espera que el missatge s’hagi enviat.')
    const updatedAt = new Date().toISOString()
    const item = {
      ...currentItem,
      assigneeUid: '',
      deletedAt: updatedAt,
      deletedByUid: user.uid,
      dueAt: '',
      studentId: '',
      syncStatus: 'pending',
      text: 'Missatge suprimit',
      updatedAt,
    }
    const operation = {
      createdAt: updatedAt,
      id: `coord-item:${user.uid}:${item.spaceId}:${item.id}`,
      item,
      revision: updatedAt,
      spaceId: item.spaceId,
      type: 'item',
    }
    await queueTutoringCoordinationOperation(user.uid, operation)
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationItems: current.cloud.tutoringCoordinationItems.map((currentItem) =>
          currentItem.id === item.id && currentItem.spaceId === item.spaceId ? item : currentItem,
        ),
        tutoringCoordinationStatus: 'pending',
      },
    }))
    await flushTutoringCoordinationOutbox(set, get)
  },

  markTutoringCoordinationRead: async (spaceId) => {
    const state = get()
    const user = state.cloud.user
    if (!spaceId || !user?.uid || !user?.email) return
    const latestCreatedAt = state.cloud.tutoringCoordinationItems
      .filter((item) => item.spaceId === spaceId)
      .reduce((latest, item) => (String(item.createdAt || '') > latest ? String(item.createdAt) : latest), '')
    if (!latestCreatedAt) return
    const currentReadState = state.cloud.tutoringCoordinationMemberStates.find(
      (item) => item.spaceId === spaceId && item.uid === user.uid,
    )
    if (String(currentReadState?.lastReadAt || '') >= latestCreatedAt) return
    const updatedAt = new Date().toISOString()
    const readState = {
      email: user.email,
      lastReadAt: latestCreatedAt,
      reminderAcknowledgements: currentReadState?.reminderAcknowledgements || {},
      spaceId,
      uid: user.uid,
      updatedAt,
    }
    const operation = {
      createdAt: updatedAt,
      id: `coord-read:${user.uid}:${spaceId}`,
      revision: updatedAt,
      spaceId,
      state: readState,
      type: 'memberState',
    }
    await queueTutoringCoordinationOperation(user.uid, operation)
    set((current) => ({
      cloud: {
        ...current.cloud,
        tutoringCoordinationMemberStates: [
          ...current.cloud.tutoringCoordinationMemberStates.filter(
            (item) => item.spaceId !== spaceId || item.uid !== user.uid,
          ),
          readState,
        ],
      },
    }))
    await flushTutoringCoordinationOutbox(set, get)
  },

  retryTutoringCoordinationSync: async () => flushTutoringCoordinationOutbox(set, get),

  loadSharedTutoringInvitations: async () => {
    const state = get()
    if (!state.cloud.user?.email) return { received: [], sentUpdates: [] }

    set((current) => ({
      cloud: {
        ...current.cloud,
        sharedTutoringInvitationError: '',
        sharedTutoringInvitationStatus: 'loading',
      },
    }))

    try {
      const [received, sentUpdates] = await Promise.all([
        listReceivedTutoringInvitations(state.cloud.user.email, 20),
        listSentTutoringInvitationUpdates(state.cloud.user.uid, 20),
      ])
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringInvitationError: '',
          sharedTutoringInvitations: received,
          sharedTutoringInvitationStatus: 'loaded',
          sharedTutoringInvitationUpdates: sentUpdates,
        },
      }))
      return { received, sentUpdates }
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringInvitationError:
            error.message || 'No s’han pogut carregar les invitacions de cotutoria.',
          sharedTutoringInvitationStatus: 'error',
        },
      }))
      return { received: [], sentUpdates: [] }
    }
  },

  shareTutoringClass: async ({ classId = get().ui.activeClassId, recipientEmail }) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió amb Google abans de compartir una tutoria.')
    if (!classItem) throw new Error('No s’ha trobat aquesta classe.')
    if (!classItem.isTutoringGroup && classItem.subject !== 'Tutoria') {
      throw new Error('Abans de compartir-la, marca aquesta classe com a tutoria.')
    }

    const cleanRecipientEmail = normalizeEmail(recipientEmail)
    if (!cleanRecipientEmail || !cleanRecipientEmail.includes('@')) {
      throw new Error('Cal indicar un correu complet del cotutor.')
    }

    const isNewSharedTutoringSpace = !classItem.sharedTutoringSpaceId
    const spaceId = classItem.sharedTutoringSpaceId || createId('tutoring_space')
    const memberEmails = Array.from(
      new Set(
        [user.email, ...(classItem.sharedTutoringMemberEmails || [])]
          .map(normalizeEmail)
          .filter(Boolean),
      ),
    )

    set((current) => ({
      cloud: { ...current.cloud, sharedTutoringError: '', sharedTutoringStatus: 'saving' },
    }))

    try {
      const space = await saveTutoringSpace({
        changeCollections: [...SHARED_TUTORING_COLLECTIONS],
        classItem: { ...classItem, sharedTutoringSpaceId: spaceId },
        dataset: getSharedTutoringDatasetForClass(state, classId),
        memberEmails,
        spaceId,
        skipExistingRead: isNewSharedTutoringSpace,
        user,
      })
      const invitation = await sendTutoringInvitation({
        classItem: { ...classItem, sharedTutoringSpaceId: spaceId },
        recipientEmail: cleanRecipientEmail,
        spaceId,
        user,
      })

      set((current) => ({
        classes: current.classes.map((item) =>
          item.id === classId
            ? {
                ...item,
                isTutoringGroup: true,
                sharedTutoringMemberEmails: space.memberEmails || memberEmails,
                sharedTutoringMemberUids: space.memberUids || [user.uid],
                sharedTutoringSpaceId: space.id || spaceId,
                tutorialLinkedClassId: item.tutorialLinkedClassId || item.id,
              }
            : item,
        ),
        cloud: {
          ...current.cloud,
          sharedTutoringError:
            space.sharedConflictSummary?.count > 0
              ? `S’han conservat ${space.sharedConflictSummary.count} canvis remots recents. Sincronitza la tutoria abans de continuar editant.`
              : '',
          sharedTutoringStatus: space.sharedConflictSummary?.count > 0 ? 'conflict' : 'saved',
        },
      }))
      await persistCollections(set, get, ['classes'], { syncSharedTutoring: false })
      await syncOwnedSurveyMembersForSpace(get(), get().classes.find((item) => item.id === classId), space)
      await get().loadSharedTutoringSpaces()
      await get().loadSharedTutoringInvitations()
      return { ...space, invitation, invitationSentTo: cleanRecipientEmail }
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError: error.message || 'No s’ha pogut compartir aquesta tutoria.',
          sharedTutoringStatus: 'error',
        },
      }))
      throw error
    }
  },

  acceptSharedTutoringInvitation: async (spaceId) => {
    const state = get()
    const user = state.cloud.user
    if (!user?.uid || !user?.email) {
      throw new Error('Cal iniciar sessió amb Google abans d’acceptar una cotutoria.')
    }
    const invitation = state.cloud.sharedTutoringInvitations.find((item) => item.spaceId === spaceId || item.id === spaceId)
    if (!invitation) throw new Error('No s’ha trobat aquesta invitació de cotutoria.')

    set((current) => ({
      cloud: {
        ...current.cloud,
        sharedTutoringInvitationError: '',
        sharedTutoringInvitationStatus: 'saving',
      },
    }))

    try {
      const targetSpaceId = invitation.spaceId || invitation.id
      const invitationClassName = invitation.className || ''
      const initialTarget = findSharedTutoringClassTarget({
        className: invitationClassName,
        classes: get().classes,
        spaceId: targetSpaceId,
      })
      let confirmedClassId = ''

      if (initialTarget.needsConfirmation && initialTarget.classItem) {
        const shouldUseExistingClass = window.confirm(
          [
            `Ja tens una classe anomenada “${initialTarget.classItem.name}”.`,
            '',
            'Vols assignar aquesta tutoria compartida a aquesta classe existent?',
            '',
            'Si acceptes, es conservaran els alumnes, notes i dades que ja hi tens.',
            'Si cancel·les, AvaluaPro crearà una classe nova per a aquesta cotutoria.',
          ].join('\n'),
        )
        if (shouldUseExistingClass) confirmedClassId = initialTarget.classItem.id
      }

      const space = await respondTutoringInvitation({
        recipientEmail: user.email,
        spaceId: targetSpaceId,
        status: 'accepted',
        user,
      })
      const confirmedSpaceId = space.id || targetSpaceId
      const spaceClassName = space.className || invitation.className || ''
      let targetClass = confirmedClassId
        ? get().classes.find((classItem) => classItem.id === confirmedClassId)
        : get().classes.find((classItem) => classItem.sharedTutoringSpaceId === confirmedSpaceId)

      if (
        !targetClass &&
        !initialTarget.needsConfirmation &&
        spaceClassName &&
        normalizeName(spaceClassName) !== normalizeName(invitationClassName)
      ) {
        const lateTarget = findSharedTutoringClassTarget({
          className: spaceClassName,
          classes: get().classes,
          spaceId: confirmedSpaceId,
        })
        if (lateTarget.needsConfirmation && lateTarget.classItem) {
          const shouldUseExistingClass = window.confirm(
            [
              `Ja tens una classe anomenada “${lateTarget.classItem.name}”.`,
              '',
              'Vols assignar aquesta tutoria compartida a aquesta classe existent?',
              '',
              'Si acceptes, es conservaran els alumnes, notes i dades que ja hi tens.',
              'Si cancel·les, AvaluaPro crearà una classe nova per a aquesta cotutoria.',
            ].join('\n'),
          )
          if (shouldUseExistingClass) targetClass = lateTarget.classItem
        }
      }

      let nextClassId = targetClass?.id
      if (!nextClassId) {
        nextClassId = createId('class')
        const timeline = createCourseTimeline(nextClassId)
        const nextClass = {
          color: DEFAULT_CLASS_COLORS[get().classes.length % DEFAULT_CLASS_COLORS.length],
          halfGroups: DEFAULT_HALF_GROUPS,
          id: nextClassId,
          isTutoringGroup: true,
          name: spaceClassName || 'Tutoria compartida',
          order: getNextClassOrder(get().classes),
          sharedTutoringMemberEmails: space.memberEmails || [user.email],
          sharedTutoringMemberUids: space.memberUids || [user.uid],
          sharedTutoringSpaceId: confirmedSpaceId,
          subject: 'Tutoria',
          tutorialLinkedClassId: nextClassId,
          utModelReady: true,
        }
        set((current) => ({
          classes: [...current.classes, nextClass],
          semesters: [...current.semesters, ...timeline.semesters],
          uts: [...current.uts, ...timeline.uts],
        }))
        await persistCollections(set, get, ['classes', 'semesters', 'uts'], {
          syncSharedTutoring: false,
        })
      }

      await get().linkClassToSharedTutoringSpace({ classId: nextClassId, spaceId: confirmedSpaceId })
      await get().setActiveClass(nextClassId)
      get().setActiveMode('tutoring')
      await get().loadSharedTutoringInvitations()
      return space
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringInvitationError:
            error.message || 'No s’ha pogut acceptar aquesta invitació de cotutoria.',
          sharedTutoringInvitationStatus: 'error',
        },
      }))
      throw error
    }
  },

  rejectSharedTutoringInvitation: async (spaceId) => {
    const state = get()
    const user = state.cloud.user
    if (!user?.uid || !user?.email) {
      throw new Error('Cal iniciar sessió amb Google abans de rebutjar una cotutoria.')
    }
    const invitation = state.cloud.sharedTutoringInvitations.find((item) => item.spaceId === spaceId || item.id === spaceId)
    if (!invitation) throw new Error('No s’ha trobat aquesta invitació de cotutoria.')

    await respondTutoringInvitation({
      recipientEmail: user.email,
      spaceId: invitation.spaceId || invitation.id,
      status: 'rejected',
      user,
    })
    await get().loadSharedTutoringInvitations()
  },

  acknowledgeSharedTutoringInvitationUpdate: async (spaceId) => {
    const state = get()
    const user = state.cloud.user
    const update = state.cloud.sharedTutoringInvitationUpdates.find((item) => item.spaceId === spaceId || item.id === spaceId)
    if (!update || !user?.uid) return

    await acknowledgeTutoringInvitationUpdate({
      recipientEmail: update.recipientEmailLower,
      spaceId: update.spaceId || update.id,
      user,
    })
    set((current) => ({
      cloud: {
        ...current.cloud,
        sharedTutoringInvitationUpdates: current.cloud.sharedTutoringInvitationUpdates.filter(
          (item) => (item.spaceId || item.id) !== (update.spaceId || update.id),
        ),
      },
    }))
  },

  removeSharedTutoringMember: async ({ classId = get().ui.activeClassId, memberEmail }) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió amb Google abans de retirar un cotutor.')
    if (!classItem?.sharedTutoringSpaceId) throw new Error('Aquesta classe no té cap cotutoria compartida.')

    set((current) => ({
      cloud: { ...current.cloud, sharedTutoringError: '', sharedTutoringStatus: 'saving' },
    }))

    try {
      const space = await removeTutoringSpaceMember({
        memberEmail,
        spaceId: classItem.sharedTutoringSpaceId,
        user,
      })
      set((current) => ({
        classes: current.classes.map((item) =>
          item.id === classId
            ? {
                ...item,
                sharedTutoringMemberEmails: space.memberEmails || [],
                sharedTutoringMemberUids: space.memberUids || [],
              }
            : item,
        ),
        cloud: {
          ...current.cloud,
          sharedTutoringError: '',
          sharedTutoringSpaces: current.cloud.sharedTutoringSpaces.map((item) =>
            item.id === space.id ? space : item,
          ),
          sharedTutoringStatus: 'saved',
        },
      }))
      await syncOwnedSurveyMembersForSpace(get(), get().classes.find((item) => item.id === classId), space)
      await persistCollections(set, get, ['classes'], { syncSharedTutoring: false })
      await get().loadSharedTutoringSpaces()
      return space
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError: error.message || 'No s’ha pogut retirar aquest cotutor.',
          sharedTutoringStatus: 'error',
        },
      }))
      throw error
    }
  },

  leaveSharedTutoringSpace: async (classId = get().ui.activeClassId) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió amb Google abans d’abandonar una cotutoria.')
    if (!classItem?.sharedTutoringSpaceId) throw new Error('Aquesta classe no té cap cotutoria compartida.')

    set((current) => ({
      cloud: { ...current.cloud, sharedTutoringError: '', sharedTutoringStatus: 'saving' },
    }))

    try {
      const spaceId = classItem.sharedTutoringSpaceId
      await leaveTutoringSpace({ spaceId, user })
      set((current) => ({
        classes: current.classes.map((item) =>
          item.id === classId
            ? {
                ...item,
                sharedTutoringMemberEmails: [],
                sharedTutoringMemberUids: [],
                sharedTutoringSpaceId: '',
              }
            : item,
        ),
        cloud: {
          ...current.cloud,
          sharedTutoringError: '',
          sharedTutoringSpaces: current.cloud.sharedTutoringSpaces.filter((space) => space.id !== spaceId),
          sharedTutoringStatus: 'left',
        },
      }))
      await persistCollections(set, get, ['classes'])
      await get().loadSharedTutoringSpaces()
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError: error.message || 'No s’ha pogut abandonar aquesta cotutoria.',
          sharedTutoringStatus: 'error',
        },
      }))
      throw error
    }
  },

  linkClassToSharedTutoringSpace: async ({ classId = get().ui.activeClassId, spaceId }) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    if (!user?.email) throw new Error('Cal iniciar sessió amb Google abans de vincular una tutoria compartida.')
    if (!classItem) throw new Error('No s’ha trobat aquesta classe.')
    if (!spaceId) throw new Error('No s’ha indicat cap tutoria compartida.')

    set((current) => ({
      cloud: { ...current.cloud, sharedTutoringError: '', sharedTutoringStatus: 'loading' },
    }))

    try {
      const space = await loadTutoringSpace(spaceId)
      const rosterClassId = classItem.tutorialLinkedClassId || classId
      const mappedDataset = mapSharedTutoringDatasetToClass(space.collections, classId, rosterClassId)
      const appliedChangeIds = Object.fromEntries(
        (space.changeSignals || [])
          .filter((signal) => signal.changedByUid && signal.changeId)
          .map((signal) => [signal.changedByUid, signal.changeId]),
      )

      set((current) => ({
        agendaNotes: mergeSharedRows(current.agendaNotes, mappedDataset.agendaNotes),
        classes: current.classes.map((item) =>
          item.id === classId
            ? {
                ...item,
                isTutoringGroup: true,
                sharedTutoringMemberEmails: space.memberEmails || [],
                sharedTutoringMemberUids: space.memberUids || [],
                sharedTutoringAppliedChangeIds: appliedChangeIds,
                sharedTutoringSpaceId: space.id || spaceId,
                tutorialLinkedClassId: item.tutorialLinkedClassId || item.id,
              }
            : item,
        ),
        studentAntecedents: mergeSharedRows(current.studentAntecedents, mappedDataset.studentAntecedents),
        students: mergeSharedRows(current.students, mappedDataset.students).map((student) => ({
          ...student,
          name: formatStudentNameForDisplay(student.name),
        })),
        tutorialGroupSets: mergeSharedRows(current.tutorialGroupSets, mappedDataset.tutorialGroupSets),
        tutorialMarks: mergeSharedRows(current.tutorialMarks, mappedDataset.tutorialMarks),
        tutorialRecords: mergeSharedRows(current.tutorialRecords, mappedDataset.tutorialRecords),
        tutorialSemesterReports: mergeSharedRows(current.tutorialSemesterReports, mappedDataset.tutorialSemesterReports),
        tutorialRelations: mergeSharedRows(current.tutorialRelations, mappedDataset.tutorialRelations),
        sociometricSurveys: mergeSharedSociometricSurveys(
          current.sociometricSurveys,
          mappedDataset.sociometricSurveys,
        ),
        tutorialSeatingPlans: mergeSharedRows(current.tutorialSeatingPlans, mappedDataset.tutorialSeatingPlans),
        tutorialSociometricMoments: mergeSharedRows(
          current.tutorialSociometricMoments,
          mappedDataset.tutorialSociometricMoments,
        ),
        tutorialSociogramLayouts: mergeSharedRows(current.tutorialSociogramLayouts, mappedDataset.tutorialSociogramLayouts),
        tutorialStudentRoles: mergeSharedRows(current.tutorialStudentRoles, mappedDataset.tutorialStudentRoles),
        cloud: {
          ...current.cloud,
          sharedTutoringError: '',
          sharedTutoringStatus: 'linked',
        },
      }))

      await persistCollections(set, get, ['classes', ...SHARED_TUTORING_COLLECTIONS], {
        syncSharedTutoring: false,
      })
      await get().loadSharedTutoringSpaces()
      return space
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError: error.message || 'No s’ha pogut vincular aquesta tutoria compartida.',
          sharedTutoringStatus: 'error',
        },
      }))
      throw error
    }
  },

  syncSharedTutoringClass: async (classId = get().ui.activeClassId) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    if (!user?.uid || !user?.email) throw new Error('Cal iniciar sessió amb Google abans de sincronitzar.')
    if (!classItem?.sharedTutoringSpaceId) throw new Error('Aquesta classe encara no està vinculada a cap tutoria compartida.')

    set((current) => ({
      cloud: { ...current.cloud, sharedTutoringError: '', sharedTutoringStatus: 'saving' },
    }))

    try {
      const space = await saveTutoringSpace({
        changeCollections: [...SHARED_TUTORING_COLLECTIONS],
        classItem,
        dataset: getSharedTutoringDatasetForClass(state, classId),
        memberEmails: classItem.sharedTutoringMemberEmails || [user.email],
        spaceId: classItem.sharedTutoringSpaceId,
        user,
      })
      const linkedSpace = await get().linkClassToSharedTutoringSpace({
        classId,
        spaceId: classItem.sharedTutoringSpaceId,
      })
      await get().loadSharedTutoringSpaces()
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError:
            space.sharedConflictSummary?.count > 0
              ? `S’han conservat ${space.sharedConflictSummary.count} canvis remots recents. Sincronitza la tutoria abans de continuar editant.`
              : '',
          sharedTutoringStatus: space.sharedConflictSummary?.count > 0 ? 'conflict' : 'synced',
        },
      }))
      return { ...space, changeSignals: linkedSpace.changeSignals || [] }
    } catch (error) {
      set((current) => ({
        cloud: {
          ...current.cloud,
          sharedTutoringError: error.message || 'No s’ha pogut sincronitzar aquesta tutoria compartida.',
          sharedTutoringStatus: 'error',
        },
      }))
      throw error
    }
  },

  saveTutorialSemesterReports: async (drafts) => {
    if (!Array.isArray(drafts) || !drafts.length) throw new Error('No hi ha informes per guardar.')
    const state = get()
    const versions = []
    for (const draft of drafts) {
      const tutorialClass = state.classes.find(item => item.id === draft.classId)
      if (!tutorialClass || !state.students.some(item => item.id === draft.studentId && item.classId === (tutorialClass.tutorialLinkedClassId || tutorialClass.id))) throw new Error('L’alumne no pertany a aquesta tutoria.')
      versions.push(prepareSemesterReportVersion(draft, [...(state.tutorialSemesterReports || []), ...versions], createId('semreport')))
    }
    // Només afegim documents nous: cap edició posterior de notes modifica una versió guardada.
    set(current => ({ tutorialSemesterReports: [...(current.tutorialSemesterReports || []), ...versions] }))
    await persistCollections(set, get, ['tutorialSemesterReports'], { throwOnError: true })
    return versions
  },

  addTutorialRecord: async ({
    agendaKind = '',
    classId,
    contactChannel = '',
    contactOutcome = '',
    contactPerson = '',
    date,
    followUpDate = '',
    isImportant = false,
    note,
    studentId,
    studentInterview = null,
    type,
  }) => {
    if (!classId || !studentId || !type) return

    const cleanNote = String(note || '').trim()
    const cleanDate = date || new Date().toISOString().slice(0, 10)
    const now = new Date().toISOString()

    setWithEditHistory(set, get, (state) => {
      const nextRecord = {
        id: createId('trecord'),
        classId,
        studentId,
        type,
        date: cleanDate,
        note: cleanNote,
        ...(type === 'student-interview' && studentInterview ? { studentInterview } : {}),
        createdAt: now,
        updatedAt: now,
        authorEmail: state.cloud.user?.email || '',
        authorName: state.cloud.user?.displayName || state.cloud.user?.email || '',
        ...(contactChannel ? { contactChannel } : {}),
        ...(contactOutcome ? { contactOutcome } : {}),
        ...(String(contactPerson || '').trim() ? { contactPerson: String(contactPerson).trim() } : {}),
        ...(followUpDate ? { followUpDate, followUpStatus: 'pending' } : {}),
        ...(isImportant ? { isImportant: true } : {}),
        ...(type === 'agenda' ? { agendaKind: agendaKind || 'work' } : {}),
      }
      const tutorialRecords = [...state.tutorialRecords, nextRecord]

      if (type !== 'agenda') return { tutorialRecords }

      const agendaRecords = tutorialRecords.filter(
        (record) => record.classId === classId && record.studentId === studentId && record.type === 'agenda',
      )
      const agendaCount = agendaRecords.length
      const alreadyCreatedIncident = tutorialRecords.some(
        (record) =>
          record.classId === classId &&
          record.studentId === studentId &&
          record.type === 'incident' &&
          record.automatic === true &&
          record.source === 'agenda-accumulation' &&
          record.agendaThreshold === agendaCount,
      )
      if (agendaCount === 0 || agendaCount % 4 !== 0 || alreadyCreatedIncident) return { tutorialRecords }

      const workCount = agendaRecords.filter((record) => (record.agendaKind || 'work') === 'work').length
      const behaviorCount = agendaRecords.filter((record) => record.agendaKind === 'behavior').length
      const automaticIncident = {
        id: createId('trecord'),
        agendaBreakdown: { behavior: behaviorCount, work: workCount },
        agendaThreshold: agendaCount,
        automatic: true,
        classId,
        createdAt: now,
        date: cleanDate,
        note: `Full d’incidents automàtic per acumulació de ${agendaCount} notes a l’agenda (${workCount} de treball · ${behaviorCount} de comportament).`,
        source: 'agenda-accumulation',
        studentId,
        type: 'incident',
      }

      return { tutorialRecords: [...tutorialRecords, automaticIncident] }
    })
    await persistCollections(set, get, ['tutorialRecords'])
  },

  updateTutorialRecord: async (recordId, patch = {}) => {
    if (!recordId) return
    const updatedAt = new Date().toISOString()
    setWithEditHistory(set, get, (state) => ({
      tutorialRecords: state.tutorialRecords.map((record) =>
        record.id === recordId ? { ...record, ...patch, updatedAt } : record,
      ),
    }))
    await persistCollections(set, get, ['tutorialRecords'])
  },

  addDoipComment: async (recordId, text) => {
    const cleanText = String(text || '').trim()
    if (!recordId || !cleanText) return false
    const record = get().tutorialRecords.find((item) => item.id === recordId)
    if (!record || record.type !== 'doip') return false

    const now = new Date().toISOString()
    const comment = { id: createId('doip-comment'), text: cleanText, createdAt: now }
    setWithEditHistory(set, get, (state) => ({
      tutorialRecords: state.tutorialRecords.map((item) =>
        item.id === recordId
          ? { ...item, doipComments: [...(Array.isArray(item.doipComments) ? item.doipComments : []), comment], updatedAt: now }
          : item,
      ),
    }))
    await persistCollections(set, get, ['tutorialRecords'])
    return true
  },

  deleteTutorialRecord: async (recordId) => {
    if (!recordId) return
    const state = get()
    const record = state.tutorialRecords.find((item) => item.id === recordId)
    await tombstoneSharedRowIfNeeded(state, 'tutorialRecords', record)

    setWithEditHistory(set, get, (current) => ({
      tutorialRecords: current.tutorialRecords.filter((item) => item.id !== recordId),
    }))
    await persistCollections(set, get, ['tutorialRecords'])
  },

  upsertTutorialRelation: async ({
    classId,
    source = TEACHER_OBSERVATION_RELATION_SOURCE,
    sourceLabel = 'Criteri docent',
    sourceStudentId,
    targetStudentId,
    type,
    strength = 3,
    note,
  }) => {
    if (!classId || !sourceStudentId || !targetStudentId || !type || sourceStudentId === targetStudentId) return

    const cleanNote = String(note || '').trim()
    const cleanStrength = Math.min(3, Math.max(1, Number(strength) || 2))
    const now = new Date().toISOString()

    setWithEditHistory(set, get, (state) => {
      const existing = state.tutorialRelations.find(
        (relation) =>
          relation.classId === classId &&
          relation.sourceStudentId === sourceStudentId &&
          relation.targetStudentId === targetStudentId &&
          relation.type === type,
      )
      const nextRelation = {
        ...(existing || {
          id: createId('trel'),
          classId,
          sourceStudentId,
          targetStudentId,
          type,
          createdAt: now,
        }),
        note: cleanNote,
        source,
        sourceLabel,
        strength: cleanStrength,
        updatedAt: now,
      }

      return {
        tutorialRelations: existing
          ? state.tutorialRelations.map((relation) => (relation.id === existing.id ? nextRelation : relation))
          : [...state.tutorialRelations, nextRelation],
      }
    })
    await persistCollections(set, get, ['tutorialRelations'])
  },

  importTutorialRelations: async (relations = []) => {
    const validRelations = relations.filter(
      (relation) =>
        relation?.classId &&
        relation?.sourceStudentId &&
        relation?.targetStudentId &&
        relation?.type &&
        relation.sourceStudentId !== relation.targetStudentId,
    )
    if (validRelations.length === 0) return

    const now = new Date().toISOString()
    setWithEditHistory(set, get, (state) => {
      const nextRelations = [...state.tutorialRelations]
      const indexByKey = new Map(
        nextRelations.map((relation, index) => [
          `${relation.classId}_${relation.sourceStudentId}_${relation.targetStudentId}_${relation.type}`,
          index,
        ]),
      )

      validRelations.forEach((relation) => {
        const key = `${relation.classId}_${relation.sourceStudentId}_${relation.targetStudentId}_${relation.type}`
        const existingIndex = indexByKey.get(key)
        const nextRelation = {
          classId: relation.classId,
          sourceStudentId: relation.sourceStudentId,
          targetStudentId: relation.targetStudentId,
          type: relation.type,
          strength: Math.min(3, Math.max(1, Number(relation.strength) || 2)),
          note: String(relation.note || '').trim(),
          source: relation.source || 'sociometric-questionnaire',
          sourceLabel: relation.sourceLabel || 'Qüestionari sociomètric',
          importedAt: relation.importedAt || now,
          updatedAt: now,
        }

        if (existingIndex >= 0) {
          nextRelations[existingIndex] = {
            ...nextRelations[existingIndex],
            ...nextRelation,
            createdAt: nextRelations[existingIndex].createdAt || now,
          }
          return
        }

        indexByKey.setWithEditHistory(set, get, key, nextRelations.length)
        nextRelations.push({
          id: createId('trel'),
          createdAt: relation.createdAt || now,
          ...nextRelation,
        })
      })

      return { tutorialRelations: nextRelations }
    })
    await persistCollections(set, get, ['tutorialRelations'])
  },

  deleteTutorialRelation: async (relationId) => {
    if (!relationId) return
    const state = get()
    const relation = state.tutorialRelations.find((item) => item.id === relationId)
    await tombstoneSharedRowIfNeeded(state, 'tutorialRelations', relation)

    setWithEditHistory(set, get, (current) => ({
      tutorialRelations: current.tutorialRelations.filter((item) => item.id !== relationId),
    }))
    await persistCollections(set, get, ['tutorialRelations'])
  },

  createSociometricSurvey: async ({
    avoidLimit = SOCIOMETRIC_DEFAULT_AVOID_LIMIT,
    classId = get().ui.activeClassId,
    positiveLimit = SOCIOMETRIC_DEFAULT_POSITIVE_LIMIT,
  } = {}) => {
    const state = get()
    const user = state.cloud.user
    const classItem = state.classes.find((item) => item.id === classId)
    if (!classItem) throw new Error('No s’ha trobat aquesta classe.')
    if (!user?.uid || !user?.email) {
      throw new Error('Cal iniciar sessió amb Google abans de crear un qüestionari sociomètric.')
    }

    const nowDate = new Date()
    const now = nowDate.toISOString()
    const expiresAtEpochMs = nowDate.getTime() + SOCIOMETRIC_SURVEY_DURATION_MS
    const expiresAt = new Date(expiresAtEpochMs).toISOString()
    const studentOptions = getTutoringRosterStudents(state, classId).map((student) => ({
      id: student.id,
      name: student.name,
    }))
    const memberUids = Array.from(
      new Set([
        user.uid,
        ...(Array.isArray(classItem.sharedTutoringMemberUids) ? classItem.sharedTutoringMemberUids : []),
        ...(
          state.cloud.sharedTutoringSpaces.find((space) => space.id === classItem.sharedTutoringSpaceId)
            ?.memberUids || []
        ),
      ]),
    ).filter(Boolean)
    const survey = normalizeSociometricSurvey({
      accessTokens: [],
      id: createId('survey'),
      avoidLimit,
      classId,
      className: classItem.name,
      createdAt: now,
      expiresAt,
      expiresAtEpochMs,
      lastSyncedAt: '',
      memberUids,
      ownerEmailLower: normalizeEmail(user.email),
      ownerUid: user.uid,
      positiveLimit,
      responseCount: 0,
      status: SOCIOMETRIC_SURVEY_STATUS.ACTIVE,
      studentOptionIds: studentOptions.map((student) => student.id),
      studentOptions,
      updatedAt: now,
    })

    await createSociometricSurveyDocument({ survey, user })
    set((current) => ({
      sociometricSurveys: [survey, ...(current.sociometricSurveys || [])],
    }))
    await persistCollections(set, get, ['sociometricSurveys'])
    return survey
  },

  setSociometricSurveyStatus: async (surveyId, status) => {
    if (!surveyId || !Object.values(SOCIOMETRIC_SURVEY_STATUS).includes(status)) return null

    const nowDate = new Date()
    const now = nowDate.toISOString()
    const expiresAtEpochMs =
      status === SOCIOMETRIC_SURVEY_STATUS.ACTIVE ? nowDate.getTime() + SOCIOMETRIC_SURVEY_DURATION_MS : 0
    const expiresAt = expiresAtEpochMs ? new Date(expiresAtEpochMs).toISOString() : ''
    let updatedSurvey = null
    set((state) => ({
      sociometricSurveys: (state.sociometricSurveys || []).map((survey) => {
        if (survey.id !== surveyId) return survey
        updatedSurvey = normalizeSociometricSurvey({
          ...survey,
          ...(status === SOCIOMETRIC_SURVEY_STATUS.ACTIVE ? { expiresAt, expiresAtEpochMs } : {}),
          status,
          updatedAt: now,
        })
        return updatedSurvey
      }),
    }))
    if (updatedSurvey) {
      await ensureSociometricSurveyPublicForm(updatedSurvey)
      await updateSociometricSurveyDocumentStatus({
        accessTokens: updatedSurvey.accessTokens,
        expiresAt: updatedSurvey.expiresAt,
        expiresAtEpochMs: updatedSurvey.expiresAtEpochMs,
        status,
        surveyId,
      })
    }
    await persistCollections(set, get, ['sociometricSurveys'])
    return updatedSurvey
  },

  deleteSociometricSurvey: async (surveyId) => {
    if (!surveyId) return false
    const state = get()
    const survey = (state.sociometricSurveys || []).find((item) => item.id === surveyId)
    if (!survey) return false
    if (survey.ownerUid !== state.cloud.user?.uid) {
      throw new Error('Només el docent propietari pot eliminar les dades brutes del qüestionari.')
    }

    await tombstoneSharedRowIfNeeded(state, 'sociometricSurveys', survey)
    await deleteSociometricSurveyDocument({ surveyId, user: state.cloud.user })
    set((current) => ({
      sociometricSurveys: (current.sociometricSurveys || []).filter((item) => item.id !== surveyId),
    }))
    await persistCollections(set, get, ['sociometricSurveys'])
    return true
  },

  captureTutorialSociometricMoment: async ({
    classId = get().ui.activeClassId,
    label = '',
    relations = null,
    source = 'manual',
    sourceSurveyId = '',
  } = {}) => {
    if (!classId) return null

    const state = get()
    const classRelations = Array.isArray(relations)
      ? relations.filter((relation) => relation.classId === classId)
      : (state.tutorialRelations || []).filter((relation) => relation.classId === classId)
    const classStudents = getTutoringRosterStudents(state, classId)
    const moment = buildTutorialSociometricMoment({
      capturedAt: new Date().toISOString(),
      classId,
      label,
      relations: classRelations,
      source,
      sourceSurveyId,
      students: classStudents,
    })

    set((current) => ({
      tutorialSociometricMoments: [moment, ...(current.tutorialSociometricMoments || [])],
    }))
    await persistCollections(set, get, ['tutorialSociometricMoments'])
    return moment
  },

  syncStudentProfileFriendships: async ({ responses = [], survey } = {}) => {
    if (!survey?.id || !survey?.classId) {
      throw new Error('No s’ha pogut identificar el formulari tutorial.')
    }

    const state = get()
    const students = getTutoringRosterStudents(state, survey.classId)
    const snapshot = buildStudentProfileFriendshipSnapshot({ responses, students, survey })
    const existingMoment = (state.tutorialSociometricMoments || []).find(
      (moment) =>
        moment.source === STUDENT_PROFILE_MOMENT_SOURCE &&
        moment.sourceSurveyId === survey.id,
    )
    const baseStats = {
      changed: false,
      createdCount: 0,
      importedRelationCount: snapshot.relationCount,
      momentId: existingMoment?.id || '',
      responseCount: snapshot.responseCount,
      skippedCount: snapshot.skippedCount,
      skippedExistingCount: 0,
      updatedCount: 0,
    }

    if (!existingMoment && snapshot.responseCount === 0) return baseStats
    if (
      existingMoment?.sourceSignature === snapshot.signature &&
      hasMatchingStudentProfileRelations({
        currentRelations: state.tutorialRelations,
        relationDrafts: snapshot.relationDrafts,
        surveyId: survey.id,
      })
    ) {
      return baseStats
    }

    const now = new Date().toISOString()
    const reconciliation = reconcileStudentProfileFriendships({
      currentRelations: state.tutorialRelations,
      idFactory: () => createId('trel'),
      now,
      relationDrafts: snapshot.relationDrafts,
      surveyId: survey.id,
    })

    await Promise.all(
      reconciliation.removedRelations.map((relation) =>
        tombstoneSharedRowIfNeeded(state, 'tutorialRelations', relation),
      ),
    )

    const capturedAt = existingMoment?.capturedAt || survey.createdAt || now
    const generatedMoment = buildTutorialSociometricMoment({
      capturedAt,
      classId: survey.classId,
      label: `Fitxa inicial de tutoria · ${capturedAt.slice(0, 10)}`,
      relations: reconciliation.snapshotRelations,
      source: STUDENT_PROFILE_MOMENT_SOURCE,
      sourceSurveyId: survey.id,
      students,
    })
    const nextMoment = {
      ...generatedMoment,
      createdAt: existingMoment?.createdAt || generatedMoment.createdAt,
      id: existingMoment?.id || generatedMoment.id,
      responseCount: snapshot.responseCount,
      sourceSignature: snapshot.signature,
      updatedAt: now,
    }

    set((current) => ({
      tutorialRelations: reconciliation.nextRelations,
      tutorialSociometricMoments: existingMoment
        ? (current.tutorialSociometricMoments || []).map((moment) =>
            moment.id === existingMoment.id ? nextMoment : moment,
          )
        : [nextMoment, ...(current.tutorialSociometricMoments || [])],
    }))
    await persistCollections(set, get, ['tutorialRelations', 'tutorialSociometricMoments'])

    return {
      ...baseStats,
      changed: true,
      createdCount: reconciliation.createdCount,
      momentId: nextMoment.id,
      skippedExistingCount: reconciliation.skippedExistingCount,
      updatedCount: reconciliation.updatedCount,
    }
  },

  syncSociometricSurveyResponses: async (surveyId) => {
    const state = get()
    const survey = (state.sociometricSurveys || []).find((item) => item.id === surveyId)
    if (!survey) throw new Error('No s’ha trobat aquest qüestionari sociomètric.')

    const responses = await listSociometricSurveyResponses(survey.id)
    const students = getTutoringRosterStudents(state, survey.classId)
    const { relationDrafts, skipped } = buildSociometricPublicRelations({ responses, students, survey })
    const now = new Date().toISOString()
    const legacyPublicPositiveKeys = new Set(
      relationDrafts
        .filter((relation) => relation.type === 'friendship' && relation.source === SOCIOMETRIC_PUBLIC_FORM_SOURCE)
        .map((relation) => `${relation.classId}_${relation.sourceStudentId}_${relation.targetStudentId}_positive`),
    )
    const baseRelations = state.tutorialRelations.filter((relation) => {
      const key = `${relation.classId}_${relation.sourceStudentId}_${relation.targetStudentId}_${relation.type}`
      return !(relation.source === SOCIOMETRIC_PUBLIC_FORM_SOURCE && legacyPublicPositiveKeys.has(key))
    })
    const indexByKey = new Map(
      baseRelations.map((relation, index) => [
        `${relation.classId}_${relation.sourceStudentId}_${relation.targetStudentId}_${relation.type}`,
        index,
      ]),
    )
    const nextRelations = [...baseRelations]
    const stats = {
      createdCount: 0,
      importedRelationCount: 0,
      responseCount: responses.length,
      skippedCount: skipped.length,
      skippedExistingManualCount: 0,
      updatedCount: 0,
    }

    relationDrafts.forEach((relation) => {
      const key = `${relation.classId}_${relation.sourceStudentId}_${relation.targetStudentId}_${relation.type}`
      const existingIndex = indexByKey.get(key)
      const nextRelation = {
        ...relation,
        importedAt: relation.importedAt || now,
        updatedAt: now,
      }

      if (existingIndex >= 0) {
        const existingRelation = nextRelations[existingIndex]
        if (existingRelation.source && existingRelation.source !== SOCIOMETRIC_PUBLIC_FORM_SOURCE) {
          stats.skippedExistingManualCount += 1
          return
        }
        if (!existingRelation.source) {
          stats.skippedExistingManualCount += 1
          return
        }

        nextRelations[existingIndex] = {
          ...existingRelation,
          ...nextRelation,
          createdAt: existingRelation.createdAt || now,
        }
        stats.updatedCount += 1
        stats.importedRelationCount += 1
        return
      }

      indexByKey.set(key, nextRelations.length)
      nextRelations.push({
        id: createId('trel'),
        createdAt: now,
        ...nextRelation,
      })
      stats.createdCount += 1
      stats.importedRelationCount += 1
    })

    const nextMoment = buildTutorialSociometricMoment({
      capturedAt: now,
      classId: survey.classId,
      label: `${survey.className || 'Qüestionari'} · ${now.slice(0, 10)}`,
      relations: nextRelations,
      source: 'survey-sync',
      sourceSurveyId: survey.id,
      students,
    })

    await updateSociometricSurveySyncMeta({
      importedRelationCount: stats.importedRelationCount,
      lastSyncedAt: now,
      responseCount: stats.responseCount,
      surveyId: survey.id,
    })

    set((current) => ({
      sociometricSurveys: (current.sociometricSurveys || []).map((item) =>
        item.id === survey.id
          ? normalizeSociometricSurvey({
              ...item,
              importedRelationCount: stats.importedRelationCount,
              lastSyncedAt: now,
              responseCount: stats.responseCount,
              updatedAt: now,
            })
          : item,
      ),
      tutorialSociometricMoments: [nextMoment, ...(current.tutorialSociometricMoments || [])],
      tutorialRelations: nextRelations,
    }))
    await persistCollections(set, get, ['sociometricSurveys', 'tutorialRelations', 'tutorialSociometricMoments'])

    return { ...stats, momentId: nextMoment.id }
  },

  saveTutorialGroupSet: async ({
    classId,
    excludedStudentIds,
    generationMeta,
    groups,
    groupSize,
    lockedStudentIds,
    manualChangeCount,
    name,
    observation,
    prioritizeHalfGroups,
    qualitySnapshot,
    sourceGroupSetId,
    sourceType,
    strategy,
  }) => {
    if (!classId || !Array.isArray(groups) || groups.length === 0) return

    const cleanName = String(name || '').trim() || `Grups cooperatius ${new Date().toISOString().slice(0, 10)}`
    const now = new Date().toISOString()
    const cleanGroups = groups.map((group, index) => {
      const memberIds = (group.members || [])
        .map((member) => member.student?.id || member.studentId || member.id)
        .filter(Boolean)
      return {
        halfGroupName: String(group.halfGroupName || '').trim(),
        id: group.id || `group_${index + 1}`,
        locked: Boolean(group.locked),
        lockedMemberIds: memberIds.filter((memberId) => (lockedStudentIds || []).includes(memberId)),
        memberIds,
        memberRoles: Object.fromEntries(memberIds
          .map((memberId) => [memberId, group.memberRoles?.[memberId]])
          .filter(([, role]) => COOPERATIVE_ROLES.includes(role))),
        name: group.name || `Grup ${index + 1}`,
      }
    })

    setWithEditHistory(set, get, (state) => ({
      tutorialGroupSets: [
        {
          id: createId('tgroups'),
          classId,
          createdAt: now,
          excludedStudentIds: [...new Set((excludedStudentIds || []).filter(Boolean))],
          generationMeta: normalizeCooperativeGenerationMeta(generationMeta),
          groupSize: Number(groupSize) || 4,
          groups: cleanGroups,
          manualChangeCount: Math.max(0, Number(manualChangeCount) || 0),
          name: cleanName,
          observation: String(observation || '').trim(),
          prioritizeHalfGroups: Boolean(prioritizeHalfGroups),
          qualitySnapshot: normalizeCooperativeQualitySnapshot(qualitySnapshot),
          sourceGroupSetId: String(sourceGroupSetId || '').trim(),
          sourceType: sourceType === 'manual' ? 'manual' : 'automatic',
          strategy: strategy || 'balanced',
          updatedAt: now,
        },
        ...(state.tutorialGroupSets || []),
      ],
    }))
    await persistCollections(set, get, ['tutorialGroupSets'])
  },

  updateTutorialGroupMemberRole: async ({ groupSetId, studentId, role }) => {
    if (!groupSetId || !studentId || (role && !COOPERATIVE_ROLES.includes(role))) return
    const groupSet = (get().tutorialGroupSets || []).find((item) => item.id === groupSetId)
    const group = groupSet?.groups?.find((item) => (item.memberIds || []).includes(studentId))
    if (!group || (group.memberRoles?.[studentId] || '') === role) return

    const updatedAt = new Date().toISOString()
    setWithEditHistory(set, get, (current) => ({
      tutorialGroupSets: (current.tutorialGroupSets || []).map((item) => item.id === groupSetId ? {
        ...item,
        groups: (item.groups || []).map((currentGroup) => currentGroup.id === group.id ? {
          ...currentGroup,
          memberRoles: Object.fromEntries(Object.entries({
            ...(currentGroup.memberRoles || {}),
            [studentId]: role,
          }).filter(([, value]) => Boolean(value))),
        } : currentGroup),
        updatedAt,
      } : item),
    }))
    await persistCollections(set, get, ['tutorialGroupSets'])
  },

  deleteTutorialGroupSet: async (groupSetId) => {
    if (!groupSetId) return
    const state = get()
    const groupSet = (state.tutorialGroupSets || []).find((item) => item.id === groupSetId)
    await tombstoneSharedRowIfNeeded(state, 'tutorialGroupSets', groupSet)

    setWithEditHistory(set, get, (current) => ({
      tutorialGroupSets: (current.tutorialGroupSets || []).filter((item) => item.id !== groupSetId),
    }))
    await persistCollections(set, get, ['tutorialGroupSets'])
  },

  upsertTutorialSociogramLayout: async ({ classId, positions }) => {
    if (!classId || !positions) return

    const now = new Date().toISOString()
    const cleanPositions = Object.entries(positions)
      .map(([studentId, position]) => ({
        studentId,
        x: Math.min(94, Math.max(6, Number(position?.x) || 50)),
        y: Math.min(92, Math.max(8, Number(position?.y) || 50)),
      }))
      .filter((position) => position.studentId)

    setWithEditHistory(set, get, (state) => {
      const existing = (state.tutorialSociogramLayouts || []).find((layout) => layout.classId === classId)
      const nextLayout = {
        id: existing?.id || createId('sociogram'),
        classId,
        createdAt: existing?.createdAt || now,
        positions: cleanPositions,
        updatedAt: now,
      }

      return {
        tutorialSociogramLayouts: existing
          ? (state.tutorialSociogramLayouts || []).map((layout) => (layout.id === existing.id ? nextLayout : layout))
          : [nextLayout, ...(state.tutorialSociogramLayouts || [])],
      }
    })
    await persistCollections(set, get, ['tutorialSociogramLayouts'])
  },

  resetTutorialSociogramLayout: async (classId) => {
    if (!classId) return
    const state = get()
    const layouts = (state.tutorialSociogramLayouts || []).filter((layout) => layout.classId === classId)
    await Promise.all(
      layouts.map((layout) => tombstoneSharedRowIfNeeded(state, 'tutorialSociogramLayouts', layout)),
    )

    setWithEditHistory(set, get, (current) => ({
      tutorialSociogramLayouts: (current.tutorialSociogramLayouts || []).filter(
        (layout) => layout.classId !== classId,
      ),
    }))
    await persistCollections(set, get, ['tutorialSociogramLayouts'])
  },

  toggleTutorialStudentRole: async ({ classId, studentId, role }) => {
    if (!classId || !studentId || !role) return

    const now = new Date().toISOString()
    const state = get()
    const existingRole = (state.tutorialStudentRoles || []).find(
      (item) => item.classId === classId && item.studentId === studentId && item.role === role,
    )
    if (existingRole) {
      await tombstoneSharedRowIfNeeded(state, 'tutorialStudentRoles', existingRole)
    }

    setWithEditHistory(set, get, (state) => {
      const existing = (state.tutorialStudentRoles || []).find(
        (item) => item.classId === classId && item.studentId === studentId && item.role === role,
      )

      return {
        tutorialStudentRoles: existing
          ? (state.tutorialStudentRoles || []).filter((item) => item.id !== existing.id)
          : [
              {
                id: createId('trole'),
                classId,
                createdAt: now,
                role,
                studentId,
                updatedAt: now,
              },
              ...(state.tutorialStudentRoles || []),
            ],
      }
    })
    await persistCollections(set, get, ['tutorialStudentRoles'])
  },

  updateSeatingNextNotes: async (classId, text) => {
    if (!get().classes.some((classItem) => classItem.id === classId)) {
      throw new Error('No s’ha trobat la classe per desar les notes.')
    }
    const seatingNextNotes = String(text || '').trim()
    setWithEditHistory(set, get, (state) => ({
      classes: state.classes.map((classItem) =>
        classItem.id === classId ? { ...classItem, seatingNextNotes } : classItem,
      ),
    }))
    await persistCollections(set, get, ['classes'], { throwOnError: true })
  },

  saveTutorialSeatingPlan: async ({
    classId,
    contentUpdatedAt,
    isActive = false,
    layout,
    observation = '',
    qualitySnapshot = null,
    seats,
    title,
  }) => {
    if (!classId || !layout || !Array.isArray(seats)) return

    isActive = Boolean(isActive || !getActiveSeatingPlans(get().tutorialSeatingPlans, classId).all)
    const now = new Date().toISOString()
    const nextPlan = {
      id: createId('tseat'),
      classId,
      contentUpdatedAt: contentUpdatedAt || now,
      createdAt: now,
      isActive: Boolean(isActive),
      layout,
      observation: String(observation || '').trim(),
      qualitySnapshot,
      seats,
      title: String(title || '').trim() || 'Disposició recomanada',
      updatedAt: now,
    }
    setWithEditHistory(set, get, (state) => {
      return {
        tutorialSeatingPlans: [
          nextPlan,
          ...(state.tutorialSeatingPlans || []).map((plan) =>
            isActive && plan.classId === classId ? { ...plan, isActive: false, updatedAt: now } : plan,
          ),
        ],
      }
    })
    await persistCollections(set, get, ['tutorialSeatingPlans'])
    return nextPlan
  },

  setActiveTutorialSeatingPlanSlot: async (classId, scope, planId) => {
    const now = new Date().toISOString()
    setWithEditHistory(set, get, state => ({
      tutorialSeatingPlans: assignActiveSeatingPlan(state.tutorialSeatingPlans || [], classId, scope, planId, now),
    }))
    await persistCollections(set, get, ['tutorialSeatingPlans'])
  },

  updateTutorialSeatingPlan: async (planId, patch) => {
    if (!planId || !patch) return
    const now = new Date().toISOString()
    setWithEditHistory(set, get, (state) => {
      const target = (state.tutorialSeatingPlans || []).find((plan) => plan.id === planId)
      if (!target) return {}
      if (patch.isActive === false && getActiveSeatingPlans(state.tutorialSeatingPlans, target.classId).all?.id === planId) {
        patch = { ...patch, isActive: true }
      }
      return {
        tutorialSeatingPlans: (state.tutorialSeatingPlans || []).map((plan) => {
          if (patch.isActive && plan.classId === target.classId && plan.id !== planId) {
            return { ...plan, isActive: false, updatedAt: now }
          }
          if (plan.id !== planId) return plan
          return {
            ...plan,
            ...patch,
            contentUpdatedAt:
              patch.layout !== undefined || patch.seats !== undefined
                ? now
                : plan.contentUpdatedAt || plan.createdAt,
            observation:
              patch.observation === undefined ? plan.observation : String(patch.observation || '').trim(),
            title: patch.title === undefined ? plan.title : String(patch.title || '').trim() || plan.title,
            updatedAt: now,
          }
        }),
      }
    })
    await persistCollections(set, get, ['tutorialSeatingPlans'])
  },

  deleteTutorialSeatingPlan: async (planId) => {
    if (!planId) return
    const state = get()
    const plan = (state.tutorialSeatingPlans || []).find((item) => item.id === planId)
    if (!plan) return
    if ((state.tutorialSeatingPlans || []).filter(item => item.classId === plan.classId).length === 1) {
      throw new Error('Cal conservar una disposició per al grup sencer. Desa una altra versió abans d’eliminar aquesta.')
    }
    await tombstoneSharedRowIfNeeded(state, 'tutorialSeatingPlans', plan)
    setWithEditHistory(set, get, (current) => {
      const remainingPlans = (current.tutorialSeatingPlans || []).filter((item) => item.id !== planId)
      if (!plan.isActive) return { tutorialSeatingPlans: remainingPlans }
      const fallbackActivePlan = remainingPlans
        .filter((item) => item.classId === plan.classId)
        .sort((a, b) =>
          String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')),
        )[0]
      return {
        tutorialSeatingPlans: remainingPlans.map((item) =>
          item.id === fallbackActivePlan?.id ? { ...item, isActive: true, updatedAt: new Date().toISOString() } : item,
        ),
      }
    })
    await persistCollections(set, get, ['tutorialSeatingPlans'])
  },

  addCompetency: async (utId) => {
    const classId = get().ui.activeClassId
    const existingCompetencies = get().competencies.filter((competency) => competency.utId === utId)
    const competencyId = createId('comp')
    setWithEditHistory(set, get, (state) => ({
      competencies: [
        ...state.competencies,
        {
          id: competencyId,
          classId,
          utId,
          name: `Nova competència ${existingCompetencies.length + 1}`,
          color: ['orange', 'green', 'purple', 'blue'][existingCompetencies.length % 4],
          order: existingCompetencies.length + 1,
        },
      ],
      criteria: [
        ...state.criteria,
        { id: createId('crit'), competencyId, name: 'Criteri 1', order: 1 },
      ],
    }))
    await persistCollections(set, get, ['competencies', 'criteria'])
  },

  updateCompetency: async (competencyId, patch) => {
    setWithEditHistory(set, get, (state) => ({
      competencies: state.competencies.map((competency) =>
        competency.id === competencyId ? { ...competency, ...patch } : competency,
      ),
    }))
    await persistCollections(set, get, ['competencies'])
  },

  deleteCompetency: async (competencyId) => {
    const criteriaIds = get()
      .criteria.filter((criterion) => criterion.competencyId === competencyId)
      .map((criterion) => criterion.id)
    setWithEditHistory(set, get, (state) => ({
      competencies: state.competencies.filter((competency) => competency.id !== competencyId),
      criteria: state.criteria.filter((criterion) => criterion.competencyId !== competencyId),
      indicators: state.indicators.filter((indicator) => !criteriaIds.includes(indicator.criterionId)),
      marks: state.marks.filter((mark) => !criteriaIds.includes(mark.criterionId)),
    }))
    await persistCollections(set, get, ['competencies', 'criteria', 'indicators', 'marks'])
  },

  setUtCompetencyActive: async (utId, competencyName, isActive) => {
    const state = get()
    const ut = state.uts.find((item) => item.id === utId)
    if (!ut || !competencyName) return

    const activeClass = state.classes.find((classItem) => classItem.id === ut.classId)
    const subjectName = getSubjectOption(activeClass?.subject)?.name || activeClass?.subject
    const subjectStructure = getSubjectStructure(subjectName)
    const competencyTemplate = subjectStructure?.find((item) => item.name === competencyName)
    if (!activeClass || !competencyTemplate) return

    const existingCompetency = state.competencies.find(
      (competency) => competency.utId === utId && competency.name === competencyName,
    )
    const disabledNames = new Set(ut.disabledCompetencyNames || [])

    if (!isActive) {
      disabledNames.add(competencyName)
      setWithEditHistory(set, get, (current) => ({
        uts: current.uts.map((item) =>
          item.id === utId ? { ...item, disabledCompetencyNames: Array.from(disabledNames) } : item,
        ),
        competencies: existingCompetency
          ? current.competencies.map((competency) =>
              competency.id === existingCompetency.id ? { ...competency, inactive: true } : competency,
            )
          : current.competencies,
      }))
      await persistCollections(set, get, ['uts', 'competencies'])
      return
    }

    disabledNames.delete(competencyName)
    if (existingCompetency) {
      setWithEditHistory(set, get, (current) => ({
        uts: current.uts.map((item) =>
          item.id === utId ? { ...item, disabledCompetencyNames: Array.from(disabledNames) } : item,
        ),
        competencies: current.competencies.map((competency) =>
          competency.id === existingCompetency.id ? { ...competency, inactive: false } : competency,
        ),
      }))
      await persistCollections(set, get, ['uts', 'competencies'])
      return
    }

    const existingUtCompetencies = state.competencies.filter((competency) => competency.utId === utId)
    const competencyId = createId('comp')
    const templateOrder = subjectStructure.findIndex((item) => item.name === competencyName)
    const newCompetency = {
      id: competencyId,
      classId: activeClass.id,
      utId,
      name: competencyTemplate.name,
      color: competencyTemplate.color,
      order: templateOrder >= 0 ? templateOrder + 1 : existingUtCompetencies.length + 1,
      source: subjectName,
    }
    const newCriteria = competencyTemplate.criteria.map((criterionName, criterionIndex) => ({
      id: createId('crit'),
      competencyId,
      name: criterionName,
      order: criterionIndex + 1,
      rubric: { A: '', B: '', C: '', D: '' },
    }))

    setWithEditHistory(set, get, (current) => ({
      uts: current.uts.map((item) =>
        item.id === utId ? { ...item, disabledCompetencyNames: Array.from(disabledNames) } : item,
      ),
      competencies: [...current.competencies, newCompetency],
      criteria: [...current.criteria, ...newCriteria],
    }))
    await persistCollections(set, get, ['uts', 'competencies', 'criteria'])
  },

  addCriterion: async (competencyId) => {
    const existingCriteria = get().criteria.filter((criterion) => criterion.competencyId === competencyId)
    setWithEditHistory(set, get, (state) => ({
      criteria: [
        ...state.criteria,
        {
          id: createId('crit'),
          competencyId,
          name: `Criteri ${existingCriteria.length + 1}`,
          order: existingCriteria.length + 1,
        },
      ],
    }))
    await persistCollections(set, get, ['criteria'])
  },

  saveEvaluationActions: async (configuration) => {
    const previousMarks = get().marks
    setWithEditHistory(set, get, (state) => {
      const patch = buildEvaluationActionsPatch(state, configuration)
      return { ...patch, marks: recalculateActionCriteria(state.marks, patch.criteria) }
    })
    await persistCollections(set, get, ['classes', 'criteria', ...(previousMarks !== get().marks ? ['marks'] : [])], { throwOnError: true })
  },

  copyEvaluationActions: async (configuration) => {
    const previousMarks = get().marks
    const { patch, report } = buildCopyEvaluationActionsPatch(get(), configuration)
    setWithEditHistory(set, get, (state) => ({ ...patch, marks: recalculateActionCriteria(state.marks, patch.criteria) }))
    await persistCollections(set, get, ['classes', 'criteria', ...(previousMarks !== get().marks ? ['marks'] : [])], { throwOnError: true })
    return report
  },

  updateCriterion: async (criterionId, patch) => {
    setWithEditHistory(set, get, (state) => ({
      criteria: state.criteria.map((criterion) =>
        criterion.id === criterionId ? { ...criterion, ...patch } : criterion,
      ),
    }))
    await persistCollections(set, get, ['criteria'])
  },

  deleteCriterion: async (criterionId) => {
    setWithEditHistory(set, get, (state) => ({
      criteria: state.criteria.filter((criterion) => criterion.id !== criterionId),
      indicators: state.indicators.filter((indicator) => indicator.criterionId !== criterionId),
      marks: state.marks.filter((mark) => mark.criterionId !== criterionId),
    }))
    await persistCollections(set, get, ['criteria', 'indicators', 'marks'])
  },

  copyCompetenciesToUt: async ({ competencyIds, targetClassId, targetUtId }) => {
    if (competencyIds.length === 0 || !targetClassId || !targetUtId) return

    const sourceCompetencies = get()
      .competencies.filter((competency) => competencyIds.includes(competency.id))
      .sort((a, b) => a.order - b.order)
    const existingTargetCount = get().competencies.filter((competency) => competency.utId === targetUtId).length

    const copiedCompetencies = []
    const copiedCriteria = []

    sourceCompetencies.forEach((competency, index) => {
      const newCompetencyId = createId('comp')
      copiedCompetencies.push({
        ...competency,
        id: newCompetencyId,
        classId: targetClassId,
        utId: targetUtId,
        order: existingTargetCount + index + 1,
      })

      get()
        .criteria.filter((criterion) => criterion.competencyId === competency.id)
        .sort((a, b) => a.order - b.order)
        .forEach((criterion) => {
          copiedCriteria.push({
            ...criterion,
            id: createId('crit'),
            competencyId: newCompetencyId,
          })
        })
    })

    setWithEditHistory(set, get, (state) => ({
      competencies: [...state.competencies, ...copiedCompetencies],
      criteria: [...state.criteria, ...copiedCriteria],
    }))
    await persistCollections(set, get, ['competencies', 'criteria'])
  },

  applySubjectCfnToUt: async (utId, competencyNames = null) => {
    const activeClass = get().classes.find((classItem) => classItem.id === get().ui.activeClassId)
    const subject = getSubjectOption(activeClass?.subject)
    if (!subject || !utId) return
    const targetUt = get().uts.find((ut) => ut.id === utId)
    const disabledNames = new Set(targetUt?.disabledCompetencyNames || [])

    const existingCompetencies = get().competencies.filter((competency) => competency.utId === utId)
    const existingCompetencyNames = new Set(existingCompetencies.map((competency) => competency.name))
    const subjectStructure = getSubjectStructure(subject.name)
    const structure =
      subjectStructure ||
      Array.from({ length: subject.defaultCompetencyCount }).map((_, index) => ({
        name: `${subject.name} · Competència ${index + 1}`,
        color: ['orange', 'green', 'purple', 'blue'][index % 4],
        criteria: [`Criteri ${index + 1}.1`],
      }))
    const requestedNames = competencyNames ? new Set(competencyNames) : null
    const competenciesToCreate = structure.filter(
      (competencyTemplate) =>
        (!requestedNames || requestedNames.has(competencyTemplate.name)) &&
        (requestedNames || !disabledNames.has(competencyTemplate.name)) &&
        !existingCompetencyNames.has(competencyTemplate.name),
    )
    if (requestedNames) {
      requestedNames.forEach((name) => disabledNames.delete(name))
    }
    const newCompetencies = []
    const newCriteria = []

    competenciesToCreate.forEach((competencyTemplate, index) => {
      const competencyId = createId('comp')
      newCompetencies.push({
        id: competencyId,
        classId: activeClass.id,
        utId,
        name: competencyTemplate.name,
        color: competencyTemplate.color,
        order: existingCompetencies.length + index + 1,
        source: subject.name,
      })
      competencyTemplate.criteria.forEach((criterionName, criterionIndex) => {
        newCriteria.push({
          id: createId('crit'),
          competencyId,
          name: criterionName,
          order: criterionIndex + 1,
          rubric: { A: '', B: '', C: '', D: '' },
        })
      })
    })

    if (newCompetencies.length === 0) {
      if (requestedNames && targetUt) {
        setWithEditHistory(set, get, (state) => ({
          uts: state.uts.map((ut) =>
            ut.id === utId ? { ...ut, disabledCompetencyNames: Array.from(disabledNames) } : ut,
          ),
          competencies: state.competencies.map((competency) =>
            competency.utId === utId && requestedNames.has(competency.name)
              ? { ...competency, inactive: false }
              : competency,
          ),
        }))
        await persistCollections(set, get, ['uts', 'competencies'])
      }
      return
    }

    setWithEditHistory(set, get, (state) => ({
      uts: state.uts.map((ut) =>
        ut.id === utId ? { ...ut, disabledCompetencyNames: Array.from(disabledNames) } : ut,
      ),
      competencies: [
        ...state.competencies.map((competency) =>
          requestedNames && competency.utId === utId && requestedNames.has(competency.name)
            ? { ...competency, inactive: false }
            : competency,
        ),
        ...newCompetencies,
      ],
      criteria: [...state.criteria, ...newCriteria],
    }))
    await persistCollections(set, get, ['uts', 'competencies', 'criteria'])
  },

  updateTaskRecord: async (studentId, taskId, status) => {
    const task = get().tasks.find((item) => item.id === taskId)
    if (!task) return

    setWithEditHistory(set, get, (state) => {
      const existing = state.taskRecords.find(
        (record) => record.studentId === studentId && record.taskId === taskId,
      )
      const taskRecords =
        existing?.status === status || status === ''
          ? state.taskRecords.filter((record) => record.id !== existing?.id)
          : existing
            ? state.taskRecords.map((record) =>
                record.id === existing.id ? { ...record, status } : record,
              )
            : [
                ...state.taskRecords,
                {
                  id: createId('rec'),
                  classId: task.classId,
                  utId: task.utId,
                  studentId,
                  taskId,
                  status,
                },
              ]
      return { taskRecords }
    })
    await persistCollections(set, get, ['taskRecords'])
  },

  toggleStudentAbsence: async (studentId, occurredAt = new Date(), options = {}) => {
    const state = get()
    const student = state.students.find((item) => item.id === studentId)
    const classId = student?.classId || state.ui.activeClassId
    if (!student || !classId) return null

    const timestamp = occurredAt instanceof Date ? occurredAt : new Date(occurredAt)
    const sessionStartsAt = options.sessionStartsAt || null
    const timeParts = getAbsenceTimeParts(sessionStartsAt || timestamp)
    const existing = options.sessionId
      ? findAbsenceForSession(state.absenceRecords, studentId, classId, {
          id: options.sessionId,
          startsAt: sessionStartsAt,
        })
      : findAbsenceInSlot(state.absenceRecords, studentId, classId, timeParts.slotKey)

    if (existing) {
      setWithEditHistory(set, get, (current) => ({
        absenceRecords: current.absenceRecords.filter((record) => record.id !== existing.id),
      }))
      await persistCollections(set, get, ['absenceRecords'])
      return { registered: false, record: existing }
    }

    const record = {
      id: createId('absence'),
      classId,
      studentId,
      date: timeParts.date,
      time: timeParts.time,
      slotKey: timeParts.slotKey,
      hours: Number(options.hours) > 0 ? Number(options.hours) : 1,
      recordedAt: timestamp.toISOString(),
      sessionId: options.sessionId || null,
      sessionStartsAt,
      source: options.source || null,
    }
    setWithEditHistory(set, get, (current) => ({ absenceRecords: [...current.absenceRecords, record] }))
    await persistCollections(set, get, ['absenceRecords'])
    return { registered: true, record }
  },

  updateTaskRecordMeta: async (studentId, taskId, patch) => {
    const task = get().tasks.find((item) => item.id === taskId)
    if (!task) return

    setWithEditHistory(set, get, (state) => {
      const existing = state.taskRecords.find(
        (record) => record.studentId === studentId && record.taskId === taskId,
      )
      const taskRecords = existing
        ? state.taskRecords.map((record) => (record.id === existing.id ? { ...record, ...patch } : record))
        : [
            ...state.taskRecords,
            {
              id: createId('rec'),
              classId: task.classId,
              utId: task.utId,
              studentId,
              taskId,
              status: '',
              ...patch,
            },
          ]
      return { taskRecords }
    })
    await persistCollections(set, get, ['taskRecords'])
  },

  addBehaviorEvent: async (studentId, type, text = '', meta = {}) => {
    const student = get().students.find((item) => item.id === studentId)
    const classId = meta.classId || student?.classId || get().ui.activeClassId
    const label = text.trim() || (type === 'incident' ? 'Incidència pendent de detallar' : 'Observació positiva')
    const createdAt = new Date().toISOString()
    const behaviorEvent = {
      ...meta,
      id: createId('beh'),
      classId,
      studentId,
      type,
      text: label,
      date: createdAt.slice(0, 10),
      createdAt,
    }
    setWithEditHistory(set, get, (state) => ({
      behaviorEvents: [...state.behaviorEvents, behaviorEvent],
    }))
    await persistCollections(set, get, ['behaviorEvents'])
    return behaviorEvent
  },

  deferTaskAgendaWarning: async (studentId, missingCount) => {
    set((state) => ({
      students: state.students.map((student) =>
        student.id === studentId ? { ...student, taskAgendaDeferredAt: missingCount } : student,
      ),
    }))
    await persistCollections(set, get, ['students'])
  },

  addAgendaNote: async (studentId, type, text, meta = {}) => {
    const classId = Object.prototype.hasOwnProperty.call(meta, 'classId')
      ? meta.classId
      : get().ui.activeClassId
    const cleanText = text.trim()
    if (!cleanText) return
    const createdAt = new Date().toISOString()

    setWithEditHistory(set, get, (state) => ({
      agendaNotes: [
        ...state.agendaNotes,
        {
          ...meta,
          id: createId('note'),
          classId,
          studentId,
          type,
          text: cleanText,
          date: createdAt.slice(0, 10),
          createdAt,
          updatedAt: createdAt,
        },
      ],
    }))
    await persistCollections(set, get, ['agendaNotes'])
  },

  /**
   * Converteix els materials marcats a Programació en recordatoris reals
   * d'AvaluaPro. La clau estable impedeix duplicar-los cada vegada que s'obre
   * Agenda i una preparació completada no es reactiva en recarregar la setmana.
   */
  syncPlanningMaterialReminders: async (bundles = []) => {
    const state = get()
    const now = new Date().toISOString()
    const reconciliation = reconcileMaterialPreparationReminders(state.agendaNotes, bundles, createId, now)
    if (!reconciliation.changed) return []
    set({ agendaNotes: reconciliation.notes })
    await persistCollections(set, get, ['agendaNotes'])
    return reconciliation.materialNotes
  },

  saveClassroomRecovery: async ({
    activities = [],
    applicationId,
    classId,
    emailText = '',
    kind,
    nextSession = null,
    planningUnitId,
    sessionId,
    sessionStartsAt,
    studentId,
  }) => {
    const state = get()
    const now = new Date().toISOString()
    const existing = state.agendaNotes.find((note) => note.type === 'activityRecovery'
      && note.sessionId === sessionId && note.studentId === studentId && note.recovery?.kind === kind)
    const reminderDate = nextSession?.startsAt ? String(nextSession.startsAt).slice(0, 10) : String(sessionStartsAt).slice(0, 10)
    const reminderTime = nextSession?.startsAt ? String(nextSession.startsAt).slice(11, 16) : ''
    const student = state.students.find((item) => item.id === studentId)
    const studentName = student?.name || 'L’alumne'
    const text = activities.length
      ? `Recuperació pendent de ${studentName}: ${activities.map((activity) => activity.title).join(', ')}`
      : kind === 'earlyDeparture'
        ? `${studentName} ha marxat abans d’acabar la sessió.`
        : `${studentName} ha estat absent, sense activitats pendents de recuperar.`
    const note = {
      ...(existing || {}),
      applicationId,
      classId,
      createdAt: existing?.createdAt || now,
      date: now.slice(0, 10),
      id: existing?.id || createId('note'),
      planningUnitId,
      recovery: {
        activities: activities.map((activity) => ({
          evidenceMode: activity.evidenceMode || 'none',
          itemId: activity.itemId,
          sourceActivityId: activity.sourceActivityId,
          title: activity.title,
          teacherMaterials: activity.teacherMaterials || [],
          studentMaterials: activity.studentMaterials || [],
        })),
        emailText: String(emailText || ''),
        kind,
        nextSessionId: nextSession?.id || '',
        nextSessionStartsAt: nextSession?.startsAt || '',
        recoveredAt: '',
        status: activities.length ? 'pending' : 'none',
      },
      reminder: activities.length ? {
        date: reminderDate,
        dismissedAt: '',
        snoozeUntil: '',
        text,
        time: reminderTime,
      } : null,
      sessionId,
      sessionStartsAt,
      source: 'classroom-recovery',
      studentId,
      text,
      type: 'activityRecovery',
      updatedAt: now,
    }
    const taskRecordsWithoutPreviousSelection = clearRecoveryTaskLinks(
      state.taskRecords,
      note.id,
      kind === 'earlyDeparture' ? 'DONE' : 'EXEMPT',
    )
    const linked = linkRecoveryToTaskRecords({
      ...state,
      taskRecords: taskRecordsWithoutPreviousSelection,
    }, {
      activities,
      applicationId,
      classId,
      noteId: note.id,
      sessionId,
      studentId,
    }, createId)
    const agendaNotes = existing
      ? state.agendaNotes.map((item) => item.id === note.id ? note : item)
      : [...state.agendaNotes, note]
    setWithEditHistory(set, get, { agendaNotes, taskRecords: linked.records })
    const taskRecordsChanged = taskRecordsWithoutPreviousSelection.some((record, index) => record !== state.taskRecords[index])
      || linked.linkedCount > 0
    await persistCollections(set, get, taskRecordsChanged ? ['agendaNotes', 'taskRecords'] : ['agendaNotes'])
    return note
  },

  cancelClassroomRecovery: async ({ kind, sessionId, studentId }) => {
    const state = get()
    const note = state.agendaNotes.find((item) => item.type === 'activityRecovery'
      && item.sessionId === sessionId
      && item.studentId === studentId
      && item.recovery?.kind === kind)
    if (!note) return null
    const cancelledAt = new Date().toISOString()
    const cancelled = {
      ...note,
      recovery: { ...note.recovery, cancelledAt, status: 'cancelled' },
      reminder: note.reminder ? { ...note.reminder, dismissedAt: cancelledAt } : null,
      updatedAt: cancelledAt,
    }
    setWithEditHistory(set, get, {
      agendaNotes: state.agendaNotes.map((item) => item.id === note.id ? cancelled : item),
      taskRecords: clearRecoveryTaskLinks(state.taskRecords, note.id, 'DONE'),
    })
    await persistCollections(set, get, ['agendaNotes', 'taskRecords'])
    return cancelled
  },

  completeClassroomRecovery: async (noteId) => {
    const state = get()
    const note = state.agendaNotes.find((item) => item.id === noteId && item.type === 'activityRecovery')
    if (!note) return null
    const completedAt = new Date().toISOString()
    const completed = {
      ...note,
      recovery: { ...note.recovery, recoveredAt: completedAt, status: 'completed' },
      reminder: note.reminder ? { ...note.reminder, dismissedAt: completedAt } : null,
      updatedAt: completedAt,
    }
    setWithEditHistory(set, get, (current) => ({
      agendaNotes: current.agendaNotes.map((item) => item.id === noteId ? completed : item),
      taskRecords: completeRecoveryTaskRecords(current.taskRecords, noteId, completedAt),
    }))
    await persistCollections(set, get, ['agendaNotes', 'taskRecords'])
    return completed
  },

  updateAgendaNote: async (noteId, patch) => {
    const updatedAt = new Date().toISOString()
    setWithEditHistory(set, get, (state) => ({
      agendaNotes: state.agendaNotes.map((note) => (note.id === noteId ? { ...note, ...patch, updatedAt } : note)),
    }))
    await persistCollections(set, get, ['agendaNotes'])
  },

  deleteAgendaNote: async (noteId) => {
    const state = get()
    const note = state.agendaNotes.find((item) => item.id === noteId)
    if (note?.type === 'team' || note?.type === 'tutoring') {
      await tombstoneSharedRowIfNeeded(state, 'agendaNotes', note)
    }
    setWithEditHistory(set, get, (state) => ({
      agendaNotes: state.agendaNotes.filter((note) => note.id !== noteId),
    }))
    await persistCollections(set, get, ['agendaNotes'])
  },

  addStudents: async (classId, studentsToAdd) => {
    if (studentsToAdd.length === 0) return
    const createdAt = new Date().toISOString()

    setWithEditHistory(set, get, (state) => ({
      students: [
        ...state.students,
        ...studentsToAdd.map((student) => ({
          id: createId('student'),
          classId,
          name: formatStudentNameForDisplay(student.name),
          halfGroup: student.halfGroup || '',
          photoUrl: student.photoUrl || '',
          personalNotes: student.personalNotes || '',
          isSkiStudyStudent: Boolean(student.isSkiStudyStudent),
          createdAt,
          updatedAt: createdAt,
        })),
      ],
    }))
    await persistCollections(set, get, ['students'])
  },

  addStudentsFromText: async (classId, rawText) => {
    const studentsToAdd = rawText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.replace(/\t+/g, ' ').trim())
      .filter(Boolean)
      .map((name) => ({ name: formatStudentNameForDisplay(name), halfGroup: '' }))

    await get().addStudents(classId, studentsToAdd)
  },

  saveClassHalfGroupProposal: async (classId, proposal) => {
    if (!get().classes.some((item) => item.id === classId)) throw new Error('No s’ha trobat la classe.')
    const createdAt = new Date().toISOString()
    const saved = createHalfGroupProposal({ ...proposal, students: get().students.filter((student) => student.classId === classId), id: createId('half_group_proposal'), createdAt })
    setWithEditHistory(set, get, (state) => ({ classes: state.classes.map((item) => item.id === classId
      ? { ...item, halfGroupProposals: [...(item.halfGroupProposals || []), saved], updatedAt: createdAt } : item) }))
    await persistCollections(set, get, ['classes'], { throwOnError: true })
    return saved
  },

  deleteClassHalfGroupProposal: async (classId, proposalId) => {
    setWithEditHistory(set, get, (state) => ({ classes: state.classes.map((item) => item.id === classId
      ? { ...item, halfGroupProposals: (item.halfGroupProposals || []).filter((proposal) => proposal.id !== proposalId), updatedAt: new Date().toISOString() } : item) }))
    await persistCollections(set, get, ['classes'], { throwOnError: true })
  },

  applyClassHalfGroups: async (classId, assignments, lockedIds = []) => {
    const classStudents = get().students.filter((student) => student.classId === classId)
    const names = ['Grup A', 'Grup B']
    if (classStudents.length < 2 || Object.keys(assignments).length !== classStudents.length ||
        classStudents.some((student) => !names.includes(assignments[student.id]))) {
      throw new Error('Cal assignar tot el grup classe als mitjos grups A/B.')
    }
    const sizeA = classStudents.filter((student) => assignments[student.id] === names[0]).length
    if (Math.abs(sizeA - (classStudents.length - sizeA)) > 1) {
      throw new Error('Els mitjos grups han de quedar equilibrats.')
    }
    const updatedAt = new Date().toISOString()
    setWithEditHistory(set, get, (state) => ({
      classes: state.classes.map((item) => item.id === classId
        ? { ...item, halfGroups: names, updatedAt } : item),
      students: state.students.map((student) => student.classId === classId
        ? { ...student, halfGroup: assignments[student.id], halfGroupLocked: lockedIds.includes(student.id), updatedAt } : student),
    }))
    await persistCollections(set, get, ['classes', 'students'], { throwOnError: true })
  },

  updateStudent: async (studentId, patch) => {
    const updatedAt = new Date().toISOString()
    setWithEditHistory(set, get, (state) => ({
      students: state.students.map((student) =>
        student.id === studentId
          ? {
              ...student,
              ...patch,
              name: patch.name ? formatStudentNameForDisplay(patch.name) : student.name,
              updatedAt,
            }
          : student,
      ),
    }))
    await persistCollections(set, get, ['students'])
  },

  cleanupExpiredPlannedAbsences: async () => {
    const state = get()
    if (state.status !== 'ready' || !state.cloud.startupComplete
      || (state.cloud.user && (['syncing', 'review', 'error'].includes(state.cloud.status)
        || state.cloud.pendingOperationCount > 0))) return 0
    const now = new Date()
    const today = getLocalDateKey(now)
    const pruned = pruneExpiredPlannedAbsences(state.students, today)
    const expiredCount = pruned.reduce((total, student, index) => total
      + (student === state.students[index] ? 0 : (state.students[index].plannedAbsences?.length || 0) - student.plannedAbsences.length), 0)
    if (!expiredCount) return 0
    const updatedAt = now.toISOString()
    set((current) => ({ students: current.students.map((student, index) =>
      pruned[index] === state.students[index] ? student : { ...student, plannedAbsences: pruned[index].plannedAbsences, updatedAt }) }))
    await persistCollections(set, get, ['students'], { throwOnError: true })
    return expiredCount
  },

  upsertStudentAntecedent: async (studentId, patch) => {
    const student = get().students.find((item) => item.id === studentId)
    if (!student) return

    const updatedAt = new Date().toISOString()

    setWithEditHistory(set, get, (state) => {
      const existing = state.studentAntecedents.find((antecedent) => antecedent.studentId === studentId)
      const nextAntecedent = {
        id: existing?.id || createId('ant'),
        studentId,
        classId: student.classId,
        courseLabel: patch.courseLabel ?? existing?.courseLabel ?? '',
        lastLookGrade: patch.lastLookGrade ?? existing?.lastLookGrade ?? '',
        competencyGrades: patch.competencyGrades ?? existing?.competencyGrades ?? {},
        profile: patch.profile ?? existing?.profile ?? '',
        qualitativeNotes: patch.qualitativeNotes ?? existing?.qualitativeNotes ?? '',
        diagnosisSnapshot: patch.diagnosisSnapshot ?? existing?.diagnosisSnapshot ?? [],
        createdAt: existing?.createdAt || updatedAt,
        updatedAt,
      }

      return {
        studentAntecedents: existing
          ? state.studentAntecedents.map((antecedent) =>
              antecedent.id === existing.id ? nextAntecedent : antecedent,
            )
          : [...state.studentAntecedents, nextAntecedent],
      }
    })
    await persistCollections(set, get, ['studentAntecedents'])
  },

  bulkUpsertStudentAntecedents: async (entries = []) => {
    const cleanEntries = entries.filter((entry) => entry.studentId)
    if (cleanEntries.length === 0) return
    const updatedAt = new Date().toISOString()

    setWithEditHistory(set, get, (state) => {
      const studentsById = new Map(state.students.map((student) => [student.id, student]))
      const existingByStudentId = new Map(
        state.studentAntecedents.map((antecedent) => [antecedent.studentId, antecedent]),
      )
      const nextByStudentId = new Map(existingByStudentId)

      cleanEntries.forEach((entry) => {
        const student = studentsById.get(entry.studentId)
        if (!student) return
        const existing = existingByStudentId.get(entry.studentId)
        nextByStudentId.setWithEditHistory(set, get, entry.studentId, {
          id: existing?.id || createId('ant'),
          studentId: entry.studentId,
          classId: student.classId,
          courseLabel: entry.courseLabel ?? existing?.courseLabel ?? '',
          lastLookGrade: entry.lastLookGrade ?? existing?.lastLookGrade ?? '',
          competencyGrades: entry.competencyGrades ?? existing?.competencyGrades ?? {},
          profile: entry.profile ?? existing?.profile ?? '',
          qualitativeNotes: entry.qualitativeNotes ?? existing?.qualitativeNotes ?? '',
          diagnosisSnapshot: entry.diagnosisSnapshot ?? existing?.diagnosisSnapshot ?? [],
          createdAt: existing?.createdAt || updatedAt,
          updatedAt,
        })
      })

      return { studentAntecedents: Array.from(nextByStudentId.values()) }
    })
    await persistCollections(set, get, ['studentAntecedents'])
  },

  deleteStudentAntecedent: async (studentId) => {
    const state = get()
    const antecedents = state.studentAntecedents.filter((antecedent) => antecedent.studentId === studentId)
    await Promise.all(
      antecedents.map((antecedent) => tombstoneSharedRowIfNeeded(state, 'studentAntecedents', antecedent)),
    )

    setWithEditHistory(set, get, (current) => ({
      studentAntecedents: current.studentAntecedents.filter((antecedent) => antecedent.studentId !== studentId),
    }))
    await persistCollections(set, get, ['studentAntecedents'])
  },

  deleteStudent: async (studentId) => {
    const state = get()
    const student = state.students.find((item) => item.id === studentId)
    if (!student) return

    const activeSurveysWithStudent = (state.sociometricSurveys || []).filter(
      (survey) =>
        survey.status === SOCIOMETRIC_SURVEY_STATUS.ACTIVE &&
        (survey.studentOptionIds || survey.studentOptions?.map((option) => option.id) || []).includes(studentId),
    )
    const publicActiveSurveys = activeSurveysWithStudent.filter((survey) => survey.ownerUid)
    if (publicActiveSurveys.length > 0 && !state.cloud.user) {
      throw new Error(
        'Aquest alumne apareix en un qüestionari sociomètric públic actiu. Inicia sessió per tancar-lo abans d’eliminar l’alumne.',
      )
    }
    await Promise.all(
      publicActiveSurveys.map((survey) =>
        updateSociometricSurveyDocumentStatus({
          status: SOCIOMETRIC_SURVEY_STATUS.CLOSED,
          surveyId: survey.id,
        }),
      ),
    )

    const sharedRows = [
      ['students', student],
      ...state.studentAntecedents
        .filter((antecedent) => antecedent.studentId === studentId)
        .map((row) => ['studentAntecedents', row]),
      ...(state.tutorialSemesterReports || []).filter(report => report.studentId === studentId).map(row => ['tutorialSemesterReports', row]),
      ...state.tutorialRecords
        .filter((record) => record.studentId === studentId)
        .map((row) => ['tutorialRecords', row]),
      ...state.tutorialMarks
        .filter((mark) => mark.studentId === studentId)
        .map((row) => ['tutorialMarks', row]),
      ...state.tutorialRelations
        .filter((relation) => relation.sourceStudentId === studentId || relation.targetStudentId === studentId)
        .map((row) => ['tutorialRelations', row]),
      ...(state.tutorialStudentRoles || [])
        .filter((role) => role.studentId === studentId)
        .map((row) => ['tutorialStudentRoles', row]),
    ]
    await Promise.all(
      sharedRows.map(([collectionName, row]) => tombstoneSharedRowIfNeeded(state, collectionName, row)),
    )

    const now = new Date().toISOString()
    set((current) => ({
      students: current.students.filter((item) => item.id !== studentId),
      marks: current.marks.filter((mark) => mark.studentId !== studentId),
      taskRecords: current.taskRecords.filter((record) => record.studentId !== studentId),
      absenceRecords: current.absenceRecords.filter((record) => record.studentId !== studentId),
      behaviorEvents: current.behaviorEvents.filter((event) => event.studentId !== studentId),
      agendaNotes: current.agendaNotes.filter((note) => note.studentId !== studentId),
      studentAntecedents: current.studentAntecedents.filter((antecedent) => antecedent.studentId !== studentId),
      tutorialRecords: current.tutorialRecords.filter((record) => record.studentId !== studentId),
      tutorialSemesterReports: (current.tutorialSemesterReports || []).filter(report => report.studentId !== studentId),
      tutorialMarks: current.tutorialMarks.filter((mark) => mark.studentId !== studentId),
      tutorialRelations: current.tutorialRelations.filter(
        (relation) => relation.sourceStudentId !== studentId && relation.targetStudentId !== studentId,
      ),
      tutorialStudentRoles: (current.tutorialStudentRoles || []).filter((role) => role.studentId !== studentId),
      tutorialGroupSets: (current.tutorialGroupSets || []).map((groupSet) => ({
        ...groupSet,
        excludedStudentIds: (groupSet.excludedStudentIds || []).filter((id) => id !== studentId),
        groups: (groupSet.groups || []).map((group) => ({
          ...group,
          memberIds: (group.memberIds || []).filter((memberId) => memberId !== studentId),
          memberRoles: Object.fromEntries(Object.entries(group.memberRoles || {})
            .filter(([memberId]) => memberId !== studentId)),
        })),
        updatedAt: now,
      })),
      tutorialSociometricMoments: (current.tutorialSociometricMoments || []).map((moment) => {
        const relationsSnapshot = (moment.relationsSnapshot || []).filter(
          (relation) => relation.sourceStudentId !== studentId && relation.targetStudentId !== studentId,
        )
        const studentIds = (moment.studentIds || []).filter((id) => id !== studentId)
        return {
          ...moment,
          relationCount: relationsSnapshot.length,
          relationsSnapshot,
          rosterCount: studentIds.length,
          studentIds,
          updatedAt: now,
        }
      }),
      tutorialSociogramLayouts: (current.tutorialSociogramLayouts || []).map((layout) => ({
        ...layout,
        positions: (layout.positions || []).filter((position) => position.studentId !== studentId),
        updatedAt: now,
      })),
      tutorialSeatingPlans: (current.tutorialSeatingPlans || []).map((plan) => ({
        ...plan,
        layout: {
          ...(plan.layout || {}),
          lockedStudentIds: (plan.layout?.lockedStudentIds || []).filter((id) => id !== studentId),
        },
        seats: (plan.seats || []).filter((seat) => seat.studentId !== studentId),
        updatedAt: now,
      })),
      seatingCharts: current.seatingCharts.map((chart) => ({
        ...chart,
        manualLayout: chart.manualLayout
          ? {
              ...chart.manualLayout,
              placements: (chart.manualLayout.placements || []).filter((placement) => placement.studentId !== studentId),
            }
          : chart.manualLayout,
      })),
      sociometricSurveys: (current.sociometricSurveys || []).map((survey) => ({
        ...survey,
        status: activeSurveysWithStudent.some((item) => item.id === survey.id)
          ? SOCIOMETRIC_SURVEY_STATUS.CLOSED
          : survey.status,
        studentOptionIds: (survey.studentOptionIds || []).filter((id) => id !== studentId),
        studentOptions: (survey.studentOptions || []).filter((option) => option.id !== studentId),
        updatedAt: now,
      })),
    }))
    await persistCollections(set, get, [
      'students',
      'marks',
      'taskRecords',
      'absenceRecords',
      'behaviorEvents',
      'agendaNotes',
      'studentAntecedents',
      'tutorialRecords',
      'tutorialSemesterReports',
      'tutorialMarks',
      'tutorialRelations',
      'tutorialGroupSets',
      'tutorialSociometricMoments',
      'tutorialSociogramLayouts',
      'tutorialStudentRoles',
      'tutorialSeatingPlans',
      'seatingCharts',
      'sociometricSurveys',
    ])
  },

  upsertSeatingChart: async ({ classId, halfGroup = 'all', imageData = '', manualLayout = null, mode = 'image', title }) => {
    if (!classId || (!imageData && !manualLayout)) return

    setWithEditHistory(set, get, (state) => {
      const existing = state.seatingCharts.find(
        (chart) => chart.classId === classId && chart.halfGroup === halfGroup,
      )
      const nextChart = {
        id: existing?.id || createId('seat'),
        classId,
        halfGroup,
        imageData,
        manualLayout,
        mode,
        title,
        updatedAt: new Date().toISOString(),
      }

      return {
        seatingCharts: existing
          ? state.seatingCharts.map((chart) => (chart.id === existing.id ? nextChart : chart))
          : [...state.seatingCharts, nextChart],
      }
    })
    await persistCollections(set, get, ['seatingCharts'])
  },

  deleteSeatingChart: async (chartId) => {
    setWithEditHistory(set, get, (state) => ({
      seatingCharts: state.seatingCharts.filter((chart) => chart.id !== chartId),
    }))
    await persistCollections(set, get, ['seatingCharts'])
  },

  addTask: async ({ title, date }) => {
    const { activeClassId, activeUtId } = get().ui
    if (!title.trim() || !activeClassId || !activeUtId) return

    const existingTasks = get().tasks.filter(
      (task) => task.classId === activeClassId && task.utId === activeUtId,
    )

    setWithEditHistory(set, get, (state) => ({
      tasks: [
        ...state.tasks,
        {
          id: createId('task'),
          classId: activeClassId,
          utId: activeUtId,
          title: title.trim(),
          date,
          order: existingTasks.length + 1,
        },
      ],
    }))
    await persistCollections(set, get, ['tasks'])
  },

  /**
   * Activa una evidència de Mode aula una sola vegada. L'alumnat present es
   * dona per fet i l'absent queda exempt, de manera que crear la tasca no
   * introdueix cap negatiu de constància abans que el docent revisi excepcions.
   */
  activateClassroomTask: async ({
    applicationId,
    classId,
    date,
    evidenceKey,
    evidenceMode,
    planningUnitId,
    sessionId,
    sessionItemId,
    sourceActivityId,
    studentIds = [],
    absentStudentIds = [],
    title,
    utId,
  }) => {
    const state = get()
    const activation = buildClassroomTaskActivation(state, {
      applicationId,
      classId,
      date,
      evidenceKey,
      evidenceMode,
      planningUnitId,
      sessionId,
      sessionItemId,
      sourceActivityId,
      studentIds,
      absentStudentIds,
      title,
      utId,
    }, createId)
    if (!activation) return null
    const recoveryByStudentId = new Map(state.agendaNotes
      .filter((note) => note.type === 'activityRecovery'
        && note.sessionId === sessionId
        && note.recovery?.status === 'pending'
        && note.recovery.activities?.some((activity) => activity.sourceActivityId === sourceActivityId))
      .map((note) => [note.studentId, note]))
    const records = activation.records.map((record) => {
      const recovery = recoveryByStudentId.get(record.studentId)
      return recovery ? {
        ...record,
        recoveredAt: '',
        recoveryNoteId: recovery.id,
        recoveryPending: true,
        status: 'EXEMPT',
      } : record
    })
    setWithEditHistory(set, get, (current) => ({
      tasks: activation.isNewTask ? [...current.tasks, activation.task] : current.tasks,
      taskRecords: [...current.taskRecords, ...records],
    }))
    await persistCollections(set, get, activation.isNewTask ? ['tasks', 'taskRecords'] : ['taskRecords'])
    return { records, task: activation.task }
  },

  addTasksToClasses: async ({ title, entries }) => {
    if (!title.trim() || entries.length === 0) return

    setWithEditHistory(set, get, (state) => ({
      tasks: [
        ...state.tasks,
        ...entries.map((entry) => {
          const existingTasks = state.tasks.filter(
            (task) => task.classId === entry.classId && task.utId === entry.utId,
          )
          return {
            id: createId('task'),
            classId: entry.classId,
            utId: entry.utId,
            title: title.trim(),
            date: entry.date,
            order: existingTasks.length + 1,
          }
        }),
      ],
    }))
    await persistCollections(set, get, ['tasks'])
  },

  updateTask: async (taskId, patch) => {
    setWithEditHistory(set, get, (state) => ({
      tasks: state.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
    }))
    await persistCollections(set, get, ['tasks'])
  },

  deleteTask: async (taskId) => {
    setWithEditHistory(set, get, (state) => ({
      tasks: state.tasks.filter((task) => task.id !== taskId),
      taskRecords: state.taskRecords.filter((record) => record.taskId !== taskId),
    }))
    await persistCollections(set, get, ['tasks', 'taskRecords'])
  },

  deleteOldTrackingData: async ({ classId, beforeDate } = {}) => {
    const cleanClassId = String(classId || '').trim()
    const cleanBeforeDate = String(beforeDate || '').trim()
    if (!cleanClassId || !cleanBeforeDate) {
      throw new Error('Selecciona una classe i una data límit abans de netejar tasques antigues.')
    }

    const state = get()
    const taskIdsToDelete = new Set(
      state.tasks
        .filter((task) => task.classId === cleanClassId && task.date && task.date < cleanBeforeDate)
        .map((task) => task.id),
    )
    if (taskIdsToDelete.size === 0) return { tasks: 0, taskRecords: 0 }

    const taskRecordCount = state.taskRecords.filter((record) => taskIdsToDelete.has(record.taskId)).length
    set((current) => ({
      tasks: current.tasks.filter((task) => !taskIdsToDelete.has(task.id)),
      taskRecords: current.taskRecords.filter((record) => !taskIdsToDelete.has(record.taskId)),
    }))
    await persistCollections(set, get, ['tasks', 'taskRecords'])
    return { tasks: taskIdsToDelete.size, taskRecords: taskRecordCount }
  },

  resetToSeed: async () => {
    const dataset = normalizeDataset(seedDataset)
    if (cloudSyncTimer) clearTimeout(cloudSyncTimer)
    queuedCloudCollections.clear()
    if (get().cloud.user?.uid) await clearCloudSyncQueue(get().cloud.user.uid)
    await resetDatabase()
    await saveDataset(dataset)
    const ui = getInitialUi(dataset)
    const profile = { defaultSubject: DEMO_SUBJECT }
    const onboarding = { demoMode: true, guideOpen: true, guideMode: 'demo', tutoringGuideSeen: false }
    writePreferences({ ...readPreferences(), ...ui, ...profile, demoMode: true, guideOpen: true, guideMode: 'demo', tutoringGuideSeen: false, backupMeta: null })
    set({ ...dataset, ui, profile, onboarding, backupMeta: null, status: 'ready', error: '' })
  },
}))


// Només accions locals reversibles. Comparticions, qüestionaris remots,
// eliminacions definitives i restauracions de compte tenen un altre contracte.
const reversibleActions = [
  'reorderClass', 'reorderClassToIndex', 'addUt', 'updateUt', 'deleteUt',
  'addClass', 'updateClass', 'updateMark', 'updateMarksBulk', 'updateActionGrades', 'updateActionNote',
  'toggleCompetencyModification', 'setCompetencyModification', 'updateTutorialMark', 'importTutorialMarks',
  'addTutorialRecord', 'updateTutorialRecord', 'deleteTutorialRecord',
  'upsertTutorialRelation', 'importTutorialRelations', 'deleteTutorialRelation',
  'saveTutorialGroupSet', 'updateTutorialGroupMemberRole', 'deleteTutorialGroupSet', 'upsertTutorialSociogramLayout', 'resetTutorialSociogramLayout',
  'toggleTutorialStudentRole', 'updateSeatingNextNotes', 'saveTutorialSeatingPlan', 'updateTutorialSeatingPlan', 'deleteTutorialSeatingPlan',
  'addCompetency', 'updateCompetency', 'deleteCompetency', 'setUtCompetencyActive', 'setClassTransversalCompetencies',
  'saveEvaluationActions', 'copyEvaluationActions', 'addCriterion', 'updateCriterion', 'deleteCriterion', 'copyCompetenciesToUt', 'applySubjectCfnToUt',
  'updateTaskRecord', 'toggleStudentAbsence', 'updateTaskRecordMeta', 'addBehaviorEvent',
  'addAgendaNote', 'updateAgendaNote', 'deleteAgendaNote', 'saveClassroomRecovery', 'cancelClassroomRecovery', 'completeClassroomRecovery',
  'addStudents', 'addStudentsFromText', 'saveClassHalfGroupProposal', 'deleteClassHalfGroupProposal', 'applyClassHalfGroups',
  'updateStudent', 'upsertStudentAntecedent', 'bulkUpsertStudentAntecedents', 'deleteStudentAntecedent',
  'upsertSeatingChart', 'deleteSeatingChart', 'addTask', 'activateClassroomTask', 'addTasksToClasses', 'updateTask', 'deleteTask',
]
const datasetHistoryAdapter = {
  id: 'teacher-dataset',
  readMany: async changes => changes.map(change => useAvaluaproStore.getState()[change.metadata.collection]
    .find(row => row.id === change.metadata.id) || null),
  writeMany: (changes, side) => useAvaluaproStore.getState().applyEditHistoryChanges(changes, side),
}
function setWithEditHistory(set, get, update) {
  const before = get()
  set(update)
  const after = get()
  const sharedClassIds = new Set([...before.classes, ...after.classes]
    .filter(row => row.sharedTutoringSpaceId).map(row => row.id))
  // La cotutoria té revisions i tombstones propis: no prometem una inversió local.
  const touchesSharedData = sharedClassIds.size > 0 && COLLECTIONS.some(collection => before[collection] !== after[collection]
    && [...before[collection], ...after[collection]].some(row => {
      if (!sharedClassIds.has(row.classId || (collection === 'classes' ? row.id : ''))) return false
      const previous = before[collection].find(item => item.id === row.id)
      const next = after[collection].find(item => item.id === row.id)
      return !historyValuesEqual(previous, next)
    }))
  if (touchesSharedData) { editHistory.clear(); return }
  for (const collection of COLLECTIONS) {
    if (before[collection] === after[collection]) continue
    const oldRows = new Map(before[collection].map(row => [row.id, row]))
    const nextRows = new Map(after[collection].map(row => [row.id, row]))
    for (const id of new Set([...oldRows.keys(), ...nextRows.keys()])) {
      editHistory.record(datasetHistoryAdapter, `${collection}:${id}`, oldRows.get(id), nextRows.get(id), { collection, id })
    }
  }
}

const originals = useAvaluaproStore.getState()
useAvaluaproStore.setState(Object.fromEntries(reversibleActions.map(name => [name, (...args) =>
  editHistory.run('Canvi del quadern', async () => {
    return originals[name](...args)
  }),
])))
useAvaluaproStore.subscribe((state, previous) => {
  if (state.cloud.user?.uid !== previous.cloud.user?.uid || state.onboarding.demoMode !== previous.onboarding.demoMode) editHistory.clear()
})
for (const name of ['restoreBackup', 'restoreCloudBackup', 'pullFromCloud', 'deleteClass', 'deleteStudent', 'deleteOldTrackingData', 'resetToSeed', 'startOwnData']) {
  useAvaluaproStore.setState({ [name]: (...args) => { editHistory.clear(); return originals[name](...args) } })
}
