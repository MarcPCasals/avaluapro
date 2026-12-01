import assert from 'node:assert/strict'
import test from 'node:test'
import { createHalfGroupDraftSession, draftFromHalfGroupRoster } from '../src/features/tutoring/halfGroupDraft.js'

const students = [
  { id: 'a', halfGroup: 'Grup A', halfGroupLocked: true },
  { id: 'b', halfGroup: 'Grup B' },
  { id: 'c' },
]

test('manté l’esborrany de cada classe en la seva sessió quan la vista es tanca', () => {
  const session = createHalfGroupDraftSession()
  const draft = draftFromHalfGroupRoster(students)
  assert.deepEqual(draft.assignments, { a: 'Grup A', b: 'Grup B', c: '' })
  assert.deepEqual(draft.lockedIds, ['a'])
  let renders = 0
  const unsubscribe = session.subscribe(() => { renders++ })
  session.change('class-1', draft)
  unsubscribe()
  session.change('class-2', { ...draft, name: 'Proposta fictícia' })
  assert.equal(renders, 1)
  assert.equal(session.read('class-1').draft, draft)
  assert.notEqual(session.read('class-1').draft, session.read('class-2').draft)
  assert.equal(createHalfGroupDraftSession().read('class-1').draft, null)
  session.clear()
  assert.equal(session.read('class-1').draft, null)
  assert.equal(session.read('class-2').draft, null)
})

test('una aplicació en curs bloqueja dobles clics, sobreviu al canvi de classe i esborra només el seu esborrany', async () => {
  const session = createHalfGroupDraftSession()
  const draft = draftFromHalfGroupRoster(students)
  session.change('class-1', draft)
  session.change('class-2', draft)
  const { promise, resolve } = Promise.withResolvers()
  const applied = session.run('class-1', 'apply', () => promise, () => ({ draft: null, message: 'Aplicat' }))
  await session.run('class-1', 'apply', () => assert.fail('doble aplicació'), () => ({}))
  session.change('class-1', null)
  assert.equal(session.read('class-1').draft, draft)
  assert.equal(session.read('class-1').pending, 'apply')
  resolve()
  await applied
  assert.equal(session.read('class-1').draft, null)
  assert.equal(session.read('class-2').draft, draft)
})

test('el desament manté la proposta i un error conserva totes les assignacions', async () => {
  const session = createHalfGroupDraftSession()
  const draft = draftFromHalfGroupRoster(students)
  session.change('class-1', draft)
  await session.run('class-1', 'save', async () => ({ id: 'saved' }),
    ({ id }) => ({ draft: { ...draft, savedId: id }, message: 'Desat' }))
  const saved = session.read('class-1').draft
  assert.deepEqual(saved.assignments, draft.assignments)
  assert.equal(saved.savedId, 'saved')
  await session.run('class-1', 'apply', async () => { throw Error('Error fictici') }, () => ({}))
  assert.equal(session.read('class-1').draft, saved)
  assert.equal(session.read('class-1').message, 'Error fictici')
  assert.equal(session.read('class-1').pending, '')
})

test('un resultat asíncron anterior al reinici no torna a introduir dades', async () => {
  const session = createHalfGroupDraftSession()
  const { promise, resolve } = Promise.withResolvers()
  const action = session.run('class-1', 'save', () => promise, () => ({ draft: { name: 'antic' }, message: '' }))
  session.clear()
  const fresh = { name: 'nou' }
  session.change('class-1', fresh)
  resolve()
  await action
  assert.equal(session.read('class-1').draft, fresh)
})
