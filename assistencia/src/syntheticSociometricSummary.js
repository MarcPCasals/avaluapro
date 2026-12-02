export function buildSyntheticSociometricSummary(students, relations) {
  const studentIds = new Set(students.map((student) => student.id))
  const visibleRelations = relations.filter(
    (relation) => relation.sourceStudentId !== relation.targetStudentId &&
      ['positive', 'avoid'].includes(relation.type) && studentIds.has(relation.sourceStudentId) && studentIds.has(relation.targetStudentId),
  )
  const hasSocialEvidence = visibleRelations.length > 0
  const positiveRelations = visibleRelations.filter((relation) => relation.type === 'positive')
  const relationKeys = new Set(positiveRelations.map(
    (relation) => `${relation.sourceStudentId}:${relation.targetStudentId}`,
  ))
  const reciprocalPairKeys = new Set()
  positiveRelations.forEach((relation) => {
    if (!relationKeys.has(`${relation.targetStudentId}:${relation.sourceStudentId}`)) return
    reciprocalPairKeys.add([relation.sourceStudentId, relation.targetStudentId].sort().join(':'))
  })

  const studentRows = students.map((student) => {
    const positiveReceived = positiveRelations.filter((relation) => relation.targetStudentId === student.id).length
    const avoidReceived = visibleRelations.filter(
      (relation) => relation.type === 'avoid' && relation.targetStudentId === student.id,
    ).length
    const category = !hasSocialEvidence ? 'Sense dades' : avoidReceived >= 2
      ? 'Rebutjat'
      : positiveReceived >= 4
        ? 'Líder'
        : positiveReceived === 0
          ? 'Aïllat'
          : 'Acceptat'
    return { avoidReceived, category, positiveReceived, student }
  })
  const categories = ['Líder', 'Acceptat', 'Aïllat', 'Rebutjat']
  const possibleRelations = students.length * Math.max(0, students.length - 1)
  const includedStudents = studentRows.filter((row) => row.positiveReceived > 0).length

  return {
    categoryRows: categories.map((category) => ({
      category,
      count: studentRows.filter((row) => row.category === category).length,
    })),
    metrics: {
      hasSocialEvidence,
      density: possibleRelations > 0 ? Math.round((visibleRelations.length / possibleRelations) * 100) : 0,
      inclusion: students.length > 0 ? Math.round((includedStudents / students.length) * 100) : 0,
      moreno: positiveRelations.length > 0
        ? Math.round(((reciprocalPairKeys.size * 2) / positiveRelations.length) * 100)
        : 0,
      positivity: visibleRelations.length > 0
        ? Math.round((positiveRelations.length / visibleRelations.length) * 100)
        : 0,
    },
    relationCount: visibleRelations.length,
    reciprocalPairCount: reciprocalPairKeys.size,
    studentRows,
  }
}
