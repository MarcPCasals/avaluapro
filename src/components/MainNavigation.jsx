import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  BookOpenText,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  TableProperties,
  UsersRound,
} from 'lucide-react'
import { Modal } from './Modal'
import { ContextualTab } from './ContextualHelp'
import { buildStudentProfiles, hasMinimumTrackingActivities } from '../lib/analytics'
import { getUnreadTutoringCoordinationItems } from '../lib/tutoringCoordination'
import { useAvaluaproStore } from '../store/useAvaluaproStore'

const optionalModes = [
  { id: 'agenda', label: 'Agenda', icon: CalendarDays, optional: true, help: 'Organitza l’horari, les sessions i la cronologia real de classe. També permet obrir el Mode aula i reajustar activitats sense modificar la programació original.' },
  { id: 'planning', label: 'Programació', icon: BookOpenText, optional: true, help: 'Crea i ordena les unitats de programació, connecta-les amb grups i prepara les activitats que després es distribueixen a l’Agenda.' },
]

const coreModes = [
  { id: 'evaluation', label: 'Avaluació', icon: TableProperties, help: 'Registra evidències per criteris i competències, consulta l’evolució de cada alumne i obtén la lectura global de la UT activa.' },
  { id: 'tracking', label: 'Seguiment', icon: ClipboardCheck, help: 'Controla tasques fetes, incompletes o no fetes, incidències i anotacions quotidianes de l’alumnat.' },
  { id: 'students', label: 'Alumnes', icon: UsersRound, help: 'Consulta la visió integrada de cada alumne i accedeix a les seves dades, antecedents, perfil, tutoria i registres relacionats.' },
]

const insights = [
  { id: 'dashboard', label: 'Estadístiques', icon: BarChart3, help: 'Creua rendiment, constància, absències i comportament per detectar prioritats docents i patrons del grup.' },
]

const tutoringHelp = 'Reuneix l’avaluació tutorial, el seguiment, les relacions del grup, els informes, la coordinació amb el cotutor i la planificació de les classes de tutoria.'

function getUrgentProfiles(state) {
  const { activeClassId, activeUtId } = state.ui
  const profiles = buildStudentProfiles(state, activeClassId, activeUtId)

  return profiles
    .map((profile) => {
      const reasons = []
      const hasEnoughTrackingActivities = hasMinimumTrackingActivities(profile.tracking)
      if (profile.evaluation.score > 0 && profile.evaluation.score <= 1.5) {
        reasons.push(`Rendiment alarmant: ${profile.evaluation.grade} (${profile.evaluation.score.toFixed(2)}).`)
      } else if (profile.evaluation.score > 0 && profile.evaluation.score <= 2) {
        reasons.push(`Rendiment baix: ${profile.evaluation.grade} (${profile.evaluation.score.toFixed(2)}).`)
      }
      if (hasEnoughTrackingActivities && profile.tracking.consistency < 55) {
        reasons.push(`Constància molt baixa: ${profile.tracking.consistency}% a la UT activa.`)
      }
      if (profile.redPointCount >= 3) {
        reasons.push(`${profile.redPointCount} punts vermells acumulats per tasques.`)
      }
      if (profile.incidents >= 2) {
        reasons.push(`${profile.incidents} incidències de comportament registrades.`)
      }
      if (
        profile.evaluation.score > 0 &&
        profile.evaluation.score <= 2 &&
        hasEnoughTrackingActivities &&
        profile.tracking.consistency < 70
      ) {
        reasons.push('Combina baix rendiment amb constància irregular: convé mirar-lo primer.')
      }

      return { ...profile, reasons }
    })
    .filter((profile) => profile.reasons.length > 0)
    .sort((a, b) => b.reasons.length - a.reasons.length || a.student.name.localeCompare(b.student.name, 'ca'))
}

