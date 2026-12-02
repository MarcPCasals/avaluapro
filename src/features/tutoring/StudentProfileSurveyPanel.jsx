import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Check,
  Clipboard,
  ClipboardList,
  ExternalLink,
  Eye,
  Loader2,
  MonitorSmartphone,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  UsersRound,
} from 'lucide-react'
import { StudentProfileResponsesView } from './StudentProfileResponsesView'
import { Modal } from '../../components/Modal'
import {
  createStudentProfileSurveyDocument,
  deleteStudentProfileSurveyDocument,
  deleteStudentProfileSurveyResponse,
  listStudentProfileSurveyResponses,
  listStudentProfileSurveysForUser,
  markStudentProfileResponseReviewed,
  subscribeToStudentProfileSurveyResponses,
  updateStudentProfileSurveyResponse,
  updateStudentProfileSurveyStatus,
} from '../../lib/firebase'
import { subscribeWithSingleTabLeader } from '../../lib/singleTabResource'
import { StudentProfilePublicForm } from './StudentProfilePublicForm'
import {
  STUDENT_PROFILE_FORM_VERSION,
  STUDENT_PROFILE_PRIVACY_NOTICE_VERSION,
  buildStudentProfileClassPortrait,
  getStudentProfilePriorityFlags,
  getStudentProfileSurveyCanonicalClassId,
  getStudentProfileSurveyClassIds,
} from './studentProfileQuestionnaire'

const SURVEY_DURATION_MS = 7 * 24 * 60 * 60 * 1000

const ANSWER_GROUPS = [
  {
    title: 'Dades personals',
    fields: [
      ['birthDate', 'Data de naixement'], ['birthPlace', 'Lloc de naixement'], ['address', 'Adreça'],
      ['address2', 'Segona adreça'],
      ['parish', 'Parròquia'], ['parishOther', 'Un altre lloc'], ['homePhone', 'Telèfon de casa'],
    ],
  },
  {
    title: 'Responsables',
    guardianGroups: [
      {
        title: 'Primer responsable',
        fields: [
          ['guardian1Name', 'Nom i cognoms'], ['guardian1Relationship', 'Vincle'],
          ['guardian1Phone', 'Telèfon'], ['guardian1Profession', 'Professió'],
          ['guardian1Workplace', 'Lloc de treball'],
        ],
      },
      {
        title: 'Segon responsable',
        fields: [
          ['guardian2Name', 'Nom i cognoms'], ['guardian2Relationship', 'Vincle'],
          ['guardian2Phone', 'Telèfon'], ['guardian2Profession', 'Professió'],
          ['guardian2Workplace', 'Lloc de treball'],
        ],
      },
    ],
  },
  {
    title: 'Família i llengües',
    fields: [
      ['siblingCount', 'Nombre de germans/es'], ['siblingsDetails', 'Germans/es'],
      ['householdMembers', 'Amb qui viu'], ['householdOther', 'Altres persones'],
      ['familyLanguages', 'Llengües familiars'], ['familyLanguageOther', 'Una altra llengua'],
      ['familySituation', 'Situació familiar'], ['familySituationDetails', 'Explicació'],
    ],
  },
  {
    title: 'Salut, benestar i seguiments',
    fields: [
      ['healthSituation', 'Situació de salut'], ['healthDetails', 'Detall de salut'],
      ['medicalPlan', 'Pauta, medicació o informe'], ['medicalPlanDetails', 'Detall de la pauta'],
      ['currentSupports', 'Suports o seguiments actuals'], ['currentSupportOther', 'Un altre suport'],
    ],
  },
  {
    title: 'Trajectòria i activitats',
    fields: [
      ['previousSchool', 'Escola anterior'], ['previousSchoolOther', 'Una altra escola'],
      ['repeatedCourse', 'Ha repetit curs'], ['repeatedCourseDetails', 'Curs repetit'],
      ['previousSchoolSupport', 'Ha rebut suport escolar'], ['schoolSupportTypes', 'Tipus de suport'],
      ['schoolSupportOther', 'Un altre suport escolar'], ['extracurricularActivities', 'Activitats extraescolars'],
      ['reinforcementActivities', 'Reforç escolar'], ['breakPreferences', 'Preferències al pati'],
      ['homeDeviceAccess', 'Dispositius per estudiar a casa'], ['homeMobileCount', 'Mòbils disponibles'],
      ['homeTabletCount', 'iPads o tauletes disponibles'], ['homeComputerCount', 'Ordinadors disponibles'],
      ['breakPreferenceOther', 'Una altra preferència'], ['classFriendIds', 'Amistats a classe'],
      ['schoolFriends', 'Amistats en altres classes del centre'],
    ],
  },
  {
    title: 'Aprenentatge i veu de l’alumne',
    fields: [
      ['learningHelps', 'Què l’ajuda a aprendre'], ['learningHelpOther', 'Una altra ajuda'],
      ['workPreferences', 'Com prefereix treballar'], ['helpSeeking', 'Què fa quan no entén alguna cosa'],
      ['learningChallenges', 'Què li costa més'], ['tutorExpectations', 'Què espera del tutor/a'],
      ['studentMessage', 'Missatge per al tutor/a'],
    ],
  },
]

