import { useState } from 'react'
import './tutoringSections.css'

export function TutorialReportsPanel({ familyReport, individualProfiles }) {
  const [view, setView] = useState('family')

  return <div className="tutorial-reports-workspace" data-tutoring-color="profile">
    <nav className="tutoring-view-switch" aria-label="Tipus d’informe tutorial">
      <button type="button" aria-pressed={view === 'family'} onClick={() => setView('family')}>Reunió amb les famílies</button>
      <button type="button" aria-pressed={view === 'profiles'} onClick={() => setView('profiles')}>Fitxes individuals</button>
    </nav>
    <section hidden={view !== 'family'} className="tutorial-family-reports" aria-label="Informes semestrals per a les famílies">
      <h3>Informe semestral per a la reunió amb la família</h3>
      {familyReport}
    </section>
    <div hidden={view !== 'profiles'}>{individualProfiles}</div>
  </div>
}
