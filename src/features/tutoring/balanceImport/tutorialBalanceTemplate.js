import { SUBJECT_AREAS, getSubjectStructure } from '../../../data/subjects.js'
import { downloadBlob } from '../../../lib/downloads.js'

const SUBJECT_ORDER = ['Català','Castellà','Francès','Anglès','Matemàtiques','Ciències Físiques i de la Natura','Ciències Humanes i Socials','Tecnologia','Visual i Plàstica','Música','Educació Física','Projecte Integrador','Situació Global']
const PREFIXES = { Català:'CAT',Castellà:'CAST',Francès:'FR',Anglès:'ANG',Matemàtiques:'MAT','Ciències Físiques i de la Natura':'CFN','Ciències Humanes i Socials':'CHS',Tecnologia:'TEC','Visual i Plàstica':'EVP',Música:'MUS','Educació Física':'EF','Projecte Integrador':'PI','Situació Global':'SG' }
export const BALANCE_TEMPLATE_AREAS = SUBJECT_AREAS.filter(area=>area.id!=='tutorial')
// Un parell de files mostra la disposició. Enganxar un grup a A4 amplia el full
// automàticament, sense afegir centenars de cel·les buides a la descàrrega.
export function getTutorialBalanceTemplate(areaId='all',studentCapacity=1) {
  const capacity=Math.max(1,Math.min(200,Math.floor(Number(studentCapacity)||1)))
  const subjects=SUBJECT_ORDER.flatMap(subject=>{
    const area=BALANCE_TEMPLATE_AREAS.find(item=>item.subjects.includes(subject))
    return area && (areaId==='all'||area.id===areaId) ? [{subject,area,competencies:getSubjectStructure(subject)||[]}] : []
  })
  if(!subjects.length)throw new Error('No hi ha competències per a aquesta àrea.')
  const columns=subjects.flatMap(item=>item.competencies.map((competency,index)=>({subject:item.subject,area:item.area.name,key:`${item.subject}__c${index+1}`,code:`${PREFIXES[item.subject]}C${index+1}`,name:competency.name})))
  const width=1+columns.length*2
  const header={fontWeight:'bold',textColor:'#21404A',align:'center',alignVertical:'center',wrap:true,borderColor:'#C4D4D5',borderStyle:'thin'}
  const rows=Array.from({length:3},()=>Array(width).fill(null))
  rows[0][0]={...header,value:'Alumne',rowSpan:3,backgroundColor:'#DCEAE7',height:28}
  let cursor=1
  for(const group of subjects){
    const span=group.competencies.length*2
    rows[1][cursor]={...header,value:group.subject,columnSpan:span,backgroundColor:'#EDF4F1',height:34}
    group.competencies.forEach((_,i)=>{rows[2][cursor+i*2]={...header,value:`${PREFIXES[group.subject]}C${i+1}`,columnSpan:2,backgroundColor:'#F7FAF9',height:24}})
    cursor+=span
  }
  // Les àrees poden ocupar més d’un tram per conservar l’ordre de l’exportació docent.
  cursor=1
  for(let i=0;i<columns.length;){let end=i+1;while(end<columns.length&&columns[end].area===columns[i].area)end++
    rows[0][cursor]={...header,value:columns[i].area,columnSpan:(end-i)*2,backgroundColor:'#DCEAE7',height:28};cursor+=(end-i)*2;i=end
  }
  for(let student=0;student<capacity;student++)for(const type of ['BP','BE']){
    const backgroundColor=student%2?'#F3F7F9':'#FFFFFF'
    const row=Array.from({length:width},()=>({value:'',backgroundColor,borderColor:'#D8E1E3',borderStyle:'thin',height:21}))
    columns.forEach((_,i)=>{row[1+i*2]={...row[1+i*2],value:type,textColor:'#526B73',align:'center'};row[2+i*2]={...row[2+i*2],align:'center'}})
    rows.push(row)
  }
  return {rows,columns,areaId,capacity,sheet:'Notes BE BP',columnWidths:[{width:30},...columns.flatMap(()=>[{width:5},{width:8}])],firstDataCell:'A4'}
}
export async function downloadTutorialBalanceTemplate(areaId='all') {
  const model=getTutorialBalanceTemplate(areaId)
  const {default:writeXlsxFile}=await import('write-excel-file/browser')
  const blob=await writeXlsxFile(model.rows,{sheet:model.sheet,columns:model.columnWidths,stickyRowsCount:3,stickyColumnsCount:1,showGridLines:false},{fontFamily:'Arial',fontSize:10}).toBlob()
  downloadBlob(blob,`avaluapro-plantilla-notes-be-bp-${areaId}.xlsx`)
}
