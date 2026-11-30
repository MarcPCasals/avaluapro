import { SUBJECT_AREAS, getSubjectStructure } from '../../../data/subjects.js'
import { resolveBalanceGrades } from '../../../lib/tutorialBalanceGrades.js'
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const normalizeBalanceStudentName = normalize
export const BALANCE_SUBJECTS = SUBJECT_AREAS.filter(area => area.id !== 'tutorial').flatMap(area => area.subjects)
const subjectAliases = { cfn:'Ciències Físiques i de la Natura', chs:'Ciències Humanes i Socials', ef:'Educació Física', catala:'Català', castella:'Castellà', angles:'Anglès', frances:'Francès', musica:'Música', 'visual i plastica':'Visual i Plàstica' }
const compactSubjects = {
  cat:'Català', cast:'Castellà', fr:'Francès', ang:'Anglès', mat:'Matemàtiques',
  cfn:'Ciències Físiques i de la Natura', cf:'Ciències Físiques i de la Natura', cn:'Ciències Físiques i de la Natura',
  chs:'Ciències Humanes i Socials', ch:'Ciències Humanes i Socials', cs:'Ciències Humanes i Socials', so:'Ciències Humanes i Socials',
  tec:'Tecnologia', te:'Tecnologia', evp:'Visual i Plàstica', ev:'Visual i Plàstica', vp:'Visual i Plàstica', vip:'Visual i Plàstica',
  mus:'Música', mu:'Música', em:'Música', ef:'Educació Física', pi:'Projecte Integrador', sg:'Situació Global',
}
function compactCompetency(value) {
  const match = normalize(value).replace(/ /g,'').match(/^([a-z]{1,8})c(\d+)$/)
  return match ? { code: String(value).trim(), prefix:match[1], competency:Number(match[2]), subject:compactSubjects[match[1]] || '' } : null
}
function compactHeaderRow(rows) {
  return rows.findIndex((row,index)=>index<30 && row.filter(cell=>compactCompetency(cell)).length>=2)
}
function subjectIn(value) {
  const label = normalize(value)
  const aliases = Object.entries(subjectAliases).filter(([alias]) => label === alias)
  if (aliases.length) return aliases[0][1]
  return BALANCE_SUBJECTS.find(subject => label === normalize(subject) || ` ${label} `.includes(` ${normalize(subject)} `)) || ''
}
function balanceIn(value) {
  const label = normalize(value)
  if (/\bbp\b/.test(label) || /balanc.*progres/.test(label)) return 'BP'
  if (/\bbe\b/.test(label) || /balanc.*estand/.test(label)) return 'BE'
  return ''
}
function competencyIn(value) {
  const match = normalize(value).match(/\b(?:trans\s*)?c\s*(\d+)\b|\bcompetencia\s*(\d+)\b/)
  return match ? Number(match[1] || match[2]) : 0
}
function normalizedTokenKey(value) { return normalize(value).split(' ').sort().join(' ') }
function matchStudent(name, students, manualMatches) {
  const key = normalize(name)
  if (Object.hasOwn(manualMatches, key)) return manualMatches[key] === 'ignore' ? 'ignore' : students.find(student => student.id === manualMatches[key]) || null
  const exact = students.filter(student => normalize(student.name) === key)
  if (exact.length === 1) return exact[0]
  const tokenMatches = students.filter(student => normalizedTokenKey(student.name) === normalizedTokenKey(name))
  return tokenMatches.length === 1 ? tokenMatches[0] : null
}
function gradeLike(value) { return /^[ABCD]$|^NA$/i.test(String(value ?? '').trim()) }
function firstDataRow(rows, students) {
  const compactRow = compactHeaderRow(rows)
  if (compactRow >= 0) return compactRow + 1
  return rows.findIndex(row => row.some(cell => students.some(student => normalize(student.name) === normalize(cell) || normalizedTokenKey(student.name) === normalizedTokenKey(cell))) ||
    (row.filter(gradeLike).length > 0 && row.some(cell => typeof cell === 'string' && !gradeLike(cell) && !balanceIn(cell) && !competencyIn(cell) && !subjectIn(cell) && !/^(alumn|nom|cognom)/.test(normalize(cell)))))
}
function getDescriptors(headers, sheetName, subjectOverride, body, alignment) {
  const compactRowIndex = compactHeaderRow(headers)
  if (compactRowIndex >= 0) {
    const codes = headers[compactRowIndex].map((value,col)=>{const parsed=compactCompetency(value);return parsed?{...parsed,col}:null}).filter(Boolean)
    const totalsColumns = headers.flatMap(row=>row.map((value,col)=>/^totals?(?: de)? ?(bp|be)$/.test(normalize(value))?col:null).filter(col=>col!==null))
    const packed = codes.length>1 && codes.every((code,index)=>code.col===codes[0].col+index)
    const totalsStart = !packed && totalsColumns.length ? Math.min(...totalsColumns) : Infinity
    const width = Math.max(...headers.map(row=>row.length), ...body.slice(0,100).map(row=>row.length))
    const labelCols = Array.from({length:width},(_,col)=>col).filter(col=>col>0 && col<totalsStart && body.slice(0,200).some(row=>/^(bp|be)$/.test(normalize(row[col])))).slice(0,packed?codes.length:Infinity)
    const ambiguous = !packed && codes[0]?.col === 0
    const alignmentInfo = { firstCode:codes[0]?.code, blockCode:codes.find(item=>item.col===labelCols[0] || item.col===labelCols[0]+1)?.code }
    if (ambiguous && !alignment) return { columns:[], compact:true, requiresAlignment:true, ...alignmentInfo }
    const columns = labelCols.map((col,index)=>{
      const code = packed || alignment === 'sequence' ? codes[index] : codes.find(item=>item.col===col || item.col===col+1)
      return code ? {col:col+1,balanceCol:col,competency:code.competency,subject:code.subject||subjectOverride||'',balance:''} : {col:col+1,balanceCol:col,competency:0,subject:'',balance:''}
    })
    return {columns,compact:true,requiresAlignment:false,ambiguous,...alignmentInfo}
  }
  const width = Math.max(0, ...headers.map(row => row.length))
  const filled = headers.map(row => { let current = ''; return Array.from({length:width}, (_, i) => { if (row[i] != null && String(row[i]).trim()) current = row[i]; return current }) })
  const result = []
  const totals = headers.flatMap(row=>row.map((value,col)=>/^totals?(?: de)? ?(bp|be)$/.test(normalize(value))?col:null).filter(col=>col!==null))
  const totalsStart = totals.length ? Math.min(...totals) : Infinity
  for (let col = 0; col < width; col++) {
    if (col >= totalsStart) continue
    const original = headers.map(row => row[col]).filter(cell => cell != null && String(cell).trim())
    const context = [...original.slice().reverse(), ...filled.map(row => row[col]).reverse()]
    const competency = context.map(competencyIn).find(Boolean)
    if (!competency) continue
    const subject = context.map(subjectIn).find(Boolean) || subjectOverride || subjectIn(sheetName)
    const balance = context.map(balanceIn).find(Boolean) || balanceIn(sheetName) || ''
    result.push({col, competency, subject, balance})
  }
  return {columns:result,compact:false}
}
function nameColumnIndexes(headers, descriptors, firstRow) {
  const gradeCols = new Set(descriptors.map(item => item.col))
  const width = Math.max(...headers.map(row => row.length), firstRow?.length || 0)
  const explicit = Array.from({length:width},(_,i)=>i).filter(i=>!gradeCols.has(i) && headers.some(row=> /^(alumne|alumna|alumnat|alumnes|estudiant|nom|cognoms?(?: 1| 2)?|nom i cognoms|cognoms i nom)$/.test(normalize(row[i]))))
  if (explicit.length) return explicit
  const firstGrade = Math.min(...descriptors.map(item=>item.col))
  const candidates = Array.from({length:Math.max(0,firstGrade)},(_,i)=>i).filter(i=>typeof firstRow?.[i] === 'string' && !balanceIn(firstRow[i]) && String(firstRow[i]).trim())
  return candidates.length ? candidates : [0]
}
export function previewTutorialBalanceImport({ sheets, students, classId, subjectOverrides = {}, manualMatches = {}, headerAlignments = {} }) {
  const errors = [], unmatched = new Map(), byKey = new Map(), ignoredNames = new Set(), unsupportedSheets = [], alignmentSheets = []
  let gradeColumns = 0
  for (const sheet of sheets) {
    const rows = sheet.data || [], sheetName = sheet.sheet || 'Full'
    if (!rows.length) continue
    if (rows.length > 10000 || rows.some(row=>row.length>600)) { errors.push({sheet:sheetName,message:'El full excedeix el límit de files o columnes admès.'}); continue }
    const start = firstDataRow(rows, students)
    if (start < 0) { unsupportedSheets.push(sheetName); continue }
    const headers = rows.slice(0,start), detection = getDescriptors(headers,sheetName,subjectOverrides[sheetName],rows.slice(start),headerAlignments[sheetName]), descriptors = detection.columns
    if (detection.requiresAlignment || detection.ambiguous) alignmentSheets.push({sheet:sheetName,firstCode:detection.firstCode,blockCode:detection.blockCode})
    if (detection.requiresAlignment) { errors.push({sheet:sheetName,message:'Un codi apareix a la columna dels noms. Confirma la correspondència dels codis abans d’importar.'}); continue }
    if (!descriptors.length) { unsupportedSheets.push(sheetName); continue }
    const unspecified = descriptors.filter(item=>!item.subject)
    if (unspecified.length) { errors.push({sheet:sheetName,message:'No s’ha identificat l’assignatura. Tria-la per a aquest full.'}); continue }
    const unknown = descriptors.filter(item=> !(getSubjectStructure(item.subject)||[])[item.competency-1])
    if (unknown.length) { errors.push({sheet:sheetName,message:'Hi ha codis de competència que no existeixen en l’assignatura seleccionada.'}); continue }
    gradeColumns += descriptors.length
    const nameColumns = nameColumnIndexes(headers,descriptors,rows[start])
    const descriptorCols = new Set(descriptors.map(item=>item.col))
    let previousName = ''
    for (let index=start;index<rows.length;index++) {
      const row=rows[index]
      if (!row.some(cell=>cell!=null&&String(cell).trim())) {if(!detection.compact)previousName='';continue}
      const rowBalance = row.find((cell,i)=> !descriptorCols.has(i) && /^(be|bp|nota (?:de )?b[ep]|balanc (?:estandard|de progres))$/.test(normalize(cell)))
      const balance=balanceIn(rowBalance)
      const name=nameColumns.map(i=>String(row[i]??'').trim()).filter(Boolean).join(' ') || (balance?previousName:'')
      if (name) previousName=name
      const hasValues=descriptors.some(item=>(item.balanceCol==null || /^(be|bp)$/.test(normalize(row[item.balanceCol]))) && row[item.col]!=null && String(row[item.col]).trim() && !['-','—','.'].includes(String(row[item.col]).trim()))
      if (!hasValues) continue
      if (!name) {errors.push({sheet:sheetName,row:index+1,message:'La fila de notes no té un alumne identificable.'});continue}
      const student=matchStudent(name,students,manualMatches),nameKey=normalize(name)
      if (student==='ignore') {ignoredNames.add(nameKey);continue}
      if (!student) {unmatched.set(nameKey,{key:nameKey,name,sheet:sheetName,row:index+1});continue}
      for (const descriptor of descriptors) {
        const raw=row[descriptor.col]
        if (raw==null || !String(raw).trim() || ['-','—','.'].includes(String(raw).trim())) continue
        const type=descriptor.balance || (descriptor.balanceCol!=null ? balanceIn(row[descriptor.balanceCol]) : balance)
        if (!type) {errors.push({sheet:sheetName,row:index+1,message:'No s’ha distingit la columna o fila BE/BP.'});continue}
        const competencyKey=`${descriptor.subject}__c${descriptor.competency}`
        const key=`${student.id}::${competencyKey}`
        const entry=byKey.get(key)||{classId,studentId:student.id,studentName:student.name,subject:descriptor.subject,competencyKey,competency:descriptor.competency,source:{type:'excel-be-bp'},cells:{}}
        if (entry.cells[type]) {errors.push({sheet:sheetName,row:index+1,message:`Hi ha més d’una nota ${type} per al mateix alumne i competència.`});continue}
        entry.cells[type]={value:raw,sheet:sheetName,row:index+1}
        byKey.set(key,entry)
      }
    }
  }
  const updates=[],preview=[]
  for (const entry of byKey.values()) {
    try {
      const pair=resolveBalanceGrades(entry.cells.BE?.value,entry.cells.BP?.value)
      if (!pair) continue
      const target=Object.fromEntries(Object.entries(entry).filter(([key])=>!['cells','studentName','competency'].includes(key)))
      const {studentName,competency}=entry
      updates.push({...target,...pair})
      preview.push({...target,...pair,studentName,competency})
    } catch(error) { const cell=entry.cells.BE||entry.cells.BP; errors.push({sheet:cell.sheet,row:cell.row,message:`${entry.subject} C${entry.competency}: ${error.message}`}) }
  }
  return {updates,preview,errors,unmatched:[...unmatched.values()],ignoredStudents:ignoredNames.size,unsupportedSheets,alignmentSheets,gradeColumns,modifiedCount:updates.filter(item=>item.modified).length}
}
export async function readTutorialBalanceWorkbook(file) {
  if (!/\.xlsx$/i.test(file.name || '')) throw new Error('Tria un fitxer Excel .xlsx.')
  if (file.size > 12*1024*1024) throw new Error('El fitxer supera els 12 MB.')
  const {default:readExcelFile}=await import('read-excel-file/browser')
  const sheets=await readExcelFile(file)
  if (!Array.isArray(sheets) || !sheets.every(sheet=>Array.isArray(sheet.data))) throw new Error('No s’ha pogut llegir el llibre Excel.')
  return sheets
}
