import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { createHalfGroupDraftSession, draftFromHalfGroupRoster } from '../src/features/tutoring/halfGroupDraft.js'

let server, cacheDir, HalfGroupsPanel
test.before(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'avaluapro-half-groups-'))
  server = await createServer({
    cacheDir, configFile: false, envFile: false, plugins: [react()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  })
  HalfGroupsPanel = (await server.ssrLoadModule('/src/features/tutoring/HalfGroupsPanel.jsx')).HalfGroupsPanel
})
test.after(async () => {
  await server?.close()
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true })
})

const students = Array.from({ length: 30 }, (_, i) => ({
  id: String(i), name: 'Alumne fictici ' + (i + 1),
  halfGroup: i === 29 ? '' : i % 2 ? 'Grup B' : 'Grup A',
  halfGroupLocked: i === 0,
}))
function render(session, roster = students) {
  return renderToStaticMarkup(createElement(HalfGroupsPanel, {
    classId: 'class', students: roster, relations: [], draftSession: session,
    onApply() {}, onSave() {},
  }))
}

test('en consulta es veuen els 30 noms, el bloqueig i els pendents sense controls per alumne', () => {
  const html = render(createHalfGroupDraftSession())
  for (const student of students) assert.ok(html.includes(student.name + '<') || html.includes(student.name + ' '))
  assert.match(html, />Fixat</)
  assert.match(html, /Sense assignar · 1/)
  assert.doesNotMatch(html, /half-group-row-select|half-group-member-actions/)
})

test('en editar hi ha un únic botó per nom, també per als pendents, sense accions repetides a les files', () => {
  const session = createHalfGroupDraftSession()
  session.change('class', draftFromHalfGroupRoster(students))
  const html = render(session)
  const buttons = Array.from(html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g), ([button]) => button)
  const rows = buttons.filter((button) => button.includes('half-group-row-select'))
  assert.equal(rows.length, students.length)
  for (const [index, student] of students.entries()) {
    const row = rows.find((button) => button.includes(student.name + (index === 0 ? ' ' : '<')))
    assert.ok(row, student.name)
    assert.match(row, /aria-expanded="false"/)
    if (index === 0) assert.match(row, />Fixat</)
  }
  assert.doesNotMatch(html, /half-group-member-actions|aria-label="(?:Bloquejar|Desbloquejar|Assignar|Moure) Alumne/)
})

test('una llista d’alumnat modificada demana regeneració i impedeix editar o aplicar l’esborrany antic', () => {
  const session = createHalfGroupDraftSession()
  session.change('class', draftFromHalfGroupRoster(students))
  const html = render(session, students.slice(1))
  assert.match(html, /Ha canviat la llista d’alumnes/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>Aplicar a la classe<\/button>/)
  assert.doesNotMatch(html, /half-group-row-select/)
})
