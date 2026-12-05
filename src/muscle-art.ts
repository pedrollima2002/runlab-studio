import { muscleNames, type Muscle } from './sports.ts'

const fronts: Partial<Record<Muscle, string>> = {
  chest: 'M34 46 49 41 49 62 33 63Z M51 41 66 46 67 63 51 62Z',
  shoulders: 'M26 40 35 37 34 55 22 57Z M74 40 65 37 66 55 78 57Z',
  biceps: 'M22 60 31 61 27 82 16 82Z M78 60 69 61 73 82 84 82Z',
  abs: 'M39 66 61 66 58 99 42 99Z',
  quads: 'M34 104 48 108 45 144 31 145Z M66 104 52 108 55 144 69 145Z',
  calves: 'M32 151 43 151 40 175 31 174Z M68 151 57 151 60 175 69 174Z',
}
const backs: Partial<Record<Muscle, string>> = {
  shoulders: fronts.shoulders,
  triceps: fronts.biceps,
  back: 'M35 42 50 39 65 42 67 62 59 92 41 92 33 62Z',
  glutes: 'M35 92 49 94 49 112 33 107Z M65 92 51 94 51 112 67 107Z',
  hamstrings: 'M34 112 48 116 44 145 32 145Z M66 112 52 116 56 145 68 145Z',
  calves: fronts.calves,
}
const silhouette = 'M42 31H58L62 36 74 39 83 69 88 101 94 118 87 123 78 108 70 77 65 66 68 93 71 115 70 141 71 161 67 184 75 196H58L55 165 52 144 50 118 48 144 45 165 42 196H25L33 184 29 161 30 141 29 115 32 93 35 66 30 77 22 108 13 123 6 118 12 101 17 69 26 39 38 36Z'

export function muscleArtwork(groups: Muscle[], accent: string, text: string, x: number, y: number, scale: number): string {
  const views = [fronts, backs].map((view, index) => `<g transform="translate(${index * 110} 0)">
    <circle cx="50" cy="18" r="12" fill="${text}" opacity=".28"/><path d="${silhouette}" fill="${text}" opacity=".23"/>
    ${groups.map(group => view[group] ? `<path data-muscle="${group}" d="${view[group]}" fill="${accent}"/>` : '').join('')}
    <text x="50" y="216" text-anchor="middle" fill="${text}" font-size="11" font-family="Arial, sans-serif">${index ? 'Costas' : 'Frente'}</text>
  </g>`).join('')
  const labels = groups.map(group => muscleNames[group])
  const lines = Array.from({ length: Math.ceil(labels.length / 3) }, (_, index) => labels.slice(index * 3, index * 3 + 3).join(' · '))
  return `<g data-muscle-map="" transform="translate(${x} ${y}) scale(${scale})">${views}${lines.map((line, index) =>
    `<text x="105" y="${234 + index * 13}" text-anchor="middle" fill="${text}" font-size="10" font-family="Arial, sans-serif">${line}</text>`).join('')}</g>`
}
