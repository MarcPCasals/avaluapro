import { AgendaActivityAdditionFixture } from './src/AgendaActivityAdditionFixture.jsx'
import { AgendaMultipleActivitiesFixture } from './src/AgendaMultipleActivitiesFixture.jsx'
import { SemesterReportsFixture } from './src/SemesterReportsFixture.jsx'
import { AgendaContentRefreshFixture } from './src/AgendaContentRefreshFixture.jsx'
import { EditHistoryFixture } from './src/EditHistoryFixture.jsx'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PlanningDirectionFixture } from './src/PlanningDirectionFixture.jsx'
import { PlannedAbsencesFixture } from './src/PlannedAbsencesFixture.jsx'
import AssistanceApp from './src/AssistanceApp.jsx'
import './src/assistance.css'
import { installAssistanceRuntimeBoundary } from './src/secureRuntime.js'

installAssistanceRuntimeBoundary()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {new URLSearchParams(window.location.search).has('agenda-add-activities-demo') ? <AgendaActivityAdditionFixture /> : new URLSearchParams(window.location.search).has('agenda-multiple-activities-demo') ? <AgendaMultipleActivitiesFixture /> : new URLSearchParams(window.location.search).has('semester-reports-demo') ? <SemesterReportsFixture /> : new URLSearchParams(window.location.search).has('planned-absences-demo') ? <PlannedAbsencesFixture /> : new URLSearchParams(window.location.search).has('agenda-content-refresh-demo') ? <AgendaContentRefreshFixture /> : new URLSearchParams(window.location.search).has('edit-history-demo') ? <EditHistoryFixture /> : new URLSearchParams(window.location.search).has('planning-direction-demo') ? <PlanningDirectionFixture /> : <AssistanceApp />}
  </StrictMode>,
)
