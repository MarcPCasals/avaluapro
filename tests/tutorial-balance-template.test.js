import assert from 'node:assert/strict'
import test from 'node:test'
import {getTutorialBalanceTemplate} from '../src/features/tutoring/balanceImport/tutorialBalanceTemplate.js'
import {previewTutorialBalanceImport} from '../src/features/tutoring/balanceImport/tutorialBalanceImport.js'
const values=model=>model.rows.map(row=>row.map(cell=>cell?.value??null))
const students=[{id:'template-student',name:'Alumne fictici de prova'}]

test('la plantilla conté totes les àrees, assignatures i competències amb BP/BE i cap dada d’alumnat',()=>{
 const model=getTutorialBalanceTemplate()
 assert.equal(model.columns.length,43)
 assert.equal(model.rows.length,5)
 assert.equal(model.rows[0][0].value,'Alumne')
 assert.equal(model.rows[3][1].value,'BP');assert.equal(model.rows[4][1].value,'BE')
 assert.ok(model.rows.slice(3).every(row=>row[0].value==='' && row.every((cell,index)=>index%2===0?cell.value==='':['BP','BE'].includes(cell.value))))
 assert.equal(model.columns[8].subject,'Francès');assert.equal(model.columns[12].subject,'Anglès')
 assert.ok(!model.rows.flat().some(cell=>/^Totals/.test(cell?.value||'')))
})
test('la plantilla buida és reconeguda i, amb dades fictícies enganxades a A4, produeix les notes esperades',()=>{
 const data=values(getTutorialBalanceTemplate('languages',2))
 const empty=previewTutorialBalanceImport({sheets:[{sheet:'Notes BE BP',data}],students,classId:'class'})
 assert.deepEqual(empty.errors,[]);assert.deepEqual(empty.unsupportedSheets,[]);assert.equal(empty.updates.length,0)
 data[3][0]=students[0].name;data[3][2]='B';data[4][2]='B';data[3][4]='A';data[4][4]='D'
 const filled=previewTutorialBalanceImport({sheets:[{sheet:'Notes BE BP',data}],students,classId:'class'})
 assert.deepEqual(filled.errors,[]);assert.equal(filled.updates.length,2)
 assert.equal(filled.updates[0].competencyKey,'Català__c1');assert.equal(filled.updates[0].modified,false)
 assert.equal(filled.updates[1].competencyKey,'Català__c2');assert.equal(filled.updates[1].progressGrade,'A');assert.equal(filled.updates[1].modified,true)
})
test('la plantilla d’una àrea només inclou les seves competències',()=>{
 const model=getTutorialBalanceTemplate('physical',1)
 assert.equal(model.columns.length,2)
 assert.ok(model.columns.every(row=>row.subject==='Educació Física'))
 assert.equal(model.rows.length,5)
 assert.throws(()=>getTutorialBalanceTemplate('unknown'),/No hi ha competències/)
})
