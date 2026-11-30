import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveBalanceGrades, formatTutorialReportGrade } from '../src/lib/tutorialBalanceGrades.js'
import { previewTutorialBalanceImport } from '../src/features/tutoring/balanceImport/tutorialBalanceImport.js'
const students=[{id:'s1',name:'Alumne Fictici U'},{id:'s2',name:'Alumne Fictici Dos'}]
const horizontal=[['Alumne','Català',null,null,null],['','C1',null,'C2',null],['','BE','BP','BE','BP'],[students[1].name,'A','A','D','B'],[students[0].name,'C','C','D','A']]
const preview=(sheets,extra={})=>previewTutorialBalanceImport({sheets,students,classId:'t1',...extra})

test('BE=BP mostra només BE; si difereixen conserva les dues notes i la modificació',()=>{
 assert.deepEqual(resolveBalanceGrades(' b ','B'),{standardGrade:'B',progressGrade:'B',value:'B',modified:false})
 assert.equal(formatTutorialReportGrade({...resolveBalanceGrades('B','B'),grade:'B'}),'B')
 assert.equal(formatTutorialReportGrade({...resolveBalanceGrades('D','B'),grade:'D'}),'D/B')
 assert.throws(()=>resolveBalanceGrades('B','A'),/BE no és D/)
 assert.throws(()=>resolveBalanceGrades('D',''),/tant BE com BP/)
})
test('reconeix capçaleres agrupades i parells de columnes, assignant per nom i no per posició',()=>{
 const result=preview([{sheet:'Notes 1.1',data:horizontal}])
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.unmatched,[])
 assert.equal(result.updates.length,4);assert.equal(result.modifiedCount,2)
 assert.equal(result.updates.find(row=>row.studentId==='s2'&&row.competencyKey==='Català__c1').value,'A')
 assert.equal(result.updates.find(row=>row.studentId==='s1'&&row.competencyKey==='Català__c2').progressGrade,'A')
})
test('reconeix BE i BP en files separades amb el nom de l’alumne compartit',()=>{
 const result=preview([{sheet:'Matemàtiques',data:[['Alumne','Balanç','C1','C2'],[students[0].name,'BE','B','D'],['','BP','B','A']]}])
 assert.deepEqual(result.errors,[]);assert.equal(result.updates.length,2)
 assert.equal(result.updates[1].standardGrade,'D');assert.equal(result.updates[1].progressGrade,'A')
})
test('pot reconèixer diversos fulls i assignatures en un mateix llibre',()=>{
 const result=preview([{sheet:'BE Català',data:[['Alumne','C1'],[students[0].name,'D']]},{sheet:'BP Català',data:[['Alumne','C1'],[students[0].name,'A']]},{sheet:'Matemàtiques',data:[['Alumne','C1 BE','C1 BP'],[students[0].name,'B','B']]}])
 assert.deepEqual(result.errors,[]);assert.equal(result.updates.length,2)
 assert.equal(result.updates[0].subject,'Català');assert.equal(result.updates[1].subject,'Matemàtiques')
})
test('la tria explícita d’assignatura resol un full sense nom de matèria',()=>{
 const sheet={sheet:'Notes',data:[['Alumne','C1 BE','C1 BP'],[students[0].name,'D','B']]}
 assert.ok(preview([sheet]).errors.length)
 const result=preview([sheet],{subjectOverrides:{Notes:'Francès'}})
 assert.deepEqual(result.errors,[]);assert.equal(result.updates[0].subject,'Francès')
})
test('les notes incompletes, incoherents o repetides no s’importen silenciosament',()=>{
 const rows=[['Alumne','C1 BE','C1 BP'],[students[0].name,'D',null],[students[1].name,'B','A']]
 const result=preview([{sheet:'Català',data:rows}]);assert.equal(result.errors.length,2);assert.equal(result.updates.length,0)
 const duplicate=preview([{sheet:'Català',data:[['Alumne','C1 BE','C1 BP'],[students[0].name,'A','A'],[students[0].name,'A','A']]}]);assert.ok(duplicate.errors.length)
})
test('un nom desconegut exigeix correspondència manual o exclusió explícita',()=>{
 const sheet={sheet:'Català',data:[['Alumne','C1 BE','C1 BP'],['Exemple sintètic desconegut','D','B']]}
 const result=preview([sheet]);assert.equal(result.unmatched.length,1);assert.equal(result.updates.length,0)
 const key=result.unmatched[0].key
 assert.equal(preview([sheet],{manualMatches:{[key]:'s2'}}).updates[0].studentId,'s2')
 assert.equal(preview([sheet],{manualMatches:{[key]:'ignore'}}).ignoredStudents,1)
})
test('no es fan coincidències automàtiques si hi ha alumnes amb el mateix nom',()=>{
 const result=previewTutorialBalanceImport({sheets:[{sheet:'Notes',data:horizontal}],students:[students[0],{...students[0],id:'duplicate'}],classId:'t1'})
 assert.ok(result.unmatched.some(row=>row.name===students[0].name))
})