const ANSWER_LABELS = {
  no: 'No',
  yes: 'Sí',
  unknown: 'No ho sap',
  none: 'No indica cap situació',
  explain: 'Vol explicar una situació',
  talk: 'Prefereix parlar-ne personalment',
}

function getAcademicYear(date = new Date()) {
  const year = date.getFullYear()
  const startYear = date.getMonth() >= 7 ? year : year - 1
  return `${startYear}-${startYear + 1}`
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('ca-AD', { dateStyle: 'medium' }).format(date)
}

function formatDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('ca-AD', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatAnswer(value, studentNamesById = {}) {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number' && value === 0) return ''
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (entry && typeof entry === 'object') {
          return [entry.activity, entry.hours ? `${entry.hours} h/setmana` : ''].filter(Boolean).join(' · ')
        }
        return studentNamesById[entry] || ANSWER_LABELS[entry] || entry
      })
      .filter(Boolean)
      .join(', ')
  }
  return ANSWER_LABELS[value] || String(value)
}

function formatResponseCount(count) {
  return `${count} ${count === 1 ? 'resposta' : 'respostes'}`
}

function PriorityFlag({ expanded, flag, onToggle }) {
  if (!flag.detail) return <span className={flag.tone}>{flag.label}</span>

  return (
    <button
      aria-expanded={expanded}
      className={`${flag.tone}${expanded ? ' expanded' : ''}`}
      onClick={onToggle}
      title="Clica per veure el detall"
      type="button"
    >
      {flag.label}
    </button>
  )
}

function PortraitBarChart({ data, multiple = false, onSelectRow, tone = 'teal', title }) {
  const visibleRows = [...data.rows]
    .filter((row) => row.count > 0)
    .sort((first, second) => second.count - first.count || first.label.localeCompare(second.label, 'ca'))

  return (
    <article className={`student-profile-portrait-chart tone-${tone}`}>
      <header>
        <h4>{title}</h4>
        <span>{formatResponseCount(data.answeredCount)}</span>
      </header>
      {visibleRows.length === 0 ? (
        <p className="student-profile-portrait-empty">Encara no hi ha respostes per representar.</p>
      ) : (
        <div className="student-profile-portrait-bars">
          {visibleRows.map((row) => (
            <button className="student-profile-portrait-bar" key={row.value} onClick={() => onSelectRow?.({ data, row, title })} type="button">
              <div><span>{row.label}</span><strong>{row.count} · {row.percentage} %</strong></div>
              <span aria-label={`${row.label}: ${row.percentage} %`} className="student-profile-portrait-track" role="img">
                <span style={{ width: `${row.percentage}%` }} />
              </span>
            </button>
          ))}
        </div>
      )}
      {multiple && data.answeredCount > 0 && <small>Es podien marcar diverses opcions; els percentatges poden sumar més del 100 %.</small>}
    </article>
  )
}

