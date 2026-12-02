import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let server
const students = [
  { id: 'fixture-b', name: 'Alumne B fictici' },
  { id: 'fixture-a', name: 'Alumne A fictici' },
]
const today = '2026-11-18'
const rows = [
  { student: students[0], records: [], absenceHours: 0 },
  { student: students[1], records: [
    { id: 'done', type: 'agreement', followUpDate: '2026-11-01', followUpStatus: 'done', note: 'Acord ja resolt' },
    { id: 'pending', type: 'guidance', followUpDate: '2026-11-17', isImportant: true, note: 'Orientació de prova' },
    { id: 'incident', type: 'incident', date: '2026-11-12', note: 'Prova d’incidència' },
  ], absenceHours: 1.5, absenceRecords: [{ id: 'fixture-hour', date: '2026-11-09', time: '11:40', hours: 1.5 }] },
]
const noop = () => {}

test.before(async () => {
  server = await createServer({ configFile: false, envFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    plugins: [{ name: 'pure-tracking-views', enforce: 'pre', resolveId(id) {
      if (/firebase|useAvaluaproStore/.test(id)) throw new Error('Connector prohibit en una vista de prova')
    } }],
  })
})
test.after(async () => { await server?.close() })

async function render(name, props) {
  const component = (await server.ssrLoadModule(`/src/features/tutoring/${name}.jsx`))[name]
  return renderToStaticMarkup(createElement(component, props))
}

test('presenta una sola actuació per anotació i mostra també alumnes sense registres', async () => {
  const html = await render('TutorialTrackingOverview', { rows, today, onOpenStudent: noop, onAnnotate: noop })
  assert.equal((html.match(/class="tracking-followup"/g) || []).length, 1)
  assert.match(html, /Vençut/)
  assert.match(html, /Destacat/)
  assert.match(html, /1,5 h d’absència/)
  assert.match(html, /Sense registres/)
  assert.match(html, /Anotar/)
  assert.match(html, /Nova anotació per a Alumne B fictici/)
})

test('Informes tutorials obre la reunió amb les famílies i reserva les fitxes individuals a la seva pestanya', async () => {
  const html = await render('TutorialReportsPanel', {
    familyReport: createElement('button', null, 'Preparar vista prèvia'),
    individualProfiles: createElement('p', null, 'Llista de fitxes individuals'),
  })
  assert.match(html, /aria-pressed="true"[^>]*>Reunió amb les famílies/)
  assert.match(html, /<section class="tutorial-family-reports"[^>]*>[^]*Preparar vista prèvia/)
  assert.match(html, /<div hidden=""><p>Llista de fitxes individuals<\/p><\/div>/)
})

test('crear una anotació sense destinatari demana triar-lo i manté Desar desactivat', async () => {
  const html = await render('TutorialTrackingAnnotationEditor', { students, today, onSave: noop, onClose: noop })
  assert.match(html, /<option value="" selected="">Tria un alumne/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>Desar anotació</)
  assert.doesNotMatch(html, /Primer alumne|Desar anotació per a/)
})

test('l’accés personal explicita i fixa el mateix destinatari al títol, el selector i el desament', async () => {
  const html = await render('TutorialTrackingAnnotationEditor', { students, studentId: 'fixture-a', today, onSave: noop, onClose: noop })
  assert.match(html, /Nova anotació · Alumne A fictici/)
  assert.match(html, /<select[^>]*disabled=""[^>]*>[^]*?<option value="fixture-a" selected="">Alumne A fictici/)
  assert.match(html, /Desar anotació per a Alumne A fictici/)
})

test('la fitxa per alumne conserva absències, registres antics i l’accés enfocable a la incidència', async () => {
  const html = await render('TutorialTrackingStudentDetail', { row: rows[1], focusRecordId: 'incident', onClose: noop, onAnnotate: noop, onUpdate: noop, onDelete: noop, onDoip: noop })
  assert.match(html, /Seguiment de Alumne A fictici/)
  assert.match(html, /Absències registrades · 1,5 h/)
  assert.match(html, /11:40/)
  assert.match(html, /data-search-record="incident"/)
  assert.match(html, /Acord ja resolt/)
  assert.match(html, /Seguiment completat/)
  assert.match(html, /Marcar seguiment com a completat/)
  assert.match(html, /Deixar de destacar/)
  assert.match(html, /DOIPs de Alumne A fictici/)
})

test('la llista de respostes dona una fitxa pel seu identificador i diferencia revisió i resposta pendent', async () => {
  const responses = [
    { id: 'fixture-response', studentId: 'fixture-a', reviewedAt: today, submittedAt: today },
    { id: 'fixture-orphan', studentId: 'removed-student', studentName: students[0].name, submittedAt: today },
  ]
  const html = await render('StudentProfileResponsesView', { students, responses, onOpenResponse: noop, onRefresh: noop })
  assert.match(html, /1 de 2 alumnes han respost/)
  assert.match(html, /Revisades \(1\)/)
  assert.match(html, /Sense resposta \(1\)/)
  assert.match(html, /Veure fitxa de Alumne A fictici/)
  assert.doesNotMatch(html, /Veure fitxa de Alumne B fictici/)
})
