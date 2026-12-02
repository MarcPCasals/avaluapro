export const TUTORING_RECORD_TYPES = [
  { id: 'agenda', label: 'Notes a l’agenda', tone: 'amber' },
  { id: 'incident', label: 'Fulls d’incidents', tone: 'red' },
  { id: 'classroom-expulsion', label: 'Expulsions d’aula', tone: 'violet' },
  { id: 'center-expulsion', label: 'Expulsions de centre', tone: 'slate' },
  { id: 'doip', label: 'DOIPs equip educatiu', tone: 'blue' },
]
export const TUTORING_REGISTRY_TYPES = [
  { id: 'family-contact', label: 'Contacte amb la família', shortLabel: 'Família', tone: 'teal' },
  { id: 'student-interview', label: 'Entrevista amb l’alumne', shortLabel: 'Entrevista', tone: 'sky' },
  { id: 'tutorial-observation', label: 'Observació tutorial', shortLabel: 'Observació', tone: 'indigo' },
  { id: 'team-information', label: 'Informació de l’equip educatiu', shortLabel: 'Equip educatiu', tone: 'blue' },
  { id: 'guidance', label: 'Orientació rebuda', shortLabel: 'Orientació', tone: 'violet' },
  { id: 'agreement', label: 'Acord o mesura', shortLabel: 'Acord', tone: 'green' },
  { id: 'other-tutorial', label: 'Altres informacions', shortLabel: 'Altres', tone: 'slate' },
]
const ALL_TUTORING_RECORD_TYPES = [...TUTORING_REGISTRY_TYPES, ...TUTORING_RECORD_TYPES]
const TUTORING_REGISTRY_TYPE_IDS = new Set(TUTORING_REGISTRY_TYPES.map((type) => type.id))
export const FAMILY_CONTACT_CHANNELS = [
  { id: 'phone', label: 'Trucada' },
  { id: 'meeting', label: 'Reunió' },
  { id: 'email', label: 'Correu' },
  { id: 'message', label: 'Missatge' },
]
export const FAMILY_CONTACT_OUTCOMES = [
  { id: 'contacted', label: 'Contacte establert' },
  { id: 'no-answer', label: 'Sense resposta' },
  { id: 'message-left', label: 'Missatge deixat' },
]
export const TUTORING_AGENDA_NOTE_TYPES = [
  { id: 'work', label: 'Treball' },
  { id: 'behavior', label: 'Comportament' },
]

export function getRecordTypeMeta(type) {
  return ALL_TUTORING_RECORD_TYPES.find((item) => item.id === type) || TUTORING_REGISTRY_TYPES.at(-1)
}

export function isTutorialRegistryRecord(record) {
  return TUTORING_REGISTRY_TYPE_IDS.has(record?.type)
}

export function formatTrackingDate(date) {
  const [year, month, day] = (date || '').split('-').map(Number)
  return year && month && day ? new Intl.DateTimeFormat('ca', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(year, month - 1, day)) : 'Sense data'
}
