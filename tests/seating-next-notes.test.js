import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import 'fake-indexeddb/auto'

// El mòdul real es carrega amb IndexedDB fictici i connectors remots substituïts.
// Cap import del SDK Firebase, credencial o lectura de xarxa està permès aquí.
const preferences = new Map()
globalThis.localStorage = { getItem: key => preferences.get(key) || null, setItem: (key, value) => preferences.set(key, value), removeItem: key => preferences.delete(key) }
let server, store, history, db

test.before(async () => {
  const blockedModules = new Set(['src/lib/firebase.js', 'src/data/cloud/planningFirestore.js'].map(path => resolve(path)))
  server = await createServer({ configFile: false, envFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, plugins: [{
    name: 'synthetic-history-connectors', enforce: 'pre',
    resolveId(id) { if (id.startsWith('firebase/')) throw new Error('Firebase prohibit a la prova sintètica') },
    async load(id) {
      if (!blockedModules.has(id)) return null
      const source = await readFile(id, 'utf8')
      const exports = [...source.matchAll(/export\s+(?:async\s+)?(function|const)\s+(\w+)/g)]
      return exports.map(([, kind, name]) => kind === 'const' ? `export const ${name} = [];` : `export async function ${name}() { throw new Error('Connector remot prohibit: ${name}'); }`).join('\n')
    },
  }] })
  store = (await server.ssrLoadModule('/src/store/useAvaluaproStore.js')).useAvaluaproStore
  history = (await server.ssrLoadModule('/src/lib/editHistory.js')).editHistory
  db = await server.ssrLoadModule('/src/db/indexedDb.js')
})
test.after(async () => { await server?.close(); delete globalThis.localStorage })

test('les notes es desen per classe i es recuperen de la base local sense crear versions', async () => {
  const classes = [
    { id: 'synthetic-class-a', name: 'Classe fictícia A', subject: 'Tutoria', isTutoringGroup: true },
    { id: 'synthetic-class-b', name: 'Classe fictícia B', subject: 'Tutoria', isTutoringGroup: true, seatingNextNotes: 'Nota de B' },
  ]
  const plans = [{ id: 'synthetic-plan', classId: classes[0].id, observation: 'Observació de la versió' }]
  store.setState({ classes, tutorialSeatingPlans: plans })
  await store.getState().updateSeatingNextNotes(classes[0].id, '  Revisar proximitats.\nProvar una altra fila.  ')
  const saved = await db.loadDataset()
  assert.equal(saved.classes.find(row => row.id === classes[0].id).seatingNextNotes, 'Revisar proximitats.\nProvar una altra fila.')
  assert.equal(saved.classes.find(row => row.id === classes[1].id).seatingNextNotes, 'Nota de B')
  assert.deepEqual(store.getState().tutorialSeatingPlans, plans)
  assert.equal(store.getState().classes[0].name, classes[0].name)
  store.setState({ classes: saved.classes })
  assert.equal(store.getState().classes[0].seatingNextNotes, saved.classes[0].seatingNextNotes)
})

test('editar i buidar les notes persisteix i es pot desfer o refer', async () => {
  history.clear()
  const classId = 'synthetic-class-a'
  await store.getState().updateSeatingNextNotes(classId, 'Revisió fictícia')
  assert.equal(history.getSnapshot().canUndo, true)
  await store.getState().updateSeatingNextNotes(classId, '   ')
  assert.equal((await db.loadDataset()).classes.find(row => row.id === classId).seatingNextNotes, '')
  assert.equal(await history.undo(), true)
  assert.equal((await db.loadDataset()).classes.find(row => row.id === classId).seatingNextNotes, 'Revisió fictícia')
  assert.equal(await history.redo(), true)
  assert.equal((await db.loadDataset()).classes.find(row => row.id === classId).seatingNextNotes, '')
})

test('una classe inexistent rebutja el desament sense alterar dades', async () => {
  const before = structuredClone(store.getState().classes)
  await assert.rejects(store.getState().updateSeatingNextNotes('synthetic-missing', 'Nota'), /No s’ha trobat la classe/)
  assert.deepEqual(store.getState().classes, before)
})

test('reobrir les notes presenta l’esborrany de la classe i respecta un desament pendent', async () => {
  const { SeatingNextNotes } = await server.ssrLoadModule('/src/features/tutoring/SeatingNextNotes.jsx')
  const render = editorState => renderToStaticMarkup(createElement(SeatingNextNotes, {
    value: 'Text desat', editorState, onEditorStateChange() {},
  }))
  const draft = render({ draft: 'Esborrany fictici' })
  assert.match(draft, /Esborrany fictici<\/textarea>/)
  assert.match(draft, /Canvis pendents de desar/)
  const saving = render({ draft: 'Esborrany fictici', status: 'saving' })
  assert.match(saving, /<textarea disabled/)
  assert.match(saving, /Desant…/)
})
