import { writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { previewMono } from '../src/audio'

// Cover art, not a live meter. The two sides use successive moments of the
// synthesized apartment, with a more distinct tick on the return. The flat
// section is the only pause. Each mark is one signed sample, in time order.
const width = 2700,
  height = 520
const seconds = 14.32
const before = previewMono(seconds)
const after = previewMono(seconds, 0.79)
const density = new Float32Array(width * height)
const image = new PNG({ width, height })

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

function mark(x: number, y: number, ink: number) {
  for (let j = Math.round(y) - 1; j <= Math.round(y) + 1; j++) {
    for (let i = Math.round(x) - 1; i <= Math.round(x) + 1; i++) {
      if (i < 0 || i >= width || j < 0 || j >= height) continue
      const d = (x - i) ** 2 + (y - j) ** 2
      if (d < 1.52) density[j * width + i] += ink * (1 - smooth((d - 0.13) / 1.39))
    }
  }
}

// The ink scale follows local energy, so a short relay strike remains
// legible when the artwork is shrunk for a phone.
let power = 0
for (let i = 0; i < before.length; i++) {
  const t = i / before.length
  const returning = t > 0.58
  const level = returning ? smooth((t - 0.58) / 0.074) : smooth((0.335 - t) / 0.1)
  if (level === 0) continue
  const value = (returning ? after : before)[i]
  power += (value ** 2 - power) / 211
  const emphasis = (power / 0.00057) ** 0.58
  const amplitude = Math.tanh(value * emphasis * (returning ? 8.9 : 8.1)) * level
  const x = width * t - 0.5
  const y = (height - 1) / 2 - amplitude * 254
  mark(x, y, 0.32 + Math.abs(amplitude) * 1.69)
}

for (let j = 0; j < height; j++) {
  for (let i = 0; i < width; i++) {
    const index = j * width + i
    const baseline = Math.abs(j - (height - 1) / 2) <= 0.5 ? 0.75 : 0
    const ink = Math.round(Math.max(baseline, 1 - Math.exp(-1.45 * density[index])) * 24) / 24
    image.data[index * 4] = Math.round(2 * (1 - ink))
    image.data[index * 4 + 1] = Math.round(3 + 252 * ink)
    image.data[index * 4 + 2] = Math.round(2 + 150 * ink)
    image.data[index * 4 + 3] = 255
  }
}
writeFileSync(
  'public/print.png',
  PNG.sync.write(image, { colorType: 2, filterType: 0, deflateLevel: 9, deflateStrategy: 0 }),
)
