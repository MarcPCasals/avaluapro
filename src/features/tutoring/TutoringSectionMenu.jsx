import { BookOpenCheck, BookOpenText, ClipboardList, ContactRound, FileText, MessageCircle, Network } from 'lucide-react'
import { TutoringToolHeader } from './TutoringToolHeader'
import './tutoringSections.css'

const sections = [
  { id: 'coordination', title: 'Coordinació', icon: MessageCircle },
  { id: 'evaluation', title: 'Avaluació tutorial', icon: BookOpenCheck },
  { id: 'tracking', title: 'Seguiment tutorial', icon: ClipboardList },
  { id: 'profile', title: 'Informes tutorials', icon: FileText },
  { id: 'relationships', title: 'Relacions i grups', icon: Network },
  { id: 'student-data', title: 'Dades de l’alumnat', icon: ContactRound },
  { id: 'tutorial-planning', title: 'Programació de tutoria', icon: BookOpenText },
]

export function TutoringSectionMenu({ onOpen, unread = 0, available }) {
  return (
    <nav aria-label="Apartats de Tutoria" className="tutoring-sections-menu" data-tour="tutoring-panel-tabs">
      {sections.filter(section => !available || available.includes(section.id)).map(({ id, title, icon: Icon }) => (
        <button type="button" key={id} data-tutoring-section={id} data-tutoring-color={id} onClick={() => onOpen(id)}>
          <Icon aria-hidden="true" size={18} />{title}
          {id === 'coordination' && unread > 0 && <span className="tutoring-panel-badge" aria-label={`${unread} sense llegir`}>{unread}</span>}
        </button>
      ))}
    </nav>
  )
}

export function TutoringSectionHeader({ sectionId, ...props }) {
  return <TutoringToolHeader sectionId={sectionId} title={sections.find(section => section.id === sectionId)?.title} {...props} />
}
