import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'

function normalizeName(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('ca').trim()
}

// Només rep l’alumnat de la tutoria; no consulta cap servei ni magatzem de dades.
export function SemesterReportStudentPicker({ students, value, onChange, label }) {
  const [query, setQuery] = useState(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const id = useId()
  const selected = students.find(student => student.id === value)
  const words = normalizeName(query ?? '').split(/\s+/).filter(Boolean)
  const matches = students.filter(student => words.every(word => normalizeName(student.name).includes(word)))
  const highlighted = Math.min(activeIndex, Math.max(0, matches.length - 1))

  useEffect(() => {
    if (open) listRef.current?.children[highlighted]?.scrollIntoView?.({ block: 'nearest' })
  }, [open, highlighted, query])

  function choose(student) {
    if (!student) return
    onChange(student.id)
    setQuery(null)
    inputRef.current?.focus()
    setOpen(false)
  }

  return (
    <div className="semester-student-picker" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <label htmlFor={id}>{label}</label>
      <div className="semester-student-search">
        <input id={id} ref={inputRef} role="combobox" aria-autocomplete="list" aria-expanded={open}
          aria-controls={open ? `${id}-list` : undefined} aria-activedescendant={open && matches.length ? `${id}-option-${highlighted}` : undefined}
          aria-describedby={`${id}-hint`} autoComplete="off" spellCheck="false"
          placeholder="Escriu el nom o els cognoms" value={query ?? selected?.name ?? ''}
          onFocus={event => { setOpen(true); setActiveIndex(0); event.currentTarget.select() }}
          onClick={() => setOpen(true)}
          onChange={event => { setQuery(event.target.value); setOpen(true); setActiveIndex(0); onChange(null) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setOpen(true)
              setActiveIndex(open
                ? Math.max(0, Math.min(matches.length - 1, highlighted + (event.key === 'ArrowDown' ? 1 : -1)))
                : event.key === 'ArrowUp' ? Math.max(0, matches.length - 1) : 0)
            } else if (event.key === 'Enter' && open) {
              event.preventDefault()
              choose(matches[highlighted])
            } else if (event.key === 'Escape') {
              event.preventDefault()
              setOpen(false)
            }
          }} />
        <Search size={18} aria-hidden="true" />
        {open && <div className="semester-student-suggestions">
          <div id={`${id}-list`} ref={listRef} role="listbox" aria-label="Alumnes suggerits">
            {matches.map((student, index) => (
              <button key={student.id} id={`${id}-option-${index}`} type="button" role="option" tabIndex={-1}
                aria-selected={index === highlighted} className={index === highlighted ? 'active' : ''}
                onMouseDown={event => event.preventDefault()} onMouseMove={() => setActiveIndex(index)} onClick={() => choose(student)}>
                <span>{student.name}</span>
                {student.halfGroup && <small>Grup {student.halfGroup}</small>}
              </button>
            ))}
          </div>
          {!matches.length && <p role="status">{students.length ? 'Cap alumne coincideix amb la cerca.' : 'Encara no hi ha alumnes a la tutoria.'}</p>}
        </div>}
      </div>
      <small id={`${id}-hint`} className="semester-student-hint" role="status">
        {query !== null ? 'Tria un alumne de la llista per preparar l’informe.' : 'Escriu per cercar entre l’alumnat de la tutoria.'}
      </small>
    </div>
  )
}
