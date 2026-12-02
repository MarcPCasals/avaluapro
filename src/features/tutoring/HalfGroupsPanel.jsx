import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { TutoringToolHeader } from './TutoringToolHeader.jsx'
import { countStudentGenders, studentRelationWarning } from './genderBalanceUtils.js'
import { halfGroupRoster, openGroupRosterExport } from './groupRosterExport.js'
import { createHalfGroupDraftSession, draftFromHalfGroupRoster } from './halfGroupDraft.js'
import { hasCurrentHalfGroupRoster } from './halfGroupProposalUtils.js'
import { analyzeHalfGroups, HALF_GROUP_NAMES, proposeHalfGroups } from './halfGroupUtils.js'
import './HalfGroupsPanel.css'

const proposalReadyMessage = 'Proposta preparada.'

function genderCounts(students) {
  const { boy, girl, other, unknown } = countStudentGenders(students)
  return [`${boy} nois`, `${girl} noies`, other && `${other} altra identitat`, unknown && `${unknown} sense informar`].filter(Boolean).join(' · ')
}

export function HalfGroupsPanel({
  students, relations, onApply, savedProposals = [], onSave, onDelete,
  classId, className = '', applyClassName = className, onBack, draftSession, appliedMessage = 'Mitjos grups aplicats a tota l’aplicació.',
}) {
  const [localSession] = useState(createHalfGroupDraftSession)
  const session = draftSession || localSession
  const readDraft = () => session.read(classId)
  const { draft, pending, message } = useSyncExternalStore(session.subscribe, readDraft, readDraft)
  const [panel, setPanel] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const detailId = useId()
  const selectedButton = useRef(null)
  const panelTrigger = useRef(null)
  const focusAfterMove = useRef(false)
  const active = draft || draftFromHalfGroupRoster(students)
  const { assignments, lockedIds } = active
  const busy = Boolean(pending)
  const currentRoster = !draft || hasCurrentHalfGroupRoster(students, assignments)
  const groups = HALF_GROUP_NAMES.map((name) => students.filter((student) => assignments[student.id] === name))
  const unassigned = students.filter((student) => !HALF_GROUP_NAMES.includes(assignments[student.id]))
  const balanced = Math.abs(groups[0].length - groups[1].length) <= 1
  const canUseProposal = students.length > 1 && currentRoster && !unassigned.length && balanced
  const analysis = analyzeHalfGroups(students, relations, assignments)
  const names = new Map(students.map((student) => [student.id, student.name]))
  const relationWarnings = new Map(students.map(({ id }) => [id, studentRelationWarning(id, students, relations, assignments)]))
  const hasRelationData = [...relationWarnings.values()].some((warning) => warning.hasData)
  const genderTotals = groups.map(countStudentGenders)
  const genderImbalance = ['boy', 'girl'].some((g) => Math.abs(genderTotals[0][g] - genderTotals[1][g]) > 1)
  const status = draft ? (draft.savedId ? 'Proposta desada · sense aplicar' : 'Esborrany sense aplicar') : 'Repartiment actual'
  const selectedGroup = assignments[selectedStudentId]
  useLayoutEffect(() => {
    if (focusAfterMove.current) {
      selectedButton.current?.focus()
      focusAfterMove.current = false
    }
  }, [selectedGroup])

  function togglePanel(next, trigger) {
    panelTrigger.current = trigger
    setSelectedStudentId('')
    setPanel((current) => current === next ? '' : next)
  }
  function closeDetail() {
    selectedButton.current?.focus()
    setSelectedStudentId('')
  }
  function closePanel() {
    panelTrigger.current?.focus()
    setPanel('')
  }
  function handleKeyDown(event) {
    if (event.key !== 'Escape' || (!panel && !selectedStudentId)) return
    event.preventDefault()
    event.stopPropagation()
    if (panel) closePanel()
    else closeDetail()
  }
  function modify(changes) {
    session.change(classId, { ...active, ...changes, savedId: '', manualChanges: true })
  }
  function move(studentId, group) {
    focusAfterMove.current = true
    modify({ assignments: { ...assignments, [studentId]: group } })
  }
  function toggleLock(id) {
    modify({ lockedIds: lockedIds.includes(id) ? lockedIds.filter((lockedId) => lockedId !== id) : [...lockedIds, id] })
  }
  function canReplaceDraft() {
    return !draft?.manualChanges || window.confirm('Vols substituir els ajustos que encara no has desat?')
  }
  function generate() {
    if (!canReplaceDraft()) return
    try {
      const locks = lockedIds.filter((id) => names.has(id) && HALF_GROUP_NAMES.includes(assignments[id]))
      const options = {
        excludedProposals: [...active.alternatives, ...savedProposals.map((p) => p.assignments)],
        variant: active.alternatives.length,
      }
      if (draft) options.excludedProposals.push(assignments)
      const next = proposeHalfGroups(students, relations, Object.fromEntries(locks.map((id) => [id, assignments[id]])), options)
      session.change(classId, {
        assignments: next, lockedIds: locks, savedId: '', manualChanges: false,
        name: `Proposta ${Math.max(savedProposals.length, active.alternatives.length) + 1}`,
        alternatives: [...active.alternatives, next],
      }, proposalReadyMessage)
      setSelectedStudentId('')
      setPanel('')
    } catch (error) { session.change(classId, draft, error.message) }
  }
  function load(proposal) {
    if (!canReplaceDraft()) return
    session.change(classId, {
      ...active, assignments: { ...proposal.assignments }, name: proposal.name, savedId: proposal.id,
      lockedIds: (proposal.lockedIds || []).filter((id) => names.has(id)), manualChanges: false,
    }, 'Proposta oberta per revisar-la.')
    setPanel('')
  }
  function save() {
    if (!canUseProposal || !draft?.name.trim() || !onSave) return
    session.run(classId, 'save', () => onSave({ name: draft.name, assignments, lockedIds }), (saved) => ({
      draft: { ...draft, savedId: saved.id, manualChanges: false }, message: 'Proposta desada sense aplicar.',
    }))
    setPanel('')
  }
  function apply() {
    if (!draft || !canUseProposal) return
    session.run(classId, 'apply', () => onApply(assignments, lockedIds), () => ({ draft: null, message: appliedMessage }))
    setPanel('')
  }
  function remove(proposal) {
    if (!window.confirm(`Vols eliminar la proposta desada «${proposal.name}»?`)) return
    session.run(classId, 'delete', () => onDelete(proposal.id), () => ({
      draft: draft?.savedId === proposal.id ? { ...draft, savedId: '' } : draft,
      message: 'Proposta eliminada.',
    }))
  }
  function exportRoster() {
    try {
      openGroupRosterExport(halfGroupRoster(students, assignments), {
        title: draft ? `Mitjos grups · ${draft.name.trim() || 'Proposta'}` : 'Mitjos grups', className,
      })
    } catch (error) { session.change(classId, draft, error.message) }
  }
  function renderStudentRow(student) {
    const group = assignments[student.id]
    const assigned = HALF_GROUP_NAMES.includes(group)
    const isLocked = assigned && lockedIds.includes(student.id)
    const warning = relationWarnings.get(student.id)
    const label = warning.tone === 'danger' ? 'Dins del grup' : warning.tone === 'warning' ? 'Entre A i B' :
      warning.negative.length ? 'Pendent de situar' : ''
    const description = label ? `Vincle negatiu · ${label}` :
      warning.hasData ? 'Sense vincles negatius registrats' : 'Sense dades de vincles'
    const name = <span className="half-group-member-name" data-link-tone={warning.tone || undefined}>
      {student.name}{isLocked && <> <small>Fixat</small></>}
      {label && <small className="half-group-link-label" aria-hidden="true">{label}</small>}
      <span className="half-group-visually-hidden"> · {description}</span>
    </span>
    if (!draft || !currentRoster) return <li key={student.id}>{name}</li>

    const isSelected = selectedStudentId === student.id
    return <li key={student.id} className="half-group-edit-row">
      <button type="button" className="half-group-row-select" aria-expanded={isSelected}
        aria-controls={isSelected ? detailId : undefined} ref={isSelected ? selectedButton : undefined}
        onClick={() => {
          setPanel('')
          setSelectedStudentId(isSelected ? '' : student.id)
        }}>
        {name}
      </button>
      {isSelected && <div className="half-group-member-actions" id={detailId} role="group" aria-label={`Accions de ${student.name}`}>
        {assigned && <button type="button" disabled={busy} aria-pressed={isLocked}
          aria-label={`${isLocked ? 'Desbloquejar' : 'Bloquejar'} ${student.name} al ${group}`}
          onClick={() => toggleLock(student.id)}>{isLocked ? 'Desbloquejar' : 'Fixar'}</button>}
        {HALF_GROUP_NAMES.filter((target) => target !== group).map((target) =>
          <button type="button" key={target} disabled={busy || isLocked}
            aria-label={`${assigned ? 'Moure' : 'Assignar'} ${student.name} al ${target}`}
            onClick={() => move(student.id, target)}>{assigned ? 'Moure a ' : 'Assignar a '}{target === 'Grup A' ? 'A' : 'B'}</button>)}
        <button type="button" onClick={closeDetail} aria-label={`Tancar el detall de ${student.name}`}>Tancar</button>
      </div>}
    </li>
  }
  const firstProposal = students.length >= 2 && unassigned.length === students.length
  return <div className="half-groups-workspace" onKeyDown={handleKeyDown}>
    <TutoringToolHeader sectionId="half-groups" title="Mitjos grups" classLabel={className} status={status} onBack={onBack}>
      {draft ? <>
        <button type="button" className="tutoring-tool-primary" disabled={!canUseProposal || busy} onClick={(event) => togglePanel('apply', event.currentTarget)} aria-expanded={panel === 'apply'}>Aplicar a la classe</button>
        <button type="button" disabled={!canUseProposal || busy || !onSave || Boolean(draft.savedId)} onClick={(event) => togglePanel('save', event.currentTarget)} aria-expanded={panel === 'save'}>Desar sense aplicar</button>
      </> : <>
        <button type="button" className="tutoring-tool-primary" disabled={students.length < 2 || busy}
          onClick={firstProposal ? generate : () => session.change(classId, active)}>
          {firstProposal ? 'Generar proposta A/B' : 'Modificar'}
        </button>
      </>}
      <button type="button" onClick={(event) => togglePanel('versions', event.currentTarget)} aria-expanded={panel === 'versions'}>Versions{savedProposals.length > 0 && ` (${savedProposals.length})`}</button>
      <button type="button" disabled={!students.length || Boolean(unassigned.length) || !currentRoster || busy} onClick={exportRoster}>Exportar</button>
    </TutoringToolHeader>
    <div className="half-groups-body">
      {message && <p className={message === proposalReadyMessage ? 'sr-only' : 'half-groups-message'} role="status">{message}</p>}
      {draft && !currentRoster && <p className="half-groups-warning" role="alert">Ha canviat la llista d’alumnes. Genera una proposta amb la llista actual abans de desar-la o aplicar-la.</p>}
      {draft && currentRoster && !unassigned.length && !balanced && <p className="half-groups-warning" role="alert">A i B poden diferir, com a màxim, en un alumne. Mou un alumne per equilibrar els dos grups.</p>}
      <div className="half-groups-secondary">
        {students.length >= 2 && <>
          {(!firstProposal || draft) && <button type="button" disabled={busy} onClick={generate}>{draft ? 'Generar una altra proposta' : 'Generar proposta A/B'}</button>}
          {firstProposal && !draft && <button type="button" disabled={busy} onClick={() => session.change(classId, active)}>Assignar manualment</button>}
        </>}
        <button type="button" aria-expanded={panel === 'review'} onClick={(event) => togglePanel('review', event.currentTarget)}>{analysis.conflicts.length ? `Revisar vincles (${analysis.conflicts.length})` : 'Criteris i relacions'}</button>
        {draft && <button type="button" disabled={busy} onClick={() => {
          if (draft.manualChanges && !window.confirm('Vols descartar els ajustos d’aquest esborrany?')) return
          session.change(classId, null, 'Has tornat al repartiment actual.')
          setSelectedStudentId('')
          setPanel('')
        }}>{draft.savedId ? 'Tancar proposta' : 'Descartar esborrany'}</button>}
      </div>
      {panel === 'apply' && draft && <section className="half-group-inspector">
        <h3>{applyClassName ? `Aplicar aquest repartiment a ${applyClassName}?` : 'Aplicar aquest repartiment a la classe?'}</h3>
        <p>Passar llista, la disposició d’aula i les propostes cooperatives faran servir aquests mitjos grups. També es desaran els bloquejos.</p>
        <div className="half-groups-secondary"><button type="button" className="tutoring-tool-primary" disabled={busy || !canUseProposal} onClick={apply}>Confirmar aplicació</button>
          <button type="button" onClick={closePanel}>Cancel·lar</button></div>
      </section>}
      {panel === 'save' && draft && <form className="half-group-inspector" onSubmit={(event) => { event.preventDefault(); save() }}>
        <label>Nom de la proposta<input autoFocus maxLength={100} disabled={busy} value={draft.name} onChange={(event) => modify({ name: event.target.value })} /></label>
        <button type="submit" className="tutoring-tool-primary" disabled={busy || !canUseProposal || !draft.name.trim()}>Desar</button>
        <button type="button" onClick={closePanel}>Cancel·lar</button>
      </form>}
      {panel === 'versions' && <section className="half-group-inspector">
        <h3>Propostes desades</h3>
        {!savedProposals.length && <p>Encara no hi ha propostes desades.</p>}
        {savedProposals.map((proposal) => {
          const score = analyzeHalfGroups(students, relations, proposal.assignments)
          return <div key={proposal.id} className="half-group-version">
            <div><strong>{proposal.name}</strong><small>{new Date(proposal.createdAt).toLocaleDateString('ca')} · {HALF_GROUP_NAMES.map((name) => students.filter((student) => proposal.assignments[student.id] === name).length).join(' / ')} alumnes · {(proposal.lockedIds || []).length} bloquejos</small>
              <small>Treball {score.work} · Vincles negatius {score.conflicts.length} · Afinitat {score.positive}</small>
              {!hasCurrentHalfGroupRoster(students, proposal.assignments) && <small>L’alumnat ha canviat.</small>}
            </div>
            <button type="button" disabled={busy} aria-label={`Obrir ${proposal.name}`} onClick={() => load(proposal)}>Obrir</button>
            {onDelete && <button type="button" disabled={busy} aria-label={`Eliminar ${proposal.name}`} onClick={() => remove(proposal)}>Eliminar</button>}
          </div>
        })}
      </section>}
      {panel === 'review' && <section className="half-group-inspector">
        <h3>Criteris i relacions</h3>
        <p>La proposta equilibra la mida dels grups i el repartiment de nois i noies, i respecta els bloquejos. Prioritza els vincles de treball, evita vincles negatius i després té en compte les afinitats.</p>
        {analysis.conflicts.length > 0 && <p>Els avisos descriuen vincles registrats entre alumnes. Obre cada grup per veure’n el detall.</p>}
        {!hasRelationData && <p>Encara no hi ha relacions registrades en aquesta classe.</p>}
        {groups.map((members, index) => {
          const name = HALF_GROUP_NAMES[index]
          const internal = analysis.internalRelations.filter((r) => assignments[r.sourceStudentId] === name)
          return <details key={name}><summary>{name} · {genderCounts(members)} · {internal.length} relacions internes</summary>
            {members.length > 0 && <ul className="half-group-review-members">{members.map((student) =>
              <li key={student.id}>{student.name} · {({ boy: 'Noi', girl: 'Noia', other: 'Altra identitat' })[student.gender] || 'Sense informar'}</li>)}</ul>}
            {internal.map((r, i) => <p key={r.id || i}>{({ positive: 'Treball', avoid: 'Vincle negatiu', friendship: 'Afinitat' })[r.type]} · {names.get(r.sourceStudentId)} → {names.get(r.targetStudentId)}{r.strength && ` · ${r.strength}/5`}</p>)}
            {members.map((student) => {
              const crossGroup = relationWarnings.get(student.id).external.filter((r) => r.sourceStudentId === student.id)
              return crossGroup.map((r, i) => <p key={r.id || `${student.id}-${i}`}>Vincle negatiu amb l’altre mig grup · {student.name} → {names.get(r.targetStudentId)}</p>)
            })}
          </details>
        })}
        {countStudentGenders(students).unknown > 0 && <p>Falten dades de gènere. Pots completar-les al perfil de l’alumne.</p>}
        {genderImbalance && <p>El repartiment de nois i noies és desigual. Revisa els bloquejos i els ajustos manuals.</p>}
      </section>}
      {draft && currentRoster && <p className="half-group-select-hint">Selecciona el nom d’un alumne per ajustar-ne l’assignació.</p>}
      <p className="half-group-link-legend">
        {hasRelationData ? <><strong>Vincles negatius</strong>
          <span data-link-tone="danger">Dins del grup</span><span data-link-tone="warning">Entre A i B</span>
        </> : 'Sense dades de vincles per a aquesta classe.'}
      </p>
      <div className="half-groups-columns">{groups.map((members, index) => {
        const group = HALF_GROUP_NAMES[index]
        return <section key={group} className="half-group-roster">
          <h3>{group}<span>{members.length} {members.length === 1 ? 'alumne' : 'alumnes'}</span></h3>
          {members.length === 0 && <p>Cap alumne assignat.</p>}
          <ul>{members.map(renderStudentRow)}</ul>
        </section>
      })}</div>
      {unassigned.length > 0 && <section className="half-group-unassigned"><h3>Sense assignar · {unassigned.length}</h3>
        <ul>{unassigned.map(renderStudentRow)}</ul>
      </section>}
      {students.length < 2 && <p>Calen almenys dos alumnes per preparar mitjos grups.</p>}
    </div>
  </div>
}