function StudentProfileClassPortrait({ onOpenResponse, responses, totalStudents }) {
  const [expandedPriorityKey, setExpandedPriorityKey] = useState('')
  const [selectedBreakdown, setSelectedBreakdown] = useState(null)
  const portrait = useMemo(
    () => buildStudentProfileClassPortrait(responses, totalStudents),
    [responses, totalStudents],
  )
  const attentionResponses = useMemo(
    () => responses
      .map((response) => ({ ...response, priorityFlags: getStudentProfilePriorityFlags(response.answers || {}) }))
      .filter((response) => response.priorityFlags.length > 0),
    [responses],
  )
  const coverageTone = portrait.coverage.percentage < 50 ? 'low' : portrait.coverage.percentage < 80 ? 'medium' : 'high'
  const responsesById = useMemo(
    () => new Map(responses.map((response) => [response.id || response.studentId, response])),
    [responses],
  )
  const openBreakdown = ({ data, row, title }) => {
    const matchingResponses = (data.responseIdsByValue?.[row.value] || [])
      .map((responseId) => responsesById.get(responseId))
      .filter(Boolean)
      .sort((first, second) => String(first.studentName || '').localeCompare(String(second.studentName || ''), 'ca'))
    setSelectedBreakdown({ matchingResponses, row, title })
  }

  return (
    <section className="student-profile-portrait">
      <header className="student-profile-portrait-heading">
        <div>
          <span className="section-kicker"><BarChart3 size={17} />Retrat inicial de la tutoria</span>
          <h3>Una primera lectura del grup</h3>
          <p>Preferències i condicions declarades per l’alumnat. Són orientacions inicials, no diagnòstics.</p>
        </div>
        <div className={`student-profile-portrait-coverage ${coverageTone}`}>
          <strong>{portrait.coverage.percentage} %</strong>
          <span>{portrait.coverage.responseCount} de {portrait.coverage.totalStudents} fitxes</span>
        </div>
      </header>

      <div className="student-profile-portrait-progress" aria-label={`${portrait.coverage.percentage} % de fitxes rebudes`}>
        <span style={{ width: `${portrait.coverage.percentage}%` }} />
      </div>

      {portrait.coverage.responseCount === 0 ? (
        <div className="student-profile-portrait-no-data">
          <Sparkles size={22} />
          <div><strong>El retrat apareixerà quan arribi la primera fitxa.</strong><span>Els gràfics s’actualitzaran amb les respostes vigents.</span></div>
        </div>
      ) : (
        <>
          {portrait.coverage.percentage < 50 && (
            <div className="student-profile-portrait-warning"><AlertTriangle size={18} />Lectura provisional: encara ha respost menys de la meitat del grup.</div>
          )}
          <div className="student-profile-portrait-section-title">
            <Sparkles size={19} />
            <div><h4>Com aprèn i treballa el grup</h4><p>Dades per variar les explicacions, la pràctica i l’organització de l’aula.</p></div>
          </div>
          <div className="student-profile-portrait-grid featured">
            <PortraitBarChart data={portrait.learningHelps} multiple onSelectRow={openBreakdown} title="Què ajuda a aprendre" />
            <PortraitBarChart data={portrait.workPreferences} multiple onSelectRow={openBreakdown} tone="blue" title="Com prefereixen treballar" />
            <PortraitBarChart data={portrait.helpSeeking} onSelectRow={openBreakdown} tone="amber" title="Què fan quan no entenen alguna cosa" />
          </div>

          <div className="student-profile-portrait-section-title secondary">
            <MonitorSmartphone size={19} />
            <div><h4>Context inicial del grup</h4><p>Procedència, diversitat lingüística i condicions per fer feina digital.</p></div>
          </div>
          <div className="student-profile-portrait-grid">
            <PortraitBarChart data={portrait.devices} onSelectRow={openBreakdown} tone="violet" title="Dispositius disponibles per estudiar" />
            <PortraitBarChart data={portrait.previousSchools} onSelectRow={openBreakdown} tone="rose" title="Escola de procedència" />
            <PortraitBarChart data={portrait.familyLanguages} multiple onSelectRow={openBreakdown} tone="green" title="Llengües habituals a casa" />
          </div>

          <div className="student-profile-portrait-section-title secondary">
            <CalendarClock size={19} />
            <div><h4>Temps fora de l’aula i interessos</h4><p>Activitats, reforç, hores declarades i preferències durant el pati.</p></div>
          </div>
          <div className="student-profile-portrait-grid extended">
            <PortraitBarChart data={portrait.extracurriculars} onSelectRow={openBreakdown} tone="blue" title="Fan activitats extraescolars" />
            <PortraitBarChart data={portrait.reinforcement} onSelectRow={openBreakdown} tone="amber" title="Fan reforç escolar" />
            <PortraitBarChart data={portrait.weeklyCommitment} onSelectRow={openBreakdown} tone="violet" title="Dedicació setmanal indicada" />
            <PortraitBarChart data={portrait.breakPreferences} multiple onSelectRow={openBreakdown} tone="teal" title="Què els agrada fer al pati" />
          </div>

          <section className="student-profile-private-actions">
            <header>
              <div><Lock size={20} /><div><h4>Atenció tutorial privada</h4><p>Senyals declarats que convé revisar individualment. No formen part dels gràfics del grup.</p></div></div>
              <strong>{attentionResponses.length} {attentionResponses.length === 1 ? 'alumne' : 'alumnes'}</strong>
            </header>
            {attentionResponses.length === 0 ? (
              <div className="student-profile-private-empty"><Check size={18} />No hi ha cap senyal prioritari declarat a les fitxes rebudes.</div>
            ) : (
              <div className="student-profile-private-list">
                {attentionResponses.map((response) => {
                  const responseKey = response.id || response.studentId
                  const expandedFlag = response.priorityFlags.find((flag) => `${responseKey}:${flag.id}` === expandedPriorityKey)
                  return (
                  <article className={response.reviewedAt ? 'reviewed' : ''} key={responseKey}>
                    <div>
                      <strong>{response.studentName || 'Alumne'}</strong>
                      <span>{response.reviewedAt ? 'Fitxa revisada' : 'Pendent de revisar'}</span>
                    </div>
                    <div className="student-profile-private-flags">
                      {response.priorityFlags.map((flag) => {
                        const flagKey = `${responseKey}:${flag.id}`
                        return <PriorityFlag expanded={expandedPriorityKey === flagKey} flag={flag} key={flag.id} onToggle={() => setExpandedPriorityKey((current) => current === flagKey ? '' : flagKey)} />
                      })}
                    </div>
                    <button className="secondary-action compact" onClick={() => onOpenResponse(response.id)} type="button"><Eye size={16} />Veure fitxa</button>
                    {expandedFlag && <div className="student-profile-priority-detail"><strong>{expandedFlag.label}</strong><p>{expandedFlag.detail}</p></div>}
                  </article>
                )})}
              </div>
            )}
          </section>

          {selectedBreakdown && (
            <Modal onClose={() => setSelectedBreakdown(null)} size="sm" title={`${selectedBreakdown.title}: ${selectedBreakdown.row.label}`}>
              <div className="student-profile-breakdown-list">
                <p>{selectedBreakdown.matchingResponses.length} {selectedBreakdown.matchingResponses.length === 1 ? 'alumne' : 'alumnes'} en aquesta opció:</p>
                {selectedBreakdown.matchingResponses.map((response) => (
                  <button key={response.id || response.studentId} onClick={() => { setSelectedBreakdown(null); onOpenResponse(response.id || response.studentId) }} type="button">
                    <strong>{response.studentName || 'Alumne'}</strong><Eye size={16} />
                  </button>
                ))}
              </div>
            </Modal>
          )}
        </>
      )}
    </section>
  )
}

