// Mateixes coordenades (en mm) per a la vista prèvia i el PDF vectorial.
export const RADAR_SCALE = 'Mitjana per àrea · D = 1, C = 2, B = 3, A = 4'
export function areaRadar(areas) {
  const axes = areas.map((area, index) => {
    const angle = (index - 1) * 2 * Math.PI / areas.length
    const x = 13 * Math.cos(angle), y = 13 * Math.sin(angle)
    const point = area.average === null ? null : { x: x * area.average / 4, y: y * area.average / 4 }
    const value = area.average === null ? 'sense notes' : area.average.toLocaleString('ca', { maximumFractionDigits: 1 })
    return { x, y, point, label: area.label + ' · ' + value }
  })
  const rings = [1, 2, 3, 4].map(level => axes.map(({x,y}) => ({x:x*level/4, y:y*level/4})))
  const segments = []
  axes.forEach((axis, index) => {
    const next = axes[(index + 1) % axes.length]
    if (axis.point && next.point) segments.push([axis.point, next.point])
  })
  return { axes, rings, segments }
}
