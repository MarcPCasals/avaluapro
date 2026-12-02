import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import 'fake-indexeddb/auto'
import { semesterFixture } from '../assistencia/src/semesterReportsSynthetic.js'
import { buildSemesterReport, defaultReportConfig } from '../src/features/tutoring/semesterReports/semesterReport.js'
const preferences = new Map()
globalThis.localStorage = { getItem: key => preferences.get(key) || null, setItem: (key, value) => preferences.set(key, value), removeItem: key => preferences.delete(key) }
let server, store, db

test.before(async () => {
  await new Promise((resolve, reject) => {
    const request = indexedDB.open('avaluapro-v2', 17)
    request.onupgradeneeded = () => request.result.createObjectStore('classes', {keyPath:'id'})
    request.onsuccess = () => {
      const oldDb = request.result
      const tx = oldDb.transaction('classes','readwrite')
      tx.objectStore('classes').put({id:'old-class',name:'Classe fictícia anterior'})
      tx.oncomplete = () => {oldDb.close();resolve()}
      tx.onerror = () => reject(tx.error)
    }
    request.onerror = () => reject(request.error)
  })
  const blockedModules = new Set(['src/lib/firebase.js', 'src/data/cloud/planningFirestore.js'].map(path => resolve(path)))
  server = await createServer({ configFile: false, envFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, hmr: false, ws: false }, plugins: [{
    name: 'synthetic-semester-connectors', enforce: 'pre',
    resolveId(id) { if (id.startsWith('firebase/')) throw new Error('Firebase prohibit a la prova sintètica') },
    async load(id) {
      if (!blockedModules.has(id)) return null
      const source = await readFile(id, 'utf8')
      return [...source.matchAll(/export\s+(?:async\s+)?(function|const)\s+(\w+)/g)].map(([, kind, name]) => kind === 'const' ? `export const ${name} = [];` : `export async function ${name}() { throw new Error('Connector remot prohibit: ${name}'); }`).join('\n')
    },
  }] })
  store = (await server.ssrLoadModule('/src/store/useAvaluaproStore.js')).useAvaluaproStore
  db = await server.ssrLoadModule('/src/db/indexedDb.js')
})
test.after(async () => { await server?.close(); delete globalThis.localStorage })
function draft() { return buildSemesterReport({ data: semesterFixture, student: semesterFixture.students[0], tutorialClass: semesterFixture.classes[0], config: defaultReportConfig(new Date('2026-11-29T12:00:00Z')) }) }

test('la migració de la versió 17 conserva les classes i afegeix el magatzem d’informes', async () => {
  const dataset = await db.loadDataset()
  assert.equal(dataset.classes[0].id,'old-class')
  assert.deepEqual(dataset.tutorialSemesterReports,[])
})
test('desa documents independents, sobreviuen a recarregar IndexedDB i no es modifiquen en actualitzar les notes', async () => {
  store.setState({ ...structuredClone(semesterFixture), classes: semesterFixture.classes.map(item => ({ ...item, sharedTutoringSpaceId: '' })), cloud: { ...store.getState().cloud, user: null }, tutorialSemesterReports: [] })
  const [first] = await store.getState().saveTutorialSemesterReports([draft()])
  assert.ok(first.id); assert.equal(first.version, 1)
  assert.equal((await db.loadDataset()).tutorialSemesterReports[0].academics[0].grade, 'C')
  await store.getState().updateTutorialMark({ classId: first.classId, studentId: first.studentId, subject: 'Català', competencyKey: 'Català__c1', value: 'A' })
  assert.equal(store.getState().tutorialSemesterReports[0].academics[0].grade, 'C')
  const [second] = await store.getState().saveTutorialSemesterReports([draft()])
  assert.equal(second.version, 2); assert.notEqual(first.id, second.id)
  assert.equal((await db.loadDataset()).tutorialSemesterReports.length, 2)
})
test('rebutja un alumne aliè a la tutoria abans de persistir cap versió', async () => {
  await assert.rejects(store.getState().saveTutorialSemesterReports([{ ...draft(), studentId: 'outsider' }]), /no pertany/)
  assert.equal(store.getState().tutorialSemesterReports.length, 2)
})
test('les dues notes BE/BP persisteixen i arriben a la versió semestral sense alterar altres competències', async () => {
  const state=store.getState(),person=semesterFixture.students[0],tutorialClass=semesterFixture.classes[0]
  const otherBefore=state.tutorialMarks.find(mark=>mark.competencyKey==='Matemàtiques__c1')
  await state.importTutorialMarks([{classId:tutorialClass.id,studentId:person.id,subject:'Català',competencyKey:'Català__c1',standardGrade:'D',progressGrade:'B',value:'D',modified:true,source:{type:'excel-be-bp'}}])
  const stored=(await db.loadDataset()).tutorialMarks.find(mark=>mark.studentId===person.id&&mark.competencyKey==='Català__c1')
  assert.equal(stored.value,'D');assert.equal(stored.standardGrade,'D');assert.equal(stored.progressGrade,'B');assert.equal(stored.modified,true)
  assert.ok((await db.loadDataset()).students.find(item=>item.id===person.id).tutorialModifiedCompetencies.includes('Català__c1'))
  assert.deepEqual(store.getState().tutorialMarks.find(mark=>mark.competencyKey==='Matemàtiques__c1'),otherBefore)
  const report=buildSemesterReport({data:store.getState(),student:person,tutorialClass,config:defaultReportConfig(new Date('2026-11-29T12:00:00Z'))})
  const row=report.academics.find(item=>item.key==='Català__c1')
  assert.equal(row.grade,'D');assert.equal(row.progressGrade,'B');assert.equal(row.modified,true)
  await assert.rejects(state.importTutorialMarks([{classId:tutorialClass.id,studentId:person.id,subject:'Català',competencyKey:'Català__c1',standardGrade:'B',progressGrade:'A'}]),/BE no és D/)
  await store.getState().updateTutorialMark({classId:tutorialClass.id,studentId:person.id,subject:'Català',competencyKey:'Català__c1',value:'A'})
  const edited=(await db.loadDataset()).tutorialMarks.find(mark=>mark.studentId===person.id&&mark.competencyKey==='Català__c1')
  assert.equal(edited.progressGrade,null);assert.equal(edited.modified,false)
  assert.ok(!(await db.loadDataset()).students.find(item=>item.id===person.id).tutorialModifiedCompetencies.includes('Català__c1'))
})

test('els acords afegits després de la reunió persisteixen en una nova versió amb les notes originals', async () => {
  const state = store.getState()
  const original = structuredClone(state.tutorialSemesterReports[0])
  const agreements = 'Resposta fictícia de l’alumne i acord de revisió setmanal. '.repeat(8)
  const [saved] = await state.saveTutorialSemesterReports([{ ...original, agreements, reviewDate: '2026-12-15' }])
  const persisted = (await db.loadDataset()).tutorialSemesterReports
  assert.equal(persisted.find(item => item.id === saved.id).agreements, agreements)
  assert.equal(persisted.find(item => item.id === saved.id).reviewDate, '2026-12-15')
  assert.deepEqual(persisted.find(item => item.id === saved.id).academics, original.academics)
  assert.deepEqual(persisted.find(item => item.id === original.id), original)
  assert.ok(saved.version > original.version)
})

test('supressió de l’alumne neteja els informes locals i la persistència', async () => {
  await store.getState().deleteStudent(semesterFixture.students[0].id)
  assert.equal(store.getState().tutorialSemesterReports.length, 0)
  assert.equal((await db.loadDataset()).tutorialSemesterReports.length, 0)
})
