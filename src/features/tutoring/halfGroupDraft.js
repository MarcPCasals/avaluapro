const EMPTY = Object.freeze({ draft: null, pending: '', message: '' })

// The host owns one session per signed-in user or assistance dataset.
// Keeping it outside the tool component preserves drafts during navigation only.
export function createHalfGroupDraftSession() {
  const classes = new Map()
  const listeners = new Set()
  const read = (classId) => classes.get(classId) || EMPTY
  function write(classId, state) {
    classes.set(classId, state)
    listeners.forEach((notify) => notify())
  }
  return {
    read,
    subscribe(notify) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    clear() {
      classes.clear()
      listeners.forEach((notify) => notify())
    },
    change(classId, draft, message = '') {
      if (!read(classId).pending) write(classId, { draft, message, pending: '' })
    },
    async run(classId, pending, operation, onSuccess) {
      const previous = read(classId)
      if (previous.pending) return
      const started = { ...previous, pending, message: '' }
      write(classId, started)
      try {
        const result = await operation()
        if (read(classId) === started) write(classId, { ...onSuccess(result), pending: '' })
      } catch (error) {
        if (read(classId) === started) {
          write(classId, { ...previous, message: error.message || 'No s’ha pogut completar el canvi.' })
        }
      }
    },
  }
}

export function draftFromHalfGroupRoster(students) {
  return {
    assignments: Object.fromEntries(students.map((student) => [student.id, student.halfGroup || ''])),
    lockedIds: students.filter((student) => student.halfGroupLocked).map((student) => student.id),
    name: '',
    savedId: '',
    alternatives: [],
    manualChanges: false,
  }
}
