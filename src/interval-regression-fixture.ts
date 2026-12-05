import { FitBaseType, FitEncoder } from 'fit-file-parser'

// Synthetic, generated at the equator. No coordinates from a real activity.
export const stimulusWindows = Array.from({ length: 10 }, (_, i) => {
  const start = 650 + i * 161 + (i >= 5 ? 125 : 0)
  return { start, end: start + 94 + (i % 3) * 6 }
})

export function distanceFreeFitFixture(uncoveredSecond?: number, sport?: 'running' | 'cycling') {
  const encoder = new FitEncoder()
  const epoch = FitEncoder.toFitTimestamp(new Date('2026-01-01T00:00:00Z'))
  const u32 = (number: number, value: number) => ({ number, value, size: 4, baseType: FitBaseType.Uint32 })
  let longitude = 0
  for (let second = 0; second <= 3025; second++) {
    const fast = stimulusWindows.some(range => second > range.start && second <= range.end)
    const speed = (fast ? 4.05 : 1.95) + Math.sin(second * .7) * .17
    if (second) longitude += speed / 111194.9266
    encoder.writeMessage(20, [
      u32(253, epoch + second),
      { number: 0, value: 0, size: 4, baseType: FitBaseType.Sint32 },
      { number: 1, value: second === uncoveredSecond ? 2147483647 : Math.round(longitude * (2 ** 31 / 180)), size: 4, baseType: FitBaseType.Sint32 },
      { number: 3, value: fast ? 172 : 139, size: 1, baseType: FitBaseType.Uint8 },
      { number: 6, value: second === uncoveredSecond || second % 239 === 100 ? 65535 : Math.round(speed * 1000), size: 2, baseType: FitBaseType.Uint16 },
    ])
  }
  encoder.writeMessage(19, [u32(253, epoch + 3025), u32(2, epoch), u32(8, 3025000), u32(9, 823900)])
  encoder.writeMessage(18, [u32(253, epoch + 3025), u32(2, epoch), u32(7, 3025000), u32(8, 3025000), u32(9, 823900),
    ...(sport ? [{ number: 5, value: sport === 'running' ? 1 : 2, size: 1, baseType: FitBaseType.Enum }] : []),
  ])
  return Uint8Array.from(encoder.close())
}