function StudentProfileResponseModal({ onClose, onDelete, onReview, onSave, response, studentNamesById, survey }) {
  const answers = response.answers || {}
  const flags = getStudentProfilePriorityFlags(answers)
  const [busy, setBusy] = useState('')
  const [editing, setEditing] = useState(false)
  const [expandedFlagId, setExpandedFlagId] = useState('')

  if (editing) {
    return (
      <Modal onClose={() => setEditing(false)} panelClassName="student-profile-response-modal student-profile-edit-modal" size="xl" title={`Editar fitxa: ${response.studentName}`}>
        <StudentProfilePublicForm
          editResponse={response}
          editSurvey={survey}
          onCancelEdit={() => setEditing(false)}
          onSaveEdit={async (nextAnswers) => {
            setBusy('edit')
            try {
              await onSave(nextAnswers)
              setEditing(false)
            } finally {
              setBusy('')
            }
          }}
        />
      </Modal>
    )
  }

  const handleReview = async () => {
    setBusy('review')
    try {
      await onReview(!response.reviewedAt)
    } finally {
      setBusy('')
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`Eliminar la resposta de ${response.studentName}? L’alumne podrà tornar a respondre.`)) return
    setBusy('delete')
    try {
      await onDelete()
    } finally {
      setBusy('')
    }
  }

  return (
    <Modal onClose={onClose} panelClassName="student-profile-response-modal" size="xl" title={`Fitxa tutorial: ${response.studentName}`}>
      <div className="student-profile-response-meta">
        <span>Declarada per l’alumne</span>
        <span>Enviada {formatDate(response.submittedAt)}</span>
        <strong className={response.reviewedAt ? 'reviewed' : 'pending'}>
          {response.reviewedAt ? `Revisada ${formatDate(response.reviewedAt)}` : 'Pendent de revisar'}
        </strong>
      </div>

      <section className="student-profile-priority-summary">
        <header><ShieldAlert size={21} /><h3>Resum essencial</h3></header>
        <div className="student-profile-priority-flags">
          {flags.length === 0 ? <span className="ok"><Check size={16} />Sense alertes declarades</span> : flags.map((flag) => <PriorityFlag expanded={expandedFlagId === flag.id} flag={flag} key={flag.id} onToggle={() => setExpandedFlagId((current) => current === flag.id ? '' : flag.id)} />)}
        </div>
        {flags.find((flag) => flag.id === expandedFlagId)?.detail && <div className="student-profile-priority-detail"><strong>{flags.find((flag) => flag.id === expandedFlagId).label}</strong><p>{flags.find((flag) => flag.id === expandedFlagId).detail}</p></div>}
        <div className="student-profile-priority-grid">
          <article><span>Primer responsable</span><strong>{answers.guardian1Name || 'No indicat'}</strong><small>{[answers.guardian1Relationship, answers.guardian1Phone].filter(Boolean).join(' · ')}</small></article>
          <article><span>Llengües familiars</span><strong>{formatAnswer(answers.familyLanguages) || 'No indicades'}</strong></article>
          <article><span>Suports</span><strong>{formatAnswer(answers.currentSupports) || 'No indicats'}</strong><small>{formatAnswer(answers.schoolSupportTypes)}</small></article>
          <article><span>Veu de l’alumne</span><strong>{answers.studentMessage || answers.tutorExpectations || 'Sense missatge afegit'}</strong></article>
        </div>
      </section>

      <div className="student-profile-response-sections">
        {ANSWER_GROUPS.map((group) => {
          if (group.guardianGroups) {
            const visibleGuardians = group.guardianGroups
              .map((guardian) => ({
                ...guardian,
                visibleFields: guardian.fields
                  .map(([key, label]) => ({ key, label, value: formatAnswer(answers[key], studentNamesById) }))
                  .filter((field) => field.value),
              }))
              .filter((guardian) => guardian.visibleFields.length > 0)
            if (visibleGuardians.length === 0) return null
            return (
              <section className="student-profile-response-guardian-section" key={group.title}>
                <h3>{group.title}</h3>
                <div className="student-profile-response-guardians">
                  {visibleGuardians.map((guardian) => (
                    <article key={guardian.title}>
                      <h4>{guardian.title}</h4>
                      <dl>
                        {guardian.visibleFields.map((field) => (
                          <div key={field.key}><dt>{field.label}</dt><dd>{field.value}</dd></div>
                        ))}
                      </dl>
                    </article>
                  ))}
                </div>
              </section>
            )
          }
          const visibleFields = group.fields
            .map(([key, label]) => ({ key, label, value: formatAnswer(answers[key], studentNamesById) }))
            .filter((field) => field.value)
          if (visibleFields.length === 0) return null
          return (
            <section key={group.title}>
              <h3>{group.title}</h3>
              <div>
                {visibleFields.map((field) => <article key={field.key}><span>{field.label}</span><strong>{field.value}</strong></article>)}
              </div>
            </section>
          )
        })}
      </div>

      <div className="modal-actions student-profile-response-actions">
        <button className="secondary-action" disabled={Boolean(busy)} onClick={() => setEditing(true)} type="button"><Pencil size={17} />Editar resposta</button>
        <button className="primary-action" disabled={busy === 'review'} onClick={handleReview} type="button">
          {busy === 'review' ? <Loader2 className="spin-icon" size={17} /> : response.reviewedAt ? <RotateCcw size={17} /> : <Check size={17} />}
          {response.reviewedAt ? 'Marcar com a pendent' : 'Marcar com a revisada'}
        </button>
        <button className="danger-action" disabled={busy === 'delete'} onClick={handleDelete} type="button">
          {busy === 'delete' ? <Loader2 className="spin-icon" size={17} /> : <Trash2 size={17} />}
          Eliminar resposta
        </button>
        <small>Només els tutors autoritzats de la tutoria poden veure o gestionar aquesta fitxa.</small>
      </div>
    </Modal>
  )
}

