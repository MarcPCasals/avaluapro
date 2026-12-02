import { Armchair, Columns2, UsersRound } from 'lucide-react'
import './tutoringOrganization.css'

const tools = [
  { id: 'half-groups', title: 'Mitjos grups', icon: Columns2, tour: 'tutoring-tool-half-groups' },
  { id: 'cooperative', title: 'Grups cooperatius', icon: UsersRound, tour: 'tutoring-tool-groups' },
  { id: 'seating', title: 'Disposició d’aula', icon: Armchair, tour: 'tutoring-tool-seating' },
]

export function GroupToolsMenu({ onOpen }) {
  return (
    <section className="tutoring-organize" aria-label="Organitzar la classe">
      <h2>Organitzar la classe</h2>
      <div className="tutoring-organize-links">
        {tools.map(({ id, title, icon: Icon, tour }) => (
          <button type="button" data-tour={tour} data-organize-tool={id} data-tutoring-color={id} key={id} onClick={() => onOpen(id)}>
            <Icon size={20} aria-hidden="true" />
            {title}
          </button>
        ))}
      </div>
    </section>
  )
}
