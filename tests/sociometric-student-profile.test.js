import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildSyntheticSociometricSummary } from '../assistencia/src/syntheticSociometricSummary.js'
import { buildSociometricStudentReportsFromRelations } from '../src/features/tutoring/sociometricStudentProfileUtils.js'

const students = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ id: name, name }))

function relation(sourceStudentId, targetStudentId, type) {
  return {
    source: 'sociometric-public-form',
    sourceStudentId,
    targetStudentId,
    type,
  }
}

describe('classificacio dels perfils sociometrics', () => {
  it('separa un perfil polaritzat d un perfil clarament rebutjat', () => {
    const reports = buildSociometricStudentReportsFromRelations({
      students,
      relations: [
        relation('C', 'A', 'friendship'),
        relation('D', 'A', 'friendship'),
        relation('E', 'A', 'friendship'),
        relation('C', 'D', 'friendship'),
        relation('C', 'E', 'friendship'),
        relation('D', 'E', 'friendship'),
        relation('C', 'A', 'avoid'),
        relation('D', 'A', 'avoid'),
        relation('E', 'A', 'avoid'),
        relation('C', 'B', 'avoid'),
        relation('D', 'B', 'avoid'),
        relation('E', 'B', 'avoid'),
      ],
    })

    const byId = new Map(reports.map((report) => [report.student.id, report]))

    assert.equal(byId.get('A').category, 'Controvertit')
    assert.equal(byId.get('A').categoryMeta.tone, 'orange')
    assert.equal(byId.get('B').category, 'Rebutjat')
    assert.equal(byId.get('B').categoryMeta.tone, 'red')
  })
})

it('sense dades socials manté el cens sense classificar cap alumne ni atribuir risc', () => {
  const read = relations => buildSociometricStudentReportsFromRelations({ students, relations })
  for (const relations of [[], [relation('A', 'A', 'friendship')], [relation('A', 'fora', 'friendship')]]) {
    const reports = read(relations)
    assert.equal(reports.length, students.length)
    assert.ok(reports.every(row => row.category === 'Sense dades' && row.categoryMeta.id === 'unknown' && !row.isSociometricPriority))
    assert.ok(reports.every(row => !row.actions.some(action => /parella pont|integració general/.test(action))))
  }
  const teacher = { source: 'teacher-observation', sourceStudentId: 'B', targetStudentId: 'A' }
  const workOnly = read([{ ...teacher, type: 'positive' }, { ...teacher, type: 'avoid' }])
  assert.ok(workOnly.every(row => row.category === 'Sense dades'))
  assert.equal(workOnly.find(row => row.student.id === 'A').workCategory, 'Amb vincles de treball')
  const partial = read([{ ...teacher, type: 'positive' }, relation('B', 'A', 'avoid')])
  assert.equal(partial.find(row => row.student.id === 'A').category, 'Rebutjat')
})

it('Assistència deixa el grup sintètic sense classificar fins que hi hagi dades de la classe', () => {
  const empty = buildSyntheticSociometricSummary(students, [relation('fora', 'B', 'avoid')])
  assert.equal(empty.metrics.hasSocialEvidence, false)
  assert.ok(empty.studentRows.every(row => row.category === 'Sense dades'))
  assert.ok(empty.categoryRows.every(row => row.count === 0))
  const partial = buildSyntheticSociometricSummary(students, [relation('A', 'B', 'positive')])
  assert.equal(partial.metrics.hasSocialEvidence, true)
  assert.equal(partial.studentRows.find(row => row.student.id === 'B').positiveReceived, 1)
})
