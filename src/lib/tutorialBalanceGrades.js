const VALID = new Set(['A', 'B', 'C', 'D', 'NA'])
export function normalizeBalanceGrade(value) {
  const grade = String(value ?? '').trim().toUpperCase()
  if (['', '-', '—', '.'].includes(grade)) return ''
  if (!VALID.has(grade)) throw new Error(`Qualificació no vàlida: ${grade}. S’esperava A, B, C, D o NA.`)
  return grade
}
export function resolveBalanceGrades(standard, progress) {
  const standardGrade = normalizeBalanceGrade(standard), progressGrade = normalizeBalanceGrade(progress)
  if (!standardGrade && !progressGrade) return null
  if (!standardGrade || !progressGrade) throw new Error('Cal indicar tant BE com BP per a la competència.')
  const modified = standardGrade !== progressGrade
  if (modified && standardGrade !== 'D') throw new Error('BE i BP són diferents però BE no és D. Revisa les dues notes abans d’importar.')
  return { standardGrade, progressGrade, value: standardGrade, modified }
}
export function getTutorialBalanceGrades(mark) {
  if (!VALID.has(mark?.standardGrade) || !VALID.has(mark?.progressGrade)) return null
  if (mark.value && mark.value !== mark.standardGrade) return null
  return { standardGrade: mark.standardGrade, progressGrade: mark.progressGrade, value: mark.standardGrade, modified: mark.standardGrade !== mark.progressGrade }
}
export function formatTutorialReportGrade(row) {
  if (row.exempt) return 'EX'
  const pair = getTutorialBalanceGrades(row)
  if (pair?.modified) return `${pair.standardGrade}/${pair.progressGrade}`
  return `${row.grade || row.value || '-'}${row.modified && !pair ? '*' : ''}`
}
