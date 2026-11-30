// Mateixes coordenades (en mm) per a la vista prèvia i el PDF vectorial.
export const RADAR_SCALE = 'Mitjana per àrea · D = 1, C = 2, B = 3, A = 4'
const RING_GRADES = ['D', 'C', 'B', 'A']
export function areaRadar(areas) {
  const subjectAreas = areas.filter(area => area.name !== 'Transversals')
  const axes = subjectAreas.map((area, index) => {
    const angle = (index - 1) * 2 * Math.PI / subjectAreas.length
    const x = 13 * Math.cos(angle), y = 13 * Math.sin(angle)
    const point = area.average === null ? null : { x: x * area.average / 4, y: y * area.average / 4 }
    const value = area.average === null ? 'sense notes' : area.average.toLocaleString('ca', { maximumFractionDigits: 1 })
    return { x, y, point, label: area.label + ' · ' + value }
  })
  const rings = RING_GRADES.map((grade, i) => {
    const fraction = (i + 1) / RING_GRADES.length
    const points = axes.map(({ x, y }) => ({ x: x * fraction, y: y * fraction }))
    // Situem la lletra al punt mig d’un costat, entre els eixos de dades.
    const label = points.length < 3 ? null : {
      x: (points[0].x + points.at(-1).x) / 2,
      y: (points[0].y + points.at(-1).y) / 2,
    }
    return { grade, points, label }
  })
  const segments = []
  axes.forEach((axis, index) => {
    const next = axes[(index + 1) % axes.length]
    if (axis.point && next.point) segments.push([axis.point, next.point])
  })
  return { axes, rings, segments }
}
