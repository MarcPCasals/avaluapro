export const semesterFixture = {
  cloud: { user: { uid:'synthetic-owner', email:'owner@example.invalid', displayName:'Tutor fictici' }, sharedTutoringSpaces:[{ id:'synthetic-tutoring-space', ownerEmailLower:'owner@example.invalid', memberEmails:['owner@example.invalid','cotutor@example.invalid'], members:[{uid:'synthetic-owner',emailLower:'owner@example.invalid'}, {uid:'synthetic-cotutor',emailLower:'cotutor@example.invalid',displayName:'Cotutora fictícia'}] }] },
  classes: [{ id: 'semester-tutoring', name: 'Tutoria fictícia 2n A', subject: 'Tutoria', sharedTutoringSpaceId: 'synthetic-tutoring-space', tutorialLinkedClassId: 'semester-class' }, { id: 'semester-class', name: 'Grup fictici 2n A', subject: 'Matemàtiques' }],
  students: [{ id: 'semester-student-1', name: 'Alumne fictici 01', classId: 'semester-class', tutorialModifiedCompetencies: ['Català__c2'], tutorialExemptSubjects: ['Música'] }, { id: 'semester-student-2', name: 'Alumne fictici 02', classId: 'semester-class' }, { id: 'semester-student-3', name: 'Alumne fictici 03', classId: 'semester-class' }],
  tutorialMarks: [
    { id: 'm1', classId: 'semester-tutoring', studentId: 'semester-student-1', subject: 'Català', competencyKey: 'Català__c1', value: 'C' },
    { id: 'm2', classId: 'semester-tutoring', studentId: 'semester-student-1', subject: 'Català', competencyKey: 'Català__c2', value: 'B' },
    { id: 'm3', classId: 'semester-tutoring', studentId: 'semester-student-1', subject: 'Matemàtiques', competencyKey: 'Matemàtiques__c1', value: 'A' },
    { id: 'm4', classId: 'semester-tutoring', studentId: 'semester-student-1', subject: 'Matemàtiques', competencyKey: 'Matemàtiques__c2', value: 'D' },
    { id: 'm5', classId: 'semester-tutoring', studentId: 'semester-student-1', subject: 'Francès', competencyKey: 'Francès__c1', value: 'NA' },
    { id: 'm6', classId: 'semester-tutoring', studentId: 'semester-student-2', subject: 'Català', competencyKey: 'Català__c1', value: 'B' },
  ],
  tutorialRecords: [
    { id: 'r1', classId: 'semester-tutoring', studentId: 'semester-student-1', type: 'agenda', agendaKind: 'work', date: '2026-10-20', note: 'Exemple fictici: es pacta preparar el material abans de començar.' },
    { id: 'r2', classId: 'semester-tutoring', studentId: 'semester-student-1', type: 'agenda', agendaKind: 'behavior', date: '2026-10-21', note: 'Exemple fictici: cal reforçar el torn de paraula.' },
    { id: 'r3', classId: 'semester-tutoring', studentId: 'semester-student-1', type: 'incident', automatic: true, date: '2026-10-22', note: 'Exemple fictici: full per acumulació de notes.' },
    { id: 'r4', classId: 'semester-tutoring', studentId: 'semester-student-1', type: 'agreement', date: '2026-10-23', note: 'Exemple fictici: revisar la preparació setmanal de la motxilla.', followUpDate: '2026-11-20', followUpStatus: 'pending' },
  ],
  tutorialRelations: [
    { id: 'rel1', classId: 'semester-tutoring', sourceStudentId: 'semester-student-1', targetStudentId: 'semester-student-2', type: 'positive' },
    { id: 'rel2', classId: 'semester-tutoring', sourceStudentId: 'semester-student-2', targetStudentId: 'semester-student-1', type: 'friendship' },
    { id: 'rel3', classId: 'semester-tutoring', sourceStudentId: 'semester-student-3', targetStudentId: 'semester-student-1', type: 'avoid' },
  ],
  tasks: [{ id: 'task1', classId: 'semester-class', date: '2026-10-20' }, { id: 'task2', classId: 'semester-class', date: '2026-10-21' }],
  taskRecords: [{ id: 'tr1', studentId: 'semester-student-1', taskId: 'task1', status: 'DONE' }, { id: 'tr2', studentId: 'semester-student-1', taskId: 'task2', status: 'LATE' }],
  absenceRecords: [{ id: 'a1', studentId: 'semester-student-1', classId: 'semester-class', date: '2026-10-25', hours: 1 }],
}
