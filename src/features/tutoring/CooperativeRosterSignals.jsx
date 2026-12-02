import { AlertTriangle, CheckCircle2, Star } from 'lucide-react'
import { formatCooperativeStudentName } from './cooperativeGroupOutputUtils.js'
import { COOPERATIVE_PERFORMANCE, hasCooperativeEvidence } from './cooperativeGroupSociometricUtils.js'
import './cooperativeRosterSignals.css'

export function CooperativeRosterLegend() {
  return <p className="cooperative-roster-legend" aria-label="Llegenda per al docent">
    <strong>Rendiment</strong>
    {Object.values(COOPERATIVE_PERFORMANCE).map(({ label, tone }) =>
      <span key={tone} data-performance={tone}>{label}</span>)}
    <span><Star size={13} aria-hidden="true" /> Estrella docent</span>
  </p>
}

export function CooperativeMemberRow({ member, role, editing = false, selected = false, disabled = false, onSelect }) {
  const performance = COOPERATIVE_PERFORMANCE[member.performanceLevel] || COOPERATIVE_PERFORMANCE['sense-dades']
  const name = formatCooperativeStudentName(member.student.name)
  const description = [performance.label, member.usedAntecedents && 'Segons antecedents', member.isStar && 'Estrella docent'].filter(Boolean).join(' · ')
  const content = <>
    <span className="cooperative-pedagogical-name">{name}{role && <small className="cooperative-roster-role"> · {role}</small>}</span>
    <span className="cooperative-member-reading" title={description}>
      {member.isStar && <Star size={13} fill="currentColor" aria-label="Estrella docent" />}
      <small>{performance.short}{member.usedAntecedents && <abbr title="Segons antecedents"> (ant.)</abbr>}</small>
    </span>
  </>
  if (editing) {
    return <button type="button" className={`cooperative-member compact cooperative-member-quick-select cooperative-pedagogical-row${selected ? ' quick-selected' : ''}`}
      data-performance={performance.tone} disabled={disabled} aria-pressed={selected} onClick={onSelect}
      aria-label={`Seleccionar ${name} per moure a un altre grup · ${description}`}>{content}</button>
  }
  return <span className="cooperative-roster-name cooperative-pedagogical-row" data-performance={performance.tone}>{content}</span>
}

export function CooperativeGroupStatus({ group }) {
  const tones = [group.alertTone, group.analysis?.quality?.tone]
  let tone, label
  if (!group.members.length) { tone = 'neutral'; label = 'Grup buit' }
  else if (!hasCooperativeEvidence(group)) { tone = 'neutral'; label = 'Sense valoració' }
  else if (tones.includes('danger')) { tone = 'danger'; label = 'Revisió prioritària' }
  else if (tones.includes('warning')) { tone = 'warning'; label = 'A revisar' }
  else if (tones.some((t) => t === 'positive' || t === 'good')) { tone = 'positive'; label = 'Equilibrat' }
  else { tone = 'neutral'; label = 'Sense valoració' }
  return <span className="cooperative-team-reading" data-team-tone={tone}>
    {tone === 'positive' && <CheckCircle2 size={14} aria-hidden="true" />}
    {(tone === 'warning' || tone === 'danger') && <AlertTriangle size={14} aria-hidden="true" />}
    {label}
  </span>
}