function UrgentModal({ profiles, onClose }) {
  return (
    <Modal onClose={onClose} size="lg" title="Alumnes urgents">
      <div className="urgent-modal">
        <p>
          Aquesta llista combina senyals de rendiment, constància i comportament. Serveix per detectar alumnes que
          convé mirar abans que es converteixi en un problema més gran.
        </p>
        {profiles.length === 0 ? (
          <div className="urgent-empty-state">
            <CheckCircle2 size={22} />
            <strong>No hi ha alumnes urgents ara mateix.</strong>
            <span>Quan apareguin notes molt baixes, baixa constància o acumulació de notes a l’agenda, sortiran aquí.</span>
          </div>
        ) : (
          <div className="urgent-student-list">
            {profiles.map((profile) => (
              <article key={profile.student.id}>
                <div>
                  <strong>{profile.student.name}</strong>
                  <span>{profile.student.halfGroup || 'Sense mig grup'}</span>
                </div>
                <ul>
                  {profile.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

export function MainNavigation({ optionalModulesEnabled = true }) {
  const [showUrgent, setShowUrgent] = useState(false)
  const state = useAvaluaproStore()
  const { activeClassId, activeMode, activeInsight } = useAvaluaproStore((state) => state.ui)
  const setActiveMode = useAvaluaproStore((state) => state.setActiveMode)
  const setActiveInsight = useAvaluaproStore((state) => state.setActiveInsight)
  const onboarding = useAvaluaproStore((state) => state.onboarding)
  const activeClass = useAvaluaproStore((state) => state.classes.find((classItem) => classItem.id === activeClassId))
  const urgentProfiles = useMemo(() => getUrgentProfiles(state), [state])
  const tutoringUnreadCount = useMemo(
    () =>
      getUnreadTutoringCoordinationItems(
        state.cloud.tutoringCoordinationItems,
        state.cloud.tutoringCoordinationMemberStates,
        state.cloud.user?.uid,
      ).length,
    [
      state.cloud.tutoringCoordinationItems,
      state.cloud.tutoringCoordinationMemberStates,
      state.cloud.user?.uid,
    ],
  )
  const hasTutoringMode = Boolean(activeClass?.isTutoringGroup || activeClass?.subject === 'Tutoria')
  const modes = optionalModulesEnabled ? [...optionalModes, ...coreModes] : coreModes
  const hasOptionalModules = optionalModulesEnabled
  const handleOpenTutoring = () => {
    useAvaluaproStore.getState().setActiveTutoringPanel('home')
    setActiveMode('tutoring')
    if (!onboarding.tutoringGuideSeen) {
      useAvaluaproStore.getState().openGuide('tutoring')
    }
  }
  return (
    <div
      className={`main-navigation ${hasOptionalModules ? 'has-optional-modules' : ''}`}
      data-tour="main-navigation"
    >
      <div className="mode-tabs">
        {modes.map((mode) => {
          const Icon = mode.icon
          const tab = (
            <ContextualTab
              className={`mode-tab ${mode.optional ? `optional ${mode.id}` : ''} ${activeMode === mode.id ? 'active' : ''}`}
              help={mode.help}
              helpTitle={mode.label}
              key={mode.id}
              onClick={() => setActiveMode(mode.id)}
              type="button"
            >
              <Icon size={18} />
              {mode.label}
            </ContextualTab>
          )
          return mode.id === 'students' ? (
            <div className="student-navigation-group" key={mode.id}>
              {tab}
              {urgentProfiles.length > 0 && (
                <button
                  aria-label={`Urgent: ${urgentProfiles.length} alumnes per revisar`}
                  className="urgent-tab has-items urgent-icon-button"
                  data-tour="urgent-button"
                  onClick={() => setShowUrgent(true)}
                  title={`Urgent: ${urgentProfiles.length} alumnes per revisar`}
                  type="button"
                >
                  <AlertTriangle aria-hidden="true" size={20} />
                </button>
              )}
            </div>
          ) : tab
        })}
      </div>
      <div className="insight-tabs">
        {insights.map((insight) => {
          const Icon = insight.icon
          return (
            <ContextualTab
              className={`insight-tab ${activeMode === 'analytics' && activeInsight === insight.id ? 'active' : ''}`}
              help={insight.help}
              helpTitle={insight.label}
              key={insight.id}
              onClick={() => {
                setActiveInsight(insight.id)
                setActiveMode('analytics')
              }}
              type="button"
            >
              <Icon size={18} />
              {insight.label}
            </ContextualTab>
          )
        })}
        {hasTutoringMode && (
          <ContextualTab
            className={`insight-tab tutoring-tab ${activeMode === 'tutoring' ? 'active' : ''} ${
              tutoringUnreadCount > 0 ? 'has-coordination-items' : ''
            }`}
            data-tour="tutoring-mode-button"
            help={tutoringHelp}
            helpTitle="Mode tutoria"
            onClick={handleOpenTutoring}
            type="button"
            wrapperClassName="has-contextual-badge"
          >
            <GraduationCap size={18} />
            Mode tutoria
            {tutoringUnreadCount > 0 && <span className="tutoring-mode-badge">{tutoringUnreadCount}</span>}
          </ContextualTab>
        )}
      </div>
      {showUrgent && <UrgentModal profiles={urgentProfiles} onClose={() => setShowUrgent(false)} />}
    </div>
  )
}
