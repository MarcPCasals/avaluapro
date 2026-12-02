import { useState } from 'react'
import { GRADE_OPTIONS, gradeClassName } from '../../lib/grades'
import { ChevronRight } from 'lucide-react'
import { TutoringToolHeader } from './TutoringToolHeader'
import './TutorialEvaluationWorkspace.css'

function PriorityList({ priorities, onOpenStudent }) {
  return (
    <ul className="tutorial-evaluation-priorities">
      {priorities.map(({ id, name, reasons, sourceLabel }) => (
        <li key={id}>
          <button type="button" onClick={() => onOpenStudent(id)} aria-label={`Obrir la fitxa de ${name}`}>
            <span>
              <strong>{name}</strong>
              <small>{[...reasons, sourceLabel].filter(Boolean).join(' · ')}</small>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function TutorialEvaluationWorkspace({
  classLabel,
  onBack,
  onReports,
  onOpenStudent,
  summary,
  filterLabel = '',
  groupFilters,
  renderDetails,
  renderGrades,
}) {
  const [view, setView] = useState('group')
  const { studentCount, currentStudentCount, antecedentStudentCount, studentsWithData, evaluatedCount, notDevelopedCount, gradeCounts, priorities } = summary
  const academicStudentCount = currentStudentCount + antecedentStudentCount

  return (
    <section className="tutorial-evaluation-panel" data-tour="tutoring-evaluation-panel" data-tutoring-color="evaluation">
      <TutoringToolHeader sectionId="evaluation" title="Avaluació tutorial" classLabel={classLabel} status="Últimes dades disponibles" onBack={onBack}>
        {onReports && <button type="button" onClick={onReports}>Veure informes</button>}
      </TutoringToolHeader>

      <div role="group" aria-label="Vista d’avaluació" className="tutoring-view-switch">
        <button type="button" aria-pressed={view === 'group'} onClick={() => setView('group')}>Veure el grup</button>
        <button type="button" aria-pressed={view === 'grades'} onClick={() => setView('grades')}>Posar notes</button>
      </div>

      {view === 'group' ? (
        <section className="tutorial-evaluation-group" data-tour="tutoring-group-diagnosis" aria-label="Diagnòstic del grup">
          {groupFilters && (
            <details className="tutorial-evaluation-disclosure tutorial-evaluation-filters">
              <summary>Filtrar per àrea o assignatura{filterLabel && <span>{filterLabel}</span>}</summary>
              {groupFilters}
              <p>El filtre s’aplica a les dades acadèmiques. Els registres de seguiment són els de tota la classe.</p>
            </details>
          )}
          {studentCount === 0 ? (
            <p className="tutorial-evaluation-empty">Aquesta classe encara no té alumnat vinculat.</p>
          ) : (
            <>
              <div className="tutorial-evaluation-overview">
                <section>
                  <h3>Cobertura acadèmica</h3>
                  <strong>{academicStudentCount} de {studentCount} alumnes</strong>
                  <p>{currentStudentCount} amb notes actuals · {antecedentStudentCount} només amb antecedents</p>
                </section>
                <section>
                  <h3>Resultats D o NA</h3>
                  <strong>{evaluatedCount ? `${notDevelopedCount} de ${evaluatedCount}` : 'Sense qualificacions'}</strong>
                  {evaluatedCount > 0 && <p>{Math.round((notDevelopedCount / evaluatedCount) * 100)} % dels resultats acadèmics disponibles</p>}
                </section>
                {evaluatedCount > 0 && (
                  <ul className="tutorial-evaluation-grade-distribution" aria-label="Distribució dels resultats acadèmics">
                    {GRADE_OPTIONS.filter(Boolean).map(grade => (
                      <li className={gradeClassName(grade)} key={grade}>{grade} · {gradeCounts[grade]}</li>
                    ))}
                  </ul>
                )}
              </div>

              <section className="tutorial-evaluation-priority-panel" aria-label="Alumnes a prioritzar">
                <div className="tutorial-evaluation-section-heading">
                  <h3>Alumnes a prioritzar</h3>
                  {studentsWithData > 0 && <span>{priorities.length} de {studentsWithData} amb dades</span>}
                </div>
                {priorities.length > 0 ? (
                  <>
                    <PriorityList priorities={priorities.slice(0, 6)} onOpenStudent={onOpenStudent} />
                    {priorities.length > 6 && (
                      <details className="tutorial-evaluation-disclosure">
                        <summary>Veure la resta ({priorities.length - 6})</summary>
                        <PriorityList priorities={priorities.slice(6)} onOpenStudent={onOpenStudent} />
                      </details>
                    )}
                  </>
                ) : (
                  <p className="tutorial-evaluation-empty">{studentsWithData > 0
                    ? 'Cap alumne amb criteris de prioritat entre els que tenen dades.'
                    : 'Encara no hi ha notes ni registres de seguiment per valorar prioritats en aquesta selecció.'}</p>
                )}
              </section>
            </>
          )}
          {studentCount > 0 && renderDetails && (
            <details className="tutorial-evaluation-disclosure tutorial-evaluation-detail">
              <summary>Detall de resultats per àrea i assignatura</summary>
              {renderDetails()}
            </details>
          )}
        </section>
      ) : renderGrades?.()}
    </section>
  )
}
