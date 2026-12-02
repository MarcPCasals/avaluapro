import { buildSyntheticSociometricSummary } from './syntheticSociometricSummary.js'
import { TutoringSectionMenu, TutoringSectionHeader } from '../../src/features/tutoring/TutoringSectionMenu'
import { CooperativeRosterLegend } from '../../src/features/tutoring/CooperativeRosterSignals'
import { TutorialPanelsFixture, TutorialFamilyReportFixture } from './TutorialPanelsFixture'
import { TutorialReportsPanel } from '../../src/features/tutoring/TutorialReportsPanel'
import { SeatingNextNotes } from '../../src/features/tutoring/SeatingNextNotes.jsx'
import { EvaluationActionsDemo } from './EvaluationActionsDemo.jsx'
import { TransversalEvaluationDemo } from './TransversalEvaluationDemo.jsx'
import { createHalfGroupProposal } from '../../src/features/tutoring/halfGroupProposalUtils.js'
import { StudentGroupGenderControls } from '../../src/features/students/StudentGroupGenderControls.jsx'
import { SociogramInsights } from '../../src/features/tutoring/SociogramInsights.jsx'
import { buildSocialSubgroups } from '../../src/features/tutoring/sociometricSubgroupUtils.js'
import { TutoringToolHeader } from '../../src/features/tutoring/TutoringToolHeader.jsx'
import { createHalfGroupDraftSession } from '../../src/features/tutoring/halfGroupDraft.js'
import { GroupToolsMenu } from '../../src/features/tutoring/GroupToolsMenu.jsx'
import { TaskDateField } from '../../src/features/tracking/TaskDateField.jsx'
import { getTaskSessionKey } from '../../src/features/tracking/taskSessionChoices.js'
import { HalfGroupsPanel } from '../../src/features/tutoring/HalfGroupsPanel.jsx'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { DatabaseZap, LockKeyhole, RotateCcw, Search, ShieldCheck, WifiOff } from 'lucide-react'
import { createMemoryDataAdapter } from '../../src/data/adapters/createMemoryDataAdapter.js'
import { useDataAdapter } from '../../src/data/adapters/useDataAdapter.js'
import { CrossAnalysisTable } from '../../src/features/analytics/CrossAnalysisTable.jsx'
import { AbsenceControl } from '../../src/features/attendance/AbsenceControl.jsx'
import { EvaluationTable } from '../../src/features/evaluation/EvaluationTable.jsx'
import { SafeAssistanceExportPanel } from '../../src/features/data/SafeAssistanceExportPanel.jsx'
import { StudentOverviewSharingDialog } from '../../src/features/students/StudentOverviewSharingDialog.jsx'
import { StudentOverviewConsultation } from '../../src/features/students/StudentOverviewConsultation.jsx'
import { buildStudentOverviewSnapshot } from '../../src/lib/studentOverviewSharing.js'
import { StudentOverviewTable } from '../../src/features/students/StudentOverviewTable.jsx'
import { TrackingTable } from '../../src/features/tracking/TrackingTable.jsx'
import { SociometricSummaryPanel } from '../../src/features/tutoring/SociometricSummaryPanel.jsx'
import { SeatingPlanBoard } from '../../src/features/tutoring/SeatingPlanBoard.jsx'
import { CooperativeGroupGrid } from '../../src/features/tutoring/CooperativeGroupGrid.jsx'
import { TutorialProfileList } from '../../src/features/tutoring/TutorialProfileList.jsx'
import { getStudentTrackingStats } from '../../src/lib/analytics.js'
import {
  findAbsenceInSlot,
  formatAbsenceDateTime,
  getAbsenceTimeParts,
  getStudentAbsenceHours,
  getStudentAbsenceRecords,
} from '../../src/lib/attendance.js'
import { assistanceDataset } from './assistanceDataset.js'
import { SafeAssistancePackageImportPanel } from './SafeAssistancePackageImportPanel.jsx'

let syntheticShares = []
const syntheticSharingService = {
  listStudentOverviewShares: async (classId) => syntheticShares.filter((share) => share.classId === classId),
  saveStudentOverviewShare: async (value) => {
    const share = { ...value, id: value.id || `synthetic-share-${syntheticShares.length + 1}`, enabled: true, updatedAt: new Date().toISOString() }
    syntheticShares = [share, ...syntheticShares.filter((item) => item.id !== share.id)]
    return share
  },
  revokeStudentOverviewShare: async (id) => { syntheticShares = syntheticShares.map((share) => share.id === id ? { ...share, enabled: false } : share) },
}

const LEVEL_SEQUENCE = ['A', 'B', 'C', 'D']
const assistanceAdapter = createMemoryDataAdapter(assistanceDataset)

function getSyntheticDecision(student, tracking) {
  if (student.evaluation === 'D' && tracking.consistency < 60) {
    return { label: 'Risc combinat', text: 'Prioritzar rendiment i hàbits de treball.', tone: 'danger' }
  }
  if (student.evaluation === 'C' || student.evaluation === 'D') {
    return { label: 'Reforç acadèmic', text: 'Revisar les evidències d’avaluació fictícies.', tone: 'warning' }
  }
  if (tracking.consistency < 60) {
    return { label: 'Hàbit fràgil', text: 'Consolidar la constància abans que baixi el rendiment.', tone: 'habit' }
  }
  return { label: 'Seguiment ordinari', text: 'Sense senyals combinats importants.', tone: 'stable' }
}

function SecurityBadge({ icon: Icon, children }) {
  return (
    <span className="assistance-security-badge">
      <Icon aria-hidden="true" size={16} />
      {children}
    </span>
  )
}

const organizationSurfaces = { 'half-groups': 'half-groups', cooperative: 'groups', seating: 'classroom' }

const syntheticTaskSessions = [
  { date: '2026-10-02', startsAt: '2026-10-02T09:30:00', subgroupId: 'Grup A', timetableSlotId: 'synthetic-a' },
  { date: '2026-10-02', startsAt: '2026-10-02T10:30:00', subgroupId: 'Grup B', timetableSlotId: 'synthetic-b' },
  { date: '2026-10-05', startsAt: '2026-10-05T09:30:00', subgroupId: null, timetableSlotId: 'synthetic-all' },
]