export function StudentProfileSurveyPanel(props) {
  return <StudentProfileSurveyWorkspace key={`${props.activeClass?.id || ''}-${props.cloud.user?.uid || ''}`} {...props} />
}

function StudentProfileSurveyWorkspace({ activeClass, classStudents, cloud, onSyncFriendships }) {
  const [view, setView] = useState('responses')
  const [surveyLoad, setSurveyLoad] = useState('loading')
  const [surveyRetry, setSurveyRetry] = useState(0)
  const [failedResponseSurveyId, setFailedResponseSurveyId] = useState('')
  const activeSurveyRef = useRef('')

  const [surveys, setSurveys] = useState([])
  const [selectedSurveyId, setSelectedSurveyId] = useState('')
  const [responses, setResponses] = useState([])
  const [selectedResponseId, setSelectedResponseId] = useState('')
  const [busy, setBusy] = useState('')
  const [confirmDeleteSurvey, setConfirmDeleteSurvey] = useState(false)
  const [message, setMessage] = useState('')
  const [nowEpochMs, setNowEpochMs] = useState(() => Date.now())
  const [loadedResponsesSurveyId, setLoadedResponsesSurveyId] = useState('')
  const [sociogramStatus, setSociogramStatus] = useState(null)
  const suppressFriendshipSyncRef = useRef('')

  const surveyClassIds = useMemo(
    () => getStudentProfileSurveyClassIds(activeClass, cloud.sharedTutoringSpaces || []),
    [activeClass, cloud.sharedTutoringSpaces],
  )
  const classSurveys = useMemo(
    () => surveys.filter((survey) => surveyClassIds.includes(survey.classId)),
    [surveyClassIds, surveys],
  )
  const selectedSurvey = classSurveys.find((survey) => survey.id === selectedSurveyId) || classSurveys[0] || null
  const surveyStudents = selectedSurvey?.studentOptions?.length ? selectedSurvey.studentOptions : classStudents
  const responsesReady = Boolean(selectedSurvey && loadedResponsesSurveyId === selectedSurvey.id)
  const selectedResponse = responsesReady && responses.find(response => (response.id || response.studentId) === selectedResponseId)
  const isExpired = selectedSurvey?.expiresAtEpochMs && nowEpochMs >= selectedSurvey.expiresAtEpochMs
  const publicUrl = selectedSurvey
    ? `${window.location.origin}${import.meta.env.BASE_URL}?student-profile=${selectedSurvey.id}`
    : ''

  const refreshSurveys = async () => {
    if (!cloud.user?.uid) return
    const nextSurveys = await listStudentProfileSurveysForUser(cloud.user.uid)
    setNowEpochMs(Date.now())
    setSurveys(nextSurveys)
    const nextClassSurveys = nextSurveys.filter((survey) => surveyClassIds.includes(survey.classId))
    setSelectedSurveyId((current) => nextClassSurveys.some((survey) => survey.id === current) ? current : nextClassSurveys[0]?.id || '')
  }

  const refreshResponses = async (surveyId = selectedSurvey?.id) => {
    if (!surveyId) {
      setResponses([])
      setLoadedResponsesSurveyId('')
      return []
    }
    const nextResponses = await listStudentProfileSurveyResponses(surveyId)
    if (activeSurveyRef.current !== surveyId) return nextResponses
    setFailedResponseSurveyId('')
    setResponses(nextResponses)
    setLoadedResponsesSurveyId(surveyId)
    return nextResponses
  }

  useEffect(() => {
    let cancelled = false
    if (!cloud.user?.uid) return undefined
    listStudentProfileSurveysForUser(cloud.user.uid)
      .then((nextSurveys) => {
        if (cancelled) return
        setSurveyLoad('ready')
        setNowEpochMs(Date.now())
        setSurveys(nextSurveys)
        const nextClassSurveys = nextSurveys.filter((survey) => surveyClassIds.includes(survey.classId))
        setSelectedSurveyId((current) => nextClassSurveys.some((survey) => survey.id === current) ? current : nextClassSurveys[0]?.id || '')
      })
      .catch((error) => {
        if (!cancelled) {
          setSurveyLoad('failed')
          setMessage(error.message || 'No s’han pogut carregar els formularis tutorials.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [cloud.user?.uid, surveyClassIds, surveyRetry])

  useEffect(() => {
    if (!selectedSurvey?.id || !cloud.user?.uid) return undefined
    const surveyId = selectedSurvey.id
    activeSurveyRef.current = surveyId
    const unsubscribe = subscribeWithSingleTabLeader({
      onError: error => {
        if (activeSurveyRef.current !== surveyId) return
        setFailedResponseSurveyId(surveyId)
        setMessage(error.message || 'No s’han pogut carregar les respostes.')
      },
      onPayload: (nextResponses) => {
        if (activeSurveyRef.current !== surveyId) return
        setFailedResponseSurveyId('')
        setResponses(nextResponses)
        setLoadedResponsesSurveyId(surveyId)
      },
      scope: `student-profile-responses:${cloud.user.uid}:${surveyId}`,
      start: ({ emit, fail }) => subscribeToStudentProfileSurveyResponses(surveyId, emit, fail),
    })
    return () => {
      activeSurveyRef.current = ''
      unsubscribe()
    }
  }, [cloud.user?.uid, selectedSurvey?.id])

  useEffect(() => {
    if (
      !selectedSurvey?.id ||
      loadedResponsesSurveyId !== selectedSurvey.id ||
      suppressFriendshipSyncRef.current === selectedSurvey.id ||
      typeof onSyncFriendships !== 'function'
    ) {
      return undefined
    }

    let cancelled = false
    const timer = window.setTimeout(() => {
      onSyncFriendships({ responses, survey: selectedSurvey })
        .then((stats) => {
          if (!cancelled) setSociogramStatus({ ...stats, surveyId: selectedSurvey.id })
        })
        .catch((error) => {
          if (!cancelled) {
            setMessage(error.message || 'Les amistats no s’han pogut incorporar al sociograma inicial.')
          }
        })
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [loadedResponsesSurveyId, onSyncFriendships, responses, selectedSurvey])

  const handleCreate = async () => {
    if (!activeClass || classStudents.length === 0 || !cloud.user) return
    setBusy('create')
    setMessage('')
    try {
      const nowDate = new Date()
      const expiresAtEpochMs = nowDate.getTime() + SURVEY_DURATION_MS
      const sharedSpace = (cloud.sharedTutoringSpaces || []).find(
        (space) => space.id === activeClass.sharedTutoringSpaceId,
      )
      const canonicalClassId = getStudentProfileSurveyCanonicalClassId(
        activeClass,
        cloud.sharedTutoringSpaces || [],
      )
      const survey = await createStudentProfileSurveyDocument({
        survey: {
          academicYear: getAcademicYear(nowDate),
          classId: canonicalClassId,
          className: activeClass.name,
          createdAt: nowDate.toISOString(),
          expiresAt: new Date(expiresAtEpochMs).toISOString(),
          expiresAtEpochMs,
          formVersion: STUDENT_PROFILE_FORM_VERSION,
          id: `profile_${crypto.randomUUID()}`,
          memberUids: [
            cloud.user.uid,
            ...(activeClass.sharedTutoringMemberUids || []),
            ...(sharedSpace?.memberUids || []),
          ],
          ownerUid: cloud.user.uid,
          privacyNoticeVersion: STUDENT_PROFILE_PRIVACY_NOTICE_VERSION,
          responseCount: 0,
          status: 'active',
          studentOptions: classStudents.map((student) => ({ id: student.id, name: student.name })),
          updatedAt: nowDate.toISOString(),
        },
        user: cloud.user,
      })
      await refreshSurveys()
      setSelectedSurveyId(survey.id)
      setResponses([])
      setMessage('Formulari creat. L’enllaç compartit estarà actiu durant 7 dies.')
    } catch (error) {
      setMessage(error.message || 'No s’ha pogut crear el formulari tutorial.')
    } finally {
      setBusy('')
    }
  }

  const handleToggleStatus = async () => {
    if (!selectedSurvey) return
    setBusy('status')
    try {
      const nextStatus = selectedSurvey.status === 'active' && !isExpired ? 'closed' : 'active'
      const expiresAtEpochMs = nextStatus === 'active' ? Date.now() + SURVEY_DURATION_MS : selectedSurvey.expiresAtEpochMs
      await updateStudentProfileSurveyStatus({
        expiresAt: new Date(expiresAtEpochMs).toISOString(),
        expiresAtEpochMs,
        status: nextStatus,
        surveyId: selectedSurvey.id,
      })
      await refreshSurveys()
      setMessage(nextStatus === 'active' ? 'Formulari reobert durant 7 dies.' : 'Formulari tancat.')
    } catch (error) {
      setMessage(error.message || 'No s’ha pogut canviar l’estat del formulari.')
    } finally {
      setBusy('')
    }
  }

  const handleCopy = async () => {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      setMessage('Enllaç compartit copiat.')
    } catch {
      setMessage('No s’ha pogut copiar automàticament. Pots seleccionar l’enllaç i copiar-lo.')
    }
  }

  const handleRefreshResponses = async () => {
    setBusy('responses')
    setMessage('')
    try {
      const nextResponses = await refreshResponses()
      const latestResponse = nextResponses.at(-1)
      setMessage(
        `Comprovació directa amb Firebase completada: ${formatResponseCount(nextResponses.length)} ${nextResponses.length === 1 ? 'registrada' : 'registrades'}${
          latestResponse?.submittedAt ? `. L’última va arribar el ${formatDateTime(latestResponse.submittedAt)}` : ''
        }.`,
      )
    } catch (error) {
      setMessage(error.message || 'No s’han pogut comprovar les respostes directament a Firebase.')
    } finally {
      setBusy('')
    }
  }

  const handleDeleteSurvey = async () => {
    if (!selectedSurvey || selectedSurvey.ownerUid !== cloud.user?.uid) return
    setBusy('delete-survey')
    try {
      suppressFriendshipSyncRef.current = selectedSurvey.id
      await deleteStudentProfileSurveyDocument({ surveyId: selectedSurvey.id })
      setResponses([])
      setLoadedResponsesSurveyId('')
      setSelectedSurveyId('')
      await refreshSurveys()
      setMessage('Formulari i respostes eliminats.')
    } catch (error) {
      suppressFriendshipSyncRef.current = ''
      setMessage(error.message || 'No s’ha pogut eliminar el formulari.')
    } finally {
      setBusy('')
      setConfirmDeleteSurvey(false)
    }
  }

  const handleReviewResponse = async (reviewed) => {
    if (!selectedSurvey || !selectedResponse) return
    await markStudentProfileResponseReviewed({
      reviewed,
      studentId: selectedResponse.studentId,
      surveyId: selectedSurvey.id,
      user: cloud.user,
    })
    await refreshResponses(selectedSurvey.id)
    setSelectedResponseId(selectedResponse.id)
  }

  const handleDeleteResponse = async () => {
    if (!selectedSurvey || !selectedResponse) return
    await deleteStudentProfileSurveyResponse({
      studentId: selectedResponse.studentId,
      surveyId: selectedSurvey.id,
    })
    setSelectedResponseId('')
    await refreshResponses(selectedSurvey.id)
    setMessage(`Resposta de ${selectedResponse.studentName} eliminada. Ja pot tornar a respondre.`)
  }

  const handleUpdateResponse = async (answers) => {
    if (!selectedSurvey || !selectedResponse || !cloud.user) return
    await updateStudentProfileSurveyResponse({
      answers,
      studentId: selectedResponse.studentId,
      surveyId: selectedSurvey.id,
      user: cloud.user,
    })
    await refreshResponses(selectedSurvey.id)
    setSelectedResponseId(selectedResponse.id)
    setMessage(`Canvis de la fitxa de ${selectedResponse.studentName} desats. La fitxa torna a estar pendent de revisió.`)
  }

  return (
    <section className="student-profile-survey-panel">
      <nav className="tutoring-view-switch" aria-label="Vistes de dades de l’alumnat">
        {[['responses', 'Respostes'], ['portrait', 'Retrat del grup'], ['manage', 'Gestionar formulari']].map(([id, label]) =>
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
      </nav>
      {message && <div role="status" className="student-profile-manager-message"><AlertTriangle size={18} />{message}</div>}
      {selectedSurvey && view !== 'manage' && <p className="student-profile-survey-context">Formulari {selectedSurvey.academicYear} · {formatDate(selectedSurvey.createdAt)}</p>}
      {view === 'manage' && <>
        <button className="primary-action" disabled={!cloud.user || classStudents.length === 0 || busy === 'create'} onClick={handleCreate} type="button">
          {busy === 'create' ? <Loader2 className="spin-icon" size={17} /> : <Plus size={17} />}Crear formulari
        </button>
        {classSurveys.length > 0 && (
          <label className="student-profile-survey-selector">
            Historial de formularis
            <select
              onChange={(event) => {
                setSelectedResponseId('')
                setMessage('')
                setFailedResponseSurveyId('')
                setConfirmDeleteSurvey(false)
                setResponses([])
                setLoadedResponsesSurveyId('')
                setSociogramStatus(null)
                setSelectedSurveyId(event.target.value)
              }}
              value={selectedSurvey?.id || ''}
            >
              {classSurveys.map((survey) => <option key={survey.id} value={survey.id}>{survey.academicYear} · {formatDate(survey.createdAt)} · {survey.status === 'active' && nowEpochMs < survey.expiresAtEpochMs ? 'Actiu' : 'Tancat'}</option>)}
            </select>
          </label>
        )}
        {selectedSurvey && <>
          <div className="student-profile-survey-status-grid">
            <article><span>Estat</span><strong className={selectedSurvey.status === 'active' && !isExpired ? 'positive' : ''}>{selectedSurvey.status === 'active' && !isExpired ? 'Actiu' : isExpired ? 'Caducat' : 'Tancat'}</strong></article>
            <article><span>Caducitat</span><strong>{formatDate(selectedSurvey.expiresAt)}</strong></article>
          </div>
          <label className="student-profile-public-link">Enllaç compartit<input readOnly value={publicUrl} /></label>
          <div className="student-profile-manager-actions">
            <button className="primary-action" disabled={!publicUrl || selectedSurvey.status !== 'active' || isExpired} onClick={handleCopy} type="button"><Clipboard size={17} />Copiar enllaç</button>
            <button className="secondary-action" disabled={!publicUrl} onClick={() => window.open(publicUrl, '_blank', 'noopener,noreferrer')} type="button"><ExternalLink size={17} />Obrir formulari</button>
            <button className="secondary-action" disabled={busy === 'status'} onClick={handleToggleStatus} type="button"><Lock size={17} />{selectedSurvey.status === 'active' && !isExpired ? 'Tancar' : 'Reobrir 7 dies'}</button>
            {selectedSurvey.ownerUid === cloud.user?.uid && <button className="danger-action" disabled={busy === 'delete-survey'} onClick={() => setConfirmDeleteSurvey(true)} type="button"><Trash2 size={17} />Eliminar formulari</button>}
          </div>
        </>}
      </>}
      {!selectedSurvey ? (
        !cloud.user ? <p role="status">Inicia sessió per consultar els formularis de la tutoria.</p>
        : surveyLoad === 'loading' ? <p role="status">Carregant els formularis de la tutoria…</p>
        : surveyLoad === 'failed' ? <button type="button" className="secondary-action" onClick={() => { setSurveyLoad('loading'); setMessage(''); setSurveyRetry(value => value + 1) }}>Tornar a carregar els formularis</button>
        : <div className="empty-state student-profile-manager-empty"><ClipboardList size={26} /><strong>Encara no hi ha cap formulari per a aquesta tutoria.</strong>
          {view !== 'manage' && <button type="button" className="secondary-action" onClick={() => setView('manage')}>Gestionar formulari</button>}</div>
      ) : view !== 'manage' && (
        !responsesReady ? <div role="status">{failedResponseSurveyId === selectedSurvey.id
          ? <button className="secondary-action" type="button" disabled={busy === 'responses'} onClick={handleRefreshResponses}>Tornar a carregar les respostes</button>
          : 'Carregant les respostes del formulari…'}</div>
        : view === 'responses' ? <StudentProfileResponsesView key={selectedSurvey.id} students={surveyStudents} responses={responses}
            onOpenResponse={setSelectedResponseId} onRefresh={handleRefreshResponses} refreshing={busy === 'responses'} />
        : <>
          <StudentProfileClassPortrait
            onOpenResponse={setSelectedResponseId}
            responses={responses}
            totalStudents={surveyStudents.length}
          />

          <div className="student-profile-sociogram-status">
            <UsersRound size={20} />
            <div>
              <strong>Sociograma inicial connectat</strong>
              <span>
                {responses.length === 0
                  ? 'S’actualitzarà automàticament quan arribin respostes amb amistats de la classe.'
                  : sociogramStatus?.surveyId === selectedSurvey.id
                    ? `${sociogramStatus.importedRelationCount} vincles d’amistat incorporats a partir de ${sociogramStatus.responseCount} respostes.`
                    : 'Actualitzant els vincles d’amistat amb les respostes rebudes…'}
              </span>
            </div>
          </div>

        </>
      )}

      {selectedResponse && selectedSurvey && (
        <StudentProfileResponseModal
          onClose={() => setSelectedResponseId('')}
          onDelete={handleDeleteResponse}
          onReview={handleReviewResponse}
          onSave={handleUpdateResponse}
          response={selectedResponse}
          studentNamesById={Object.fromEntries(surveyStudents.map((student) => [student.id, student.name]))}
          survey={selectedSurvey}
        />
      )}

      {confirmDeleteSurvey && selectedSurvey && (
        <Modal onClose={() => setConfirmDeleteSurvey(false)} size="sm" title="Eliminar aquest formulari?">
          <p>S’eliminaran el formulari i totes les respostes que contingui. Aquesta acció no es pot desfer.</p>
          <div className="modal-actions">
            <button className="secondary-action" disabled={busy === 'delete-survey'} onClick={() => setConfirmDeleteSurvey(false)} type="button">Cancel·lar</button>
            <button className="danger-action" disabled={busy === 'delete-survey'} onClick={handleDeleteSurvey} type="button">
              {busy === 'delete-survey' ? <Loader2 className="spin-icon" size={17} /> : <Trash2 size={17} />}
              Eliminar definitivament
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