test('l’exportació amb codis compactes, etiquetes i notes en columnes separades ignora tots els totals',()=>{
 const sheet={sheet:'Hoja1',data:[
  ['Alumne','Llengües - Català',null,'Llengües - Castellà',null,'Totals BP',null,'Totals BE',null],
  [null,'CATC1',null,'CASTC2',null,null,null,null,null],
  [students[1].name,'BP','B','BP','A','A',99,'D',99],
  [null,'BE','B','BE','D','B',88,'C',88],
  [null,null,null,null,null,'C',77,'B',77],
  [students[0].name,'BP','A','BP','B','A',66,'A',66],
  [null,'BE','A','BE','B','D',55,'B',55],
 ]}
 const result=preview([sheet])
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.unsupportedSheets,[]);assert.equal(result.updates.length,4)
 assert.equal(result.updates.find(row=>row.studentId==='s2'&&row.subject==='Castellà').progressGrade,'A')
 assert.equal(result.updates.find(row=>row.studentId==='s2'&&row.subject==='Castellà').value,'D')
 assert.equal(result.modifiedCount,1)
})
test('un codi a la columna de noms exigeix confirmar el desplaçament i no endevina la competència',()=>{
 const sheet={sheet:'Hoja1',data:[
  ['Llengües - Català','Llengües - Castellà',null,'Matemàtiques',null,'Totals BP',null],
  ['CATC1','CATC2',null,'MATC1',null,null,null],
  [students[0].name,'BP','B','BP','A','A',20],
  [null,'BE','B','BE','D','B',20],
 ]}
 const pending=preview([sheet]);assert.equal(pending.updates.length,0);assert.equal(pending.alignmentSheets[0].firstCode,'CATC1')
 assert.match(pending.errors[0].message,/Confirma/)
 const sameColumn=preview([sheet],{headerAlignments:{Hoja1:'cells'}})
 assert.deepEqual(sameColumn.errors,[])
 assert.equal(sameColumn.updates[0].competencyKey,'Català__c2')
 assert.equal(sameColumn.updates[1].competencyKey,'Matemàtiques__c1')
 const ordered=preview([sheet],{headerAlignments:{Hoja1:'sequence'}})
 assert.deepEqual(ordered.errors,[])
 assert.equal(ordered.updates[0].competencyKey,'Català__c1')
 assert.equal(ordered.updates[1].competencyKey,'Català__c2')
})
test('les columnes de totals tampoc s’arrosseguen com a competència en el format genèric',()=>{
 const result=preview([{sheet:'Català',data:[['Alumne','C1 BE','C1 BP','Totals BP','Totals BE'],[students[0].name,'B','B',123,456]]}])
 assert.deepEqual(result.errors,[]);assert.equal(result.updates.length,1)
})

test('una llista compacta de codis ocupa una columna per competència i les dades dues, sense tallar pels totals desplaçats',()=>{
 const result=preview([{sheet:'Hoja2',data:[
  [],['','Llengües - Català','Llengües - Castellà','Totals per alumne'],
  ['','CATC1','CATC2','CASTC1','Totals BP','Totals BE'],
  [students[0].name,'BP','B','BP','A','BP','C','BP','A','A',99],
  [null,'BE','B','BE','D','BE','C','BE','A','D',99],
 ]}])
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.alignmentSheets,[])
 assert.equal(result.updates.length,3)
 assert.deepEqual(result.updates.map(row=>row.competencyKey),['Català__c1','Català__c2','Castellà__c1'])
 assert.equal(result.updates[1].progressGrade,'A')
 assert.equal(result.updates[2].value,'C')
})