function AssistanceApp() {
  const [taskDemoDate, setTaskDemoDate] = useState('2026-10-02')
  const [taskDemoKey, setTaskDemoKey] = useState('')
  const dataset = useDataAdapter(assistanceAdapter)
  const [syntheticHalfGroupProposals, setSyntheticHalfGroupProposals] = useState({})
  const [syntheticHalfGroups, setSyntheticHalfGroups] = useState({})
  const [syntheticGenders, setSyntheticGenders] = useState({})
  const [activeClassId, setActiveClassId] = useState(dataset.classes[0].id)
  const [activeSurface, setActiveSurface] = useState('overview')
  const [halfGroupDraftSession] = useState(createHalfGroupDraftSession)
  const [halfGroupLocks, setHalfGroupLocks] = useState({})
  const [tutorialEntries, setTutorialEntries] = useState([])
  const [tutorialRecordChanges, setTutorialRecordChanges] = useState({})
  const tutorialSection = activeSurface.startsWith('tutorial-') ? activeSurface.slice('tutorial-'.length) : ''
  const organizationTool = Object.keys(organizationSurfaces).find(tool => organizationSurfaces[tool] === activeSurface)
  const hasGroupDraft = useSyncExternalStore(halfGroupDraftSession.subscribe, () =>
    dataset.classes.some(({ id }) => Boolean(halfGroupDraftSession.read(id).draft)))
  const groupDataChanged = hasGroupDraft || [syntheticHalfGroupProposals, syntheticHalfGroups, syntheticGenders, tutorialRecordChanges]
    .some(values => Object.keys(values).length > 0)
  useEffect(() => {
    if (organizationTool || tutorialSection) document.querySelector('.tutoring-tool-title h2')?.focus()
  }, [organizationTool, tutorialSection, activeClassId])
  const [analysisSortMode, setAnalysisSortMode] = useState('intervention')
  const [tutorialProfileFilter, setTutorialProfileFilter] = useState('all')
  const [selectedTutorialStudentId, setSelectedTutorialStudentId] = useState('')
  const [selectedSociometricStudentId, setSelectedSociometricStudentId] = useState('')
  const [selectedSeatingStudentId, setSelectedSeatingStudentId] = useState('')
  const [seatingVariant, setSeatingVariant] = useState(0)
  const [syntheticSeatingNotes, setSyntheticSeatingNotes] = useState({})
  const [cooperativeVariant, setCooperativeVariant] = useState(0)
  const [selectedCooperativeGroupId, setSelectedCooperativeGroupId] = useState('')
  const [sharingPreview, setSharingPreview] = useState(false)
  const [consultationPreview, setConsultationPreview] = useState(false)
  const [search, setSearch] = useState('')
  const [simulatedAction, setSimulatedAction] = useState('')
  const activeClass = dataset.classes.find((classItem) => classItem.id === activeClassId) || dataset.classes[0]
  const activeClassStudents = useMemo(() => dataset.students
    .filter((student) => student.classId === activeClassId)
    .map((student, index) => ({ ...student, halfGroupLocked: halfGroupLocks[student.id] || false, gender: Object.hasOwn(syntheticGenders, student.id) ? syntheticGenders[student.id] : index % 2 ? 'girl' : 'boy', halfGroup: Object.hasOwn(syntheticHalfGroups, student.id) ? syntheticHalfGroups[student.id] : student.halfGroup, diagnoses: [], name: student.displayName })),
  [activeClassId, dataset.students, syntheticHalfGroups, syntheticGenders, halfGroupLocks])
  const visibleStudents = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('ca')
    return dataset.students.filter((student) => (
      student.classId === activeClassId &&
      (!query || student.displayName.toLocaleLowerCase('ca').includes(query))
    ))
  }, [activeClassId, dataset.students, search])
  const overviewRows = useMemo(() => visibleStudents.map((student, index) => ({
    classroomNotes: index === 0 ? [
      { id: 'synthetic-note-positive', date: '2026-10-08', type: 'positive', text: 'Ha ajudat el grup a completar l’activitat. Exemple fictici.' },
      { id: 'synthetic-note-negative', date: '2026-10-06', type: 'incident', text: 'Ha interromput l’explicació. Exemple fictici.' },
      { id: 'synthetic-note-older', date: '2026-10-02', type: 'positive', text: 'Ha participat amb una bona pregunta. Exemple fictici.' },
    ] : [],
    absenceHours: student.absenceHours,
    absenceRecords: [],
    importantRecords: [],
    latestTeamNote: null,
    latestTrackingNote: student.completedTasks < student.totalTasks
      ? { text: 'Anotació de seguiment completament fictícia.' }
      : null,
    latestTutoringNote: null,
    otherTutorialRecords: [],
    pendingRecords: [],
    profile: {
      evaluation: { grade: student.evaluation },
      incidents: 0,
      tracking: {
        consistency: student.totalTasks > 0
          ? Math.round((student.completedTasks / student.totalTasks) * 100)
          : 0,
        hasTrackingData: student.totalTasks > 0,
        missing: Math.max(0, student.totalTasks - student.completedTasks),
      },
    },
    trackingNotes: [{ id: 'synthetic-tracking', type: 'tracking', date: '2026-10-08', text: 'Seguiment completament fictici.' }],
    tutoringNotes: [],
    records: index === 0 ? [{ id: 'synthetic-agreement', type: 'agreement', date: '2026-10-08', note: 'Acord tutorial fictici: revisar l’organització de les tasques.', followUpDate: '2026-10-15', followUpStatus: 'pending' }] : [],
    student: {
      ...student,
      diagnoses: [],
      name: student.displayName,
    },
  })), [visibleStudents])
  const firstVisibleStudent = visibleStudents[0]
  const evaluationStudents = useMemo(() => visibleStudents.map((student) => ({
    ...student,
    diagnoses: [],
    name: student.displayName,
  })), [visibleStudents])
  const trackingTasks = useMemo(
    () => dataset.trackingTasks.filter((task) => task.classId === activeClassId),
    [activeClassId, dataset.trackingTasks],
  )
  const trackingRows = useMemo(() => evaluationStudents.map((student) => {
    const stats = getStudentTrackingStats(student.id, dataset.trackingRecords, trackingTasks)
    return {
      incidentsCount: 0,
      interventionInsight: null,
      noteState: 'empty',
      positivesCount: 0,
      redPointCount: stats.missing,
      stats,
      student,
      trackingAgendaNotesCount: 0,
    }
  }), [dataset.trackingRecords, evaluationStudents, trackingTasks])
  const currentAbsenceSlot = getAbsenceTimeParts()
  const crossAnalysisRows = useMemo(() => {
    const rows = evaluationStudents.map((student) => {
      const tracking = getStudentTrackingStats(student.id, dataset.trackingRecords, trackingTasks)
      const absenceRecords = getStudentAbsenceRecords(dataset.absenceRecords, student.id, activeClassId)
      const decision = getSyntheticDecision(student, tracking)
      return {
        absenceHours: getStudentAbsenceHours(dataset.absenceRecords, student.id, activeClassId),
        absenceRecords,
        decision,
        evaluationGrade: student.evaluation,
        incidents: student.incidents || 0,
        lowConsistency: tracking.hasTrackingData && tracking.consistency < 60,
        redPointCount: tracking.missing,
        rowTone: decision.tone === 'danger' || decision.tone === 'warning' ? 'risk' : 'stable',
        student,
        tracking,
      }
    })
    return rows.sort((a, b) => analysisSortMode === 'alphabetical'
      ? a.student.name.localeCompare(b.student.name, 'ca', { numeric: true })
      : Number(b.decision.tone === 'danger') - Number(a.decision.tone === 'danger') ||
        b.redPointCount - a.redPointCount ||
        a.tracking.consistency - b.tracking.consistency)
  }, [activeClassId, analysisSortMode, dataset.absenceRecords, dataset.trackingRecords, evaluationStudents, trackingTasks])
  const tutorialProfileRows = useMemo(() => evaluationStudents
    .map((student) => {
      const notDevelopedCount = student.evaluation === 'D' ? 3 : student.evaluation === 'C' ? 1 : 0
      const trackingCount = student.tutorialRecordCount || 0
      const priority = notDevelopedCount * 3 + trackingCount
      return {
        academicSourceLabel: 'Mirada acadèmica fictícia',
        notDevelopedCount,
        priority,
        reportStatus: priority > 0 ? 'Cal revisar' : 'No iniciat',
        student,
        trackingCount,
      }
    })
    .filter((row) => tutorialProfileFilter === 'all' || row.priority > 0)
    .sort((a, b) => b.priority - a.priority || a.student.name.localeCompare(b.student.name, 'ca', { numeric: true })),
  [evaluationStudents, tutorialProfileFilter])
  const selectedTutorialProfile = tutorialProfileRows.find(
    (row) => row.student.id === selectedTutorialStudentId,
  )
  const sociometricSummary = useMemo(
    () => buildSyntheticSociometricSummary(activeClassStudents, dataset.sociometricRelations || []),
    [activeClassStudents, dataset.sociometricRelations],
  )
  const selectedSociometricStudent = sociometricSummary.studentRows.find(
    (row) => row.student.id === selectedSociometricStudentId,
  )
  const seatingSeats = useMemo(() => {
    const orderedRows = [...sociometricSummary.studentRows].sort((a, b) => {
      const categoryOrder = { Rebutjat: 0, Aïllat: 1, Líder: 2, Acceptat: 3, 'Sense dades': 4 }
      return categoryOrder[a.category] - categoryOrder[b.category] ||
        a.student.name.localeCompare(b.student.name, 'ca', { numeric: true })
    })
    const offset = orderedRows.length > 0 ? seatingVariant % orderedRows.length : 0
    const rotatedRows = [...orderedRows.slice(offset), ...orderedRows.slice(0, offset)]
    return Array.from({ length: 20 }, (_, index) => ({
      category: rotatedRows[index]?.category || '',
      column: (index % 5) + 1,
      id: `synthetic-seat-${index + 1}`,
      row: Math.floor(index / 5) + 1,
      student: rotatedRows[index]?.student || null,
    }))
  }, [seatingVariant, sociometricSummary.studentRows])
  const selectedSeatingSeat = seatingSeats.find((seat) => seat.student?.id === selectedSeatingStudentId)
  const cooperativeGroups = useMemo(() => {
    const categoryOrder = { Rebutjat: 0, Aïllat: 1, Líder: 2, Acceptat: 3, 'Sense dades': 4 }
    const orderedRows = [...sociometricSummary.studentRows].sort((a, b) =>
      categoryOrder[a.category] - categoryOrder[b.category] ||
      a.student.name.localeCompare(b.student.name, 'ca', { numeric: true }),
    )
    const offset = orderedRows.length > 0 ? cooperativeVariant % orderedRows.length : 0
    const rotatedRows = [...orderedRows.slice(offset), ...orderedRows.slice(0, offset)]
    const groups = Array.from({ length: 5 }, (_, index) => ({
      id: `synthetic-cooperative-group-${index + 1}`,
      members: [],
      name: `Grup fictici ${index + 1}`,
    }))
    rotatedRows.forEach((row, index) => {
      const performanceLevel = ({ A: 'alt', B: 'mitjà', C: 'baix', D: 'baix' })[row.student.evaluation] || 'sense-dades'
      groups[index % groups.length].members.push({ ...row, performanceLevel })
    })
    return groups.map((group) => {
      const priorityCount = group.members.filter((member) => ['Rebutjat', 'Aïllat'].includes(member.category)).length
      const hasPositiveReference = group.members.some((member) => member.category === 'Líder')
      return {
        ...group,
        alertTone: priorityCount <= 1 ? 'positive' : 'warning',
        status: priorityCount <= 1 ? 'Equilibrat' : 'A revisar',
        tone: priorityCount <= 1 ? 'positive' : 'warning',
        summary: priorityCount === 0
          ? 'Sense alertes sociomètriques simulades.'
          : `${priorityCount} perfil prioritari fictici${priorityCount === 1 ? '' : 's'}.`,
        hasPositiveReference,
        priorityCount,
      }
    })
  }, [cooperativeVariant, sociometricSummary.studentRows])
  const selectedCooperativeGroup = cooperativeGroups.find((group) => group.id === selectedCooperativeGroupId)
  const safeExportDemoState = useMemo(() => ({
    classes: dataset.classes,
    competencies: dataset.evaluationCompetencies.map((competency) => ({ id: competency.id })),
    criteria: dataset.evaluationCompetencies.flatMap((competency) => competency.criteria.map((criterion) => ({
      competencyId: competency.id,
      id: criterion.id,
    }))),
    students: dataset.students,
    tasks: dataset.trackingTasks,
  }), [dataset.classes, dataset.evaluationCompetencies, dataset.students, dataset.trackingTasks])

  function renderSyntheticAbsenceControl(student) {
    const activeRecord = findAbsenceInSlot(
      dataset.absenceRecords,
      student.id,
      activeClassId,
      currentAbsenceSlot.slotKey,
    )
    const totalHours = getStudentAbsenceHours(dataset.absenceRecords, student.id, activeClassId)
    return (
      <AbsenceControl
        activeRecord={activeRecord}
        onToggle={() => {
          assistanceAdapter.toggleAbsence(student.id, activeClassId, currentAbsenceSlot)
          simulateAction('Absència fictícia modificada només a la memòria temporal.')
        }}
        totalHours={totalHours}
      />
    )
  }

  function cycleEvaluation(student) {
    const currentIndex = LEVEL_SEQUENCE.indexOf(student.evaluation)
    assistanceAdapter.setStudentEvaluation(
      student.id,
      LEVEL_SEQUENCE[(currentIndex + 1) % LEVEL_SEQUENCE.length],
    )
  }

  function simulateAction(message) {
    setSimulatedAction(message)
  }

  function openOrganizationTool(tool) {
    setActiveSurface(organizationSurfaces[tool])
    setSelectedCooperativeGroupId('')
    setSelectedSeatingStudentId('')
    setSimulatedAction('')
  }

  function openTutorialSection(section) {
    setActiveSurface(`tutorial-${section}`)
    setSearch('')
    setSimulatedAction('')
  }

  function returnToTutoringHome() {
    setActiveSurface('tutoring')
    setSimulatedAction('')
    requestAnimationFrame(() => document.querySelector(organizationTool
      ? `[data-organize-tool="${organizationTool}"]`
      : `[data-tutoring-section="${tutorialSection}"]`)?.focus())
  }

  function resetGroupState() {
    setTutorialEntries([])
    setTutorialRecordChanges({})
    halfGroupDraftSession.clear()
    setSyntheticHalfGroupProposals({})
    setSyntheticHalfGroups({})
    setHalfGroupLocks({})
    setSyntheticGenders({})
  }

  function loadSafePackage(candidate) {
    const loadedSnapshot = assistanceAdapter.loadSafePackage(candidate)
    resetGroupState()
    setActiveClassId(loadedSnapshot.classes[0].id)
    setSearch('')
    setSelectedTutorialStudentId('')
    setSelectedSociometricStudentId('')
    setSelectedSeatingStudentId('')
    setSelectedCooperativeGroupId('')
    setSimulatedAction('')
  }

  return (
    <main className="assistance-app" data-assistance-environment="synthetic">
      <section className="assistance-lock-banner" aria-label="Entorn d’assistència segur">
        <div className="assistance-lock-copy">
          <span className="assistance-lock-icon" aria-hidden="true">
            <ShieldCheck size={28} />
          </span>
          <div>
            <strong>Entorn d’assistència</strong>
            <span>Dades fictícies · Sense connexió amb el compte real</span>
          </div>
        </div>
        <div className="assistance-security-badges" aria-label="Proteccions actives">
          <SecurityBadge icon={WifiOff}>Xarxa externa bloquejada</SecurityBadge>
          <SecurityBadge icon={DatabaseZap}>Sense IndexedDB real</SecurityBadge>
          <SecurityBadge icon={LockKeyhole}>Canvis temporals</SecurityBadge>
        </div>
      </section>

      <header className="assistance-header">
        <div>
          <p className="assistance-eyebrow">AvaluaPro Assistència</p>
          <h1>Espai segur de comprovació</h1>
          <p>
            Aquesta primera versió demostra l’arrencada aïllada. No importa la botiga real,
            no recupera cap sessió i només utilitza un conjunt sintètic integrat al paquet.
          </p>
        </div>
        <aside className="assistance-dataset-card">
          <span>Origen de les dades</span>
          <strong>{dataset.metadata.label}</strong>
          <small>
            {dataset.students.length} {dataset.students.length === 1 ? 'alumne fictici' : 'alumnes ficticis'} en total
          </small>
          <small>
            {dataset.dirty
              ? `${dataset.pendingChangeCount} ${dataset.pendingChangeCount === 1 ? 'canvi temporal' : 'canvis temporals'}`
              : groupDataChanged || tutorialEntries.length ? 'Canvis temporals de tutoria' : 'Sense canvis temporals'}
          </small>
          <button
            className="assistance-reset-button"
            disabled={!dataset.dirty && !groupDataChanged && !tutorialEntries.length}
            onClick={() => {
              assistanceAdapter.reset()
              resetGroupState()
              setSimulatedAction('')
            }}
            type="button"
          >
            <RotateCcw aria-hidden="true" size={15} />
            Restableix la demostració
          </button>
        </aside>
      </header>

      <section className="assistance-toolbar" aria-label="Controls de la demostració">
        <div className="assistance-toolbar-groups">
          <div className="assistance-view-tabs" role="tablist" aria-label="Pantalles segures">
            <button
              aria-selected={activeSurface === 'overview'}
              className={activeSurface === 'overview' ? 'active' : ''}
              onClick={() => {
                setActiveSurface('overview')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Vista integrada
            </button>
            <button
              aria-selected={activeSurface === 'evaluation'}
              className={activeSurface === 'evaluation' ? 'active' : ''}
              onClick={() => {
                setActiveSurface('evaluation')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Avaluació
            </button>
            <button
              aria-selected={activeSurface === 'tracking'}
              className={activeSurface === 'tracking' ? 'active' : ''}
              onClick={() => {
                setActiveSurface('tracking')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Seguiment
            </button>
            <button
              aria-selected={activeSurface === 'analytics'}
              className={activeSurface === 'analytics' ? 'active' : ''}
              onClick={() => {
                setActiveSurface('analytics')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Analítica
            </button>
            <button
              aria-selected={activeSurface === 'tutoring'}
              className={activeSurface === 'tutoring' ? 'active' : ''}
              onClick={() => {
                const tutoringClass = dataset.classes.find((classItem) => classItem.isTutoringGroup)
                if (tutoringClass) setActiveClassId(tutoringClass.id)
                setActiveSurface('tutoring')
                setSearch('')
                setSelectedTutorialStudentId('')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Tutoria
            </button>
            <button
              aria-selected={activeSurface === 'sociometry'}
              className={activeSurface === 'sociometry' ? 'active' : ''}
              onClick={() => {
                const tutoringClass = dataset.classes.find((classItem) => classItem.isTutoringGroup)
                if (tutoringClass) setActiveClassId(tutoringClass.id)
                setActiveSurface('sociometry')
                setSelectedSociometricStudentId('')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Sociometria
            </button>
            <button
              aria-selected={activeSurface === 'classroom'}
              className={activeSurface === 'classroom' ? 'active' : ''}
              onClick={() => {
                const tutoringClass = dataset.classes.find((classItem) => classItem.isTutoringGroup)
                if (tutoringClass) setActiveClassId(tutoringClass.id)
                setActiveSurface('classroom')
                setSelectedSeatingStudentId('')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Aula
            </button>
            <button
              aria-selected={activeSurface === 'groups'}
              className={activeSurface === 'groups' ? 'active' : ''}
              onClick={() => {
                const tutoringClass = dataset.classes.find((classItem) => classItem.isTutoringGroup)
                if (tutoringClass) setActiveClassId(tutoringClass.id)
                setActiveSurface('groups')
                setSelectedCooperativeGroupId('')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Grups cooperatius
            </button>
            <button
              aria-selected={activeSurface === 'safe-package'}
              className={activeSurface === 'safe-package' ? 'active' : ''}
              onClick={() => {
                setActiveSurface('safe-package')
                setSimulatedAction('')
              }}
              role="tab"
              type="button"
            >
              Paquet
            </button>
          </div>
          {activeSurface !== 'safe-package' && <div className="assistance-class-tabs" role="tablist" aria-label="Grups ficticis">
            {dataset.classes.map((classItem) => (
              <button
                aria-selected={classItem.id === activeClassId}
                className={classItem.id === activeClassId ? 'active' : ''}
                key={classItem.id}
                  onClick={() => {
                  setActiveClassId(classItem.id)
                  setSelectedTutorialStudentId('')
                  setSelectedSociometricStudentId('')
                  setSelectedSeatingStudentId('')
                  setSelectedCooperativeGroupId('')
                  setSimulatedAction('')
                }}
                role="tab"
                type="button"
              >
                {classItem.name}
              </button>
            ))}
          </div>}
        </div>
        {activeSurface !== 'safe-package' && activeSurface !== 'tutoring' && !organizationTool && !tutorialSection && <label className="assistance-search">
          <Search aria-hidden="true" size={18} />
          <span className="sr-only">Cerca un alumne fictici</span>
          <input
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cerca Alumne 01…"
            type="search"
            value={search}
          />
        </label>}
      </section>

      <section className="assistance-panel" data-tutoring-color={organizationTool || tutorialSection || undefined} aria-label={organizationTool ? 'Organització de la classe' : tutorialSection ? 'Tutoria' : undefined} aria-labelledby={organizationTool || tutorialSection ? undefined : 'assistance-class-title'}>
        {!organizationTool && !tutorialSection && <div className="assistance-panel-heading">
          <div>
            <span>{activeSurface === 'safe-package' ? 'Tots els grups sintètics' : activeClass.subject}</span>
            <h2 id="assistance-class-title">
              {activeSurface === 'evaluation'
                ? `Avaluació · ${activeClass.name}`
                : activeSurface === 'tracking'
                  ? `Seguiment · ${activeClass.name}`
                  : activeSurface === 'analytics'
                    ? `Analítica · ${activeClass.name}`
                    : activeSurface === 'tutoring'
                      ? `Tutoria · ${activeClass.name}`
                      : activeSurface === 'sociometry'
                        ? `Sociometria · ${activeClass.name}`
                        : activeSurface === 'safe-package'
                          ? 'Paquet segur fictici'
                          : activeClass.name}
            </h2>
          </div>
          <strong>
            {activeSurface === 'safe-package'
              ? `${dataset.students.length} ${dataset.students.length === 1 ? 'perfil sintètic' : 'perfils sintètics'}`
              : activeSurface === 'tutoring' ? `${activeClassStudents.length} alumnes` : `${visibleStudents.length} files fictícies`}
          </strong>
        </div>}

        {activeSurface === 'tutoring' && <>
          <TutoringSectionMenu available={['evaluation', 'tracking', 'profile', 'student-data']} onOpen={openTutorialSection} />
          <GroupToolsMenu onOpen={openOrganizationTool} />
        </>}
        {activeSurface === 'overview' && <div className="assistance-quick-actions" aria-label="Canvis sintètics ràpids">
          <span>Prova segura sobre la primera fila visible:</span>
          <button
            disabled={!firstVisibleStudent}
            onClick={() => firstVisibleStudent && cycleEvaluation(firstVisibleStudent)}
            type="button"
          >
            Canvia l’avaluació
          </button>
          <button
            disabled={!firstVisibleStudent}
            onClick={() => firstVisibleStudent && assistanceAdapter.setCompletedTasks(
              firstVisibleStudent.id,
              firstVisibleStudent.completedTasks === firstVisibleStudent.totalTasks
                ? 0
                : firstVisibleStudent.completedTasks + 1,
            )}
            type="button"
          >
            Afegeix una tasca feta
          </button>
          <button
            disabled={!firstVisibleStudent}
            onClick={() => firstVisibleStudent && assistanceAdapter.toggleAbsence(
              firstVisibleStudent.id,
              activeClassId,
              currentAbsenceSlot,
            )}
            type="button"
          >
            Alterna l’absència actual
          </button>
        </div>}

        {simulatedAction && (
          <p className="assistance-simulated-action" role="status">{simulatedAction}</p>
        )}

        {activeSurface === 'tutoring' ? null : ['evaluation', 'tracking', 'student-data'].includes(tutorialSection) ? (
          <TutorialPanelsFixture key={`${activeClassId}-${tutorialSection}`} screen={tutorialSection}
            students={activeClassStudents} classLabel={activeClass.name} onBack={returnToTutoringHome}
            onReports={() => openTutorialSection('profile')} onGrade={assistanceAdapter.setStudentEvaluation}
            absenceRecords={dataset.absenceRecords}
            recordChanges={tutorialRecordChanges}
            onUpdateRecord={(id, patch) => setTutorialRecordChanges(current => ({ ...current, [id]: { ...current[id], ...patch } }))}
            onDeleteRecord={id => setTutorialRecordChanges(current => ({ ...current, [id]: null }))}
            addedRecords={tutorialEntries.filter(record => record.classId === activeClassId)}
            onAddRecord={record => setTutorialEntries(current => [...current, {
              ...record, id: crypto.randomUUID(), classId: activeClassId,
            }])} />
        ) : activeSurface === 'safe-package' ? <div className="assistance-safe-package-layout">
          <SafeAssistancePackageImportPanel onLoadPackage={loadSafePackage} />
          <SafeAssistanceExportPanel state={safeExportDemoState} />
        </div> : activeSurface === 'overview' ? <><button type="button" className="primary-action" onClick={() => setSharingPreview(true)}>Provar compartició amb direcció</button>{sharingPreview && <StudentOverviewSharingDialog service={syntheticSharingService} classId={activeClassId} className={activeClass.name} onClose={() => setSharingPreview(false)} getSnapshot={() => buildStudentOverviewSnapshot({ activeClass, rows: overviewRows, showTutoringColumns: true })} />}<button className="primary-action" type="button" onClick={() => setConsultationPreview((value) => !value)}>{consultationPreview ? 'Tornar a la vista docent' : 'Provar consulta de direcció'}</button>{consultationPreview ? <StudentOverviewConsultation snapshot={buildStudentOverviewSnapshot({ activeClass, rows: overviewRows, showTutoringColumns: true })} updatedAt="2026-10-08T10:00:00Z" expiresAtEpochMs={Date.now() + 86400000} /> : <StudentOverviewTable
          onOpenAnnotations={(studentId) => simulateAction(`S’obririen les fonts fictícies de ${studentId}.`)}
          onOpenOtherRecords={(studentId) => simulateAction(`S’obririen els altres registres ficticis de ${studentId}.`)}
          onOpenProfile={(studentId) => simulateAction(`S’obriria el perfil fictici de ${studentId}.`)}
          onOpenRegistry={(studentId) => simulateAction(`S’obriria el registre tutorial fictici de ${studentId}.`)}
          onSavePersonalNotes={(studentId, personalNotes) => {
            assistanceAdapter.setStudentPersonalNotes(studentId, personalNotes)
            simulateAction('Informació general desada només a la memòria temporal.')
          }}
          rows={overviewRows}
          showTutoringColumns={activeClass.isTutoringGroup}
        />}</> : activeSurface === 'evaluation' && new URLSearchParams(window.location.search).has('actions-demo') ? <EvaluationActionsDemo students={evaluationStudents} /> : activeSurface === 'evaluation' ? <>{new URLSearchParams(window.location.search).has('transversal-demo') && <TransversalEvaluationDemo students={evaluationStudents} />}<EvaluationTable
          activeClassId={activeClassId}
          competencies={dataset.evaluationCompetencies}
          marks={dataset.evaluationMarks}
          onOpenAnnotations={(studentId) => simulateAction(`S’obririen les anotacions fictícies de ${studentId}.`)}
          onOpenProfile={(studentId) => simulateAction(`S’obriria el perfil fictici de ${studentId}.`)}
          onOpenReminders={() => simulateAction('S’obririen els recordatoris completament ficticis del grup.')}
          onOpenRubric={(criterionId) => simulateAction(`S’obriria la rúbrica fictícia de ${criterionId}.`)}
          onToggleCompetencyModification={(studentId, competencyId) => simulateAction(
            `Es canviaria la competència fictícia ${competencyId} de ${studentId}.`,
          )}
          onUpdateMark={(studentId, criterionId, value) => {
            assistanceAdapter.setEvaluationMark(studentId, criterionId, value)
            simulateAction('Nota fictícia desada només a la memòria temporal.')
          }}
          renderAbsenceControl={renderSyntheticAbsenceControl}
          students={evaluationStudents}
        /></> : activeSurface === 'tracking' ? <><details><summary>Data d’una tasca · sessions fictícies</summary>
          <TaskDateField date={taskDemoDate} label="Demostració" sessionKey={taskDemoKey} sessions={syntheticTaskSessions}
            onChangeDate={(value) => { setTaskDemoDate(value); setTaskDemoKey('') }}
            onSelectSession={(session) => { setTaskDemoKey(session ? getTaskSessionKey(session) : ''); if (session) setTaskDemoDate(session.date) }} />
        </details><TrackingTable classSessionChoices={syntheticTaskSessions}
          onAddBehavior={(student, type) => simulateAction(`S’afegiria ${type} fictici a ${student.id}.`)}
          onChangeTaskDate={(taskId) => simulateAction(`Es canviaria la data fictícia de ${taskId}.`)}
          onChangeTaskTitle={(taskId) => simulateAction(`Es canviaria el nom fictici de ${taskId}.`)}
          onDeleteTask={(task) => simulateAction(`S’eliminaria la tasca fictícia ${task.id}.`)}
          onMarkVisibleStudentsDone={(taskId) => {
            evaluationStudents.forEach((student) => assistanceAdapter.setTaskStatus(student.id, taskId, 'DONE'))
            simulateAction('Tots els alumnes visibles han quedat com a fets només en memòria.')
          }}
          onOpenAgendaDetail={(studentId) => simulateAction(`S’obriria l’agenda fictícia de ${studentId}.`)}
          onOpenAnnotations={(studentId) => simulateAction(`S’obririen les anotacions fictícies de ${studentId}.`)}
          onOpenProfile={(studentId) => simulateAction(`S’obriria el perfil fictici de ${studentId}.`)}
          onOpenRecordNote={({ student, task }) => simulateAction(`S’editaria la nota fictícia de ${student.id} a ${task.id}.`)}
          onOpenRecordReminder={({ student, task }) => simulateAction(`S’obriria el recordatori fictici de ${student.id} a ${task.id}.`)}
          onOpenRedPoints={(studentId) => simulateAction(`S’obririen els punts vermells ficticis de ${studentId}.`)}
          onOpenReminders={() => simulateAction('S’obririen els recordatoris ficticis del grup.')}
          onOpenTaskNote={(task) => simulateAction(`S’editaria la informació fictícia de ${task.id}.`)}
          onOpenTaskReminder={(task) => simulateAction(`S’obriria el recordatori fictici de ${task.id}.`)}
          onSetTaskStatus={(student, taskId, status) => {
            assistanceAdapter.setTaskStatus(student.id, taskId, status)
            simulateAction('Estat de seguiment desat només a la memòria temporal.')
          }}
          renderAbsenceControl={renderSyntheticAbsenceControl}
          rows={trackingRows}
          taskRecords={dataset.trackingRecords}
          tasks={trackingTasks}
        /></> : activeSurface === 'analytics' ? <CrossAnalysisTable
          onOpenAbsences={(row) => simulateAction(
            row.absenceRecords.length > 0
              ? `${row.student.name}: ${row.absenceRecords.map(formatAbsenceDateTime).join(' · ')}`
              : `${row.student.name}: cap absència fictícia.`,
          )}
          onOpenEvolution={(row) => simulateAction(`S’obriria l’evolució fictícia de ${row.student.id}.`)}
          onOpenInfo={() => simulateAction('La taula creua rendiment, constància, absències i incidències fictícies.')}
          onOpenTrackingEvidence={(row) => simulateAction(`S’obririen les evidències fictícies de ${row.student.id}.`)}
          onSortModeChange={setAnalysisSortMode}
          rows={crossAnalysisRows}
          sortMode={analysisSortMode}
        /> : activeSurface === 'half-groups' ? <>
              <HalfGroupsPanel key={activeClassId} classId={activeClassId} className={activeClass?.name}
                draftSession={halfGroupDraftSession} onBack={returnToTutoringHome} students={activeClassStudents}
                relations={dataset.sociometricRelations || []}
                savedProposals={syntheticHalfGroupProposals[activeClassId] || []}
                onSave={async (proposal) => {
                  const saved = createHalfGroupProposal({ ...proposal, students: activeClassStudents, id: `synthetic-proposal-${Date.now()}`, createdAt: new Date().toISOString() })
                  setSyntheticHalfGroupProposals((current) => ({ ...current, [activeClassId]: [...(current[activeClassId] || []), saved] }))
                  return saved
                }}
                onDelete={async (id) => setSyntheticHalfGroupProposals((current) => ({ ...current, [activeClassId]: (current[activeClassId] || []).filter((proposal) => proposal.id !== id) }))}
                appliedMessage="Mitjos grups ficticis aplicats només en memòria."
                onApply={async (assignments, lockedIds) => {
                  setSyntheticHalfGroups(current => ({ ...current, ...assignments }))
                  setHalfGroupLocks(current => ({
                    ...current, ...Object.fromEntries(activeClassStudents.map(({ id }) => [id, lockedIds.includes(id)])),
                  }))
                }} />
              <details><summary>Dades de l’alumnat fictici</summary>{activeClassStudents.map((student) => <div key={student.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px', borderBottom: '1px solid #e2e8f0', gap: '12px' }}><strong>{student.name}</strong><StudentGroupGenderControls student={student} halfGroups={['Grup A', 'Grup B']} onChange={(patch) => {
                if (Object.hasOwn(patch, 'gender')) setSyntheticGenders((current) => ({ ...current, [student.id]: patch.gender }))
                if (Object.hasOwn(patch, 'halfGroup')) setSyntheticHalfGroups((current) => ({ ...current, [student.id]: patch.halfGroup }))
              }} /></div>)}</details>
            </>
        : activeSurface === 'groups' ? <div className="assistance-cooperative-layout">
          <TutoringToolHeader sectionId="cooperative" title="Grups cooperatius" classLabel={activeClass.name} status="Agrupament completament fictici" onBack={returnToTutoringHome}>
              <button
                onClick={() => {
                  setCooperativeVariant((current) => current + 2)
                  setSelectedCooperativeGroupId('')
                  simulateAction('Nova proposta cooperativa fictícia generada només en memòria.')
                }}
                type="button"
              >
                Nova proposta fictícia
              </button>
          </TutoringToolHeader>
          <section className="assistance-cooperative-main">
            <CooperativeRosterLegend />
            <CooperativeGroupGrid
              groups={cooperativeGroups}
              onSelectGroup={(group) => {
                setSelectedCooperativeGroupId(group.id)
                simulateAction(`Grup cooperatiu fictici seleccionat: ${group.name}.`)
              }}
              selectedGroupId={selectedCooperativeGroupId}
            />
          </section>
          <aside className="assistance-cooperative-preview" aria-live="polite">
            <span>Detall fictici del grup</span>
            {selectedCooperativeGroup ? (
              <>
                <h3>{selectedCooperativeGroup.name}</h3>
                <dl>
                  <div><dt>Membres</dt><dd>{selectedCooperativeGroup.members.length}</dd></div>
                  <div><dt>Estat simulat</dt><dd>{selectedCooperativeGroup.status}</dd></div>
                  <div><dt>Perfils prioritaris ficticis</dt><dd>{selectedCooperativeGroup.priorityCount}</dd></div>
                  <div><dt>Referència positiva simulada</dt><dd>{selectedCooperativeGroup.hasPositiveReference ? 'Sí' : 'No'}</dd></div>
                </dl>
                <p>{selectedCooperativeGroup.summary}</p>
              </>
            ) : <h3>Selecciona un grup fictici</h3>}
            <p>Sense rols, observacions, restriccions, historial, còpia, compartició ni versions desades reals.</p>
          </aside>
        </div> : activeSurface === 'classroom' ? <div className="assistance-seating-layout">
          <TutoringToolHeader sectionId="seating" title="Disposició d’aula" classLabel={activeClass.name} status="Disposició completament fictícia" onBack={returnToTutoringHome}>
              <button
                onClick={() => {
                  setSeatingVariant((current) => current + 3)
                  setSelectedSeatingStudentId('')
                  simulateAction('Alternativa fictícia generada només en memòria.')
                }}
                type="button"
              >
                Genera una alternativa fictícia
              </button>
          </TutoringToolHeader>
          <section className="assistance-seating-main">
            <SeatingNextNotes
              key={activeClassId}
              onSave={async (text) => setSyntheticSeatingNotes((current) => ({ ...current, [activeClassId]: text }))}
              value={syntheticSeatingNotes[activeClassId] || ''}
            />
            <SeatingPlanBoard
              columns={5}
              onSelectSeat={(seat) => {
                setSelectedSeatingStudentId(seat.student?.id || '')
                if (seat.student) simulateAction(`Lloc fictici seleccionat: ${seat.student.name}.`)
              }}
              seats={seatingSeats}
              selectedStudentId={selectedSeatingStudentId}
            />
          </section>
          <aside className="assistance-seating-preview" aria-live="polite">
            <span>Detall del lloc fictici</span>
            {selectedSeatingSeat ? (
              <>
                <h3>{selectedSeatingSeat.student.name}</h3>
                <dl>
                  <div><dt>Posició simulada</dt><dd>Fila {selectedSeatingSeat.row}, taula {selectedSeatingSeat.column}</dd></div>
                  <div><dt>Mig grup</dt><dd>{selectedSeatingSeat.student.halfGroup}</dd></div>
                  <div><dt>Categoria fictícia</dt><dd>{selectedSeatingSeat.category}</dd></div>
                  <div><dt>Suport simulat</dt><dd>{selectedSeatingSeat.student.support}</dd></div>
                </dl>
              </>
            ) : <h3>Selecciona una taula ocupada</h3>}
            <p>Sense fotografies, observacions, restriccions, historial, exportació ni versions desades reals.</p>
          </aside>
        </div> : activeSurface === 'sociometry' ? <div className="assistance-sociometry-layout">
          <section className="assistance-sociometry-main">
            <SociogramInsights key={activeClassId} students={activeClassStudents} rows={sociometricSummary.studentRows}
              metrics={{ ...sociometricSummary.metrics, rejectionDensity: Math.round(sociometricSummary.studentRows.reduce((total, row) => total + row.avoidReceived, 0) / Math.max(1, activeClassStudents.length * (activeClassStudents.length - 1)) * 100) }}
              subgroups={buildSocialSubgroups(activeClassStudents, (dataset.sociometricRelations || []).map((relation) => ({ ...relation, type: relation.type === 'positive' ? 'friendship' : relation.type })))}
              hasRelations={sociometricSummary.metrics.hasSocialEvidence} onSelectStudent={setSelectedSociometricStudentId} />
            <SociometricSummaryPanel
              categoryRows={sociometricSummary.categoryRows}
              eyebrow="Lectura sintètica"
              metrics={sociometricSummary.metrics}
              notice="Totes les relacions d’aquesta lectura són inventades i només formen part del paquet de demostració."
              title="Indicadors sociomètrics ficticis"
            />
            <article className="assistance-sociometry-table-card">
              <header>
                <div>
                  <span>Mapa fictici del grup</span>
                  <h3>Lectura per alumne</h3>
                </div>
                <strong>{sociometricSummary.relationCount} relacions inventades</strong>
              </header>
              <div className="assistance-sociometry-table" role="list">
                {sociometricSummary.studentRows.map((row) => (
                  <button
                    aria-pressed={row.student.id === selectedSociometricStudentId}
                    className={row.student.id === selectedSociometricStudentId ? 'selected' : ''}
                    data-sociometric-student-row={row.student.id}
                    key={row.student.id}
                    onClick={() => {
                      setSelectedSociometricStudentId(row.student.id)
                      simulateAction(`Lectura sociomètrica fictícia seleccionada: ${row.student.name}.`)
                    }}
                    role="listitem"
                    type="button"
                  >
                    <strong>{row.student.name}</strong>
                    <span data-unknown={row.category === 'Sense dades' || undefined}>{row.category}</span>
                    <small>{row.positiveReceived} eleccions · {row.avoidReceived} rebuigs</small>
                  </button>
                ))}
              </div>
            </article>
          </section>
          <aside className="assistance-sociometry-preview" aria-live="polite">
            <span>Detall fictici</span>
            {selectedSociometricStudent ? (
              <>
                <h3>{selectedSociometricStudent.student.name}</h3>
                <dl>
                  <div><dt>Categoria simulada</dt><dd data-unknown={selectedSociometricStudent.category === 'Sense dades' || undefined}>{selectedSociometricStudent.category}</dd></div>
                  <div><dt>Eleccions rebudes</dt><dd>{selectedSociometricStudent.positiveReceived}</dd></div>
                  <div><dt>Rebuigs rebuts</dt><dd>{selectedSociometricStudent.avoidReceived}</dd></div>
                  <div><dt>Parelles recíproques del grup</dt><dd>{sociometricSummary.reciprocalPairCount}</dd></div>
                </dl>
              </>
            ) : <h3>Selecciona un alumne fictici</h3>}
            <p>Sense qüestionaris públics, enllaços, respostes reals, notes lliures ni sincronització.</p>
          </aside>
        </div> : <div className="tutorial-profile-panel">
          <TutoringSectionHeader sectionId="profile" classLabel={activeClass.name} onBack={returnToTutoringHome} />
          <TutorialReportsPanel key={activeClassId}
            familyReport={<TutorialFamilyReportFixture students={activeClassStudents} classLabel={activeClass.name} />}
            individualProfiles={<div className="assistance-tutoring-layout">
          <article className="assistance-tutoring-card">
            <div className="assistance-tutoring-heading">
              <div>
                <h3>Fitxes individuals</h3>
              </div>
            </div>
            <label className="tutorial-report-search"><Search aria-hidden="true" size={17} />
              <input type="search" aria-label="Cercar un alumne per preparar l’informe" value={search}
                placeholder="Cercar un alumne" onChange={event => setSearch(event.target.value)} />
            </label>
            <details className="tutorial-report-list-filters">
              <summary>Filtres de la llista{tutorialProfileFilter !== 'all' && ' · actius'}</summary>
              <div className="tutorial-profile-filter-tabs" aria-label="Filtre d’informes tutorials ficticis">
                <button
                  aria-pressed={tutorialProfileFilter === 'priority'}
                  className={tutorialProfileFilter === 'priority' ? 'active' : ''}
                  onClick={() => setTutorialProfileFilter('priority')}
                  type="button"
                >
                  Prioritaris
                </button>
                <button
                  aria-pressed={tutorialProfileFilter === 'all'}
                  className={tutorialProfileFilter === 'all' ? 'active' : ''}
                  onClick={() => setTutorialProfileFilter('all')}
                  type="button"
                >
                  Tots
                </button>
              </div>
            </details>
            <TutorialProfileList
              emptyText="Aquest filtre no té cap alumne fictici."
              onSelectProfile={(row) => {
                setSelectedTutorialStudentId(row.student.id)
                simulateAction(`Perfil tutorial fictici seleccionat: ${row.student.name}.`)
              }}
              rows={tutorialProfileRows}
              selectedStudentId={selectedTutorialStudentId}
            />
          </article>
          <aside className="assistance-tutoring-preview" aria-live="polite">
            {selectedTutorialProfile ? (
              <>
                <span>Vista prèvia fictícia</span>
                <h3>{selectedTutorialProfile.student.name}</h3>
                <dl>
                  <div><dt>Suport simulat</dt><dd>{selectedTutorialProfile.student.support}</dd></div>
                  <div><dt>Competències no assolides</dt><dd>{selectedTutorialProfile.notDevelopedCount}</dd></div>
                  <div><dt>Registres tutorials</dt><dd>{selectedTutorialProfile.trackingCount}</dd></div>
                  <div><dt>Estat</dt><dd>{selectedTutorialProfile.reportStatus}</dd></div>
                </dl>
                <p>No conté diagnòstics, comentaris familiars ni informació personal real.</p>
              </>
            ) : (
              <>
                <span>Vista prèvia fictícia</span>
                <h3>Selecciona un alumne</h3>
                <p>Aquí només apareixerà una síntesi generada amb dades integrades de demostració.</p>
              </>
            )}
          </aside>
            </div>}
          />
        </div>}
      </section>
    </main>
  )
}

export default AssistanceApp
