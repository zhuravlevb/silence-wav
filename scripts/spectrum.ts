import { writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { previewMono } from '../src/audio'
const samples = previewMono(12)
const width = 720,
  height = 128,
  n = 2048
const image = new PNG({ width, height })
const re = new Float64Array(n),
  im = new Float64Array(n)
const wind = Float64Array.from(
  { length: n },
  (_, i) => 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n),
)
for (let x = 0; x < width; x++) {
  for (let i = 0, j = 0; i < n; i++) {
    re[j] = (samples[x * 400 + i - n / 2] || 0) * wind[i]
    im[j] = 0
    let mask = n / 2
    while (mask && j & mask) {
      j ^= mask
      mask >>= 1
    }
    j |= mask
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let i = 0; i < size / 2; i++) {
      const a = (i * -2 * Math.PI) / size,
        c = Math.cos(a),
        s = Math.sin(a)
      for (let j = i; j < n; j += size) {
        const k = j + size / 2,
          rx = re[k] * c - im[k] * s,
          ix = re[k] * s + im[k] * c
        re[k] = re[j] - rx
        im[k] = im[j] - ix
        re[j] += rx
        im[j] += ix
      }
    }
  }
  let lo = 1
  for (let y = 0; y < height; y++) {
    const hi = Math.ceil(((20 + 8000 * ((y + 1) / 128) ** 2) * n) / 24000)
    let amp = 0
    for (let k = lo; k <= hi; k++) amp = Math.max(amp, Math.hypot(re[k], im[k]) / n)
    lo = hi
    const l = Math.max(0, Math.min(1, (20 * Math.log10(amp) + 95) / 65))
    const b = Math.min(255, Math.round(l ** 1.43 * 325))
    const index = ((height - 1 - y) * width + x) * 4
    image.data.set([2, Math.max(3, b), Math.max(2, b * 0.6), 255], index)
  }
}
writeFileSync('public/spectrum.png', PNG.sync.write(image, { colorType: 2 }))
