import { ArrowLeft } from 'lucide-react'
import './tutoringOrganization.css'

export function TutoringToolHeader({ title, classLabel, status, onBack, children, className = '' }) {
  return (
    <header className={`tutoring-tool-header ${className}`.trim()}>
      <button className="tutoring-tool-back" data-tour="tutoring-back" onClick={onBack} type="button" aria-label="Tornar a Tutoria">
        <ArrowLeft aria-hidden="true" size={18} />
        Tutoria
      </button>
      <div className="tutoring-tool-title">
        <h2 tabIndex={-1}>{title}</h2>
        <div className="tutoring-tool-context">
          {classLabel && <span>{classLabel}</span>}
          {status && <span>{status}</span>}
        </div>
      </div>
      {children && <div className="tutoring-tool-actions">{children}</div>}
    </header>
  )
}
