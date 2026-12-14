export type XYZ = [number, number, number]
export const center: XYZ = [-1.06, 0.84, -1.06]
export const sources: { name: string; at: XYZ }[] = [
  { name: 'вентилятор ноутбука', at: [-1.57, 0.79, -1.23] },
  { name: 'настенные часы', at: [-0.31, 1.94, -1.983] },
  { name: 'машины за окном', at: [-2.75, 1.72, -2.16] },
  { name: 'холодильник на кухне', at: [0.77, 1.03, -2.94] },
  { name: 'стул этажом выше', at: [2.91, 2.94, 1.63] },
]
export const distances = sources.map(({ at }) => Math.hypot(...at.map((v, i) => v - center[i])))
export type Device = 'box' | 'phone'
export type Phase = 'idle' | 'room' | 'quiet' | 'pause'

export function levelsAt(r: number) {
  return distances.map((d, i) => {
    const x = Math.max(0, Math.min(1, 0.5 + (d - r) / (i === 0 ? 0.34 : 0.54)))
    return x * x * (3 - 2 * x)
  })
}
export function metres(r: number) {
  return `${r.toFixed(1).replace('.', ',')} м`
}

export class Model {
  phase: Phase = 'idle'
  device: Device = 'box'
  volume = 65
  sensitivity = 0
  peak = 0
  cycles = 0
  private exposure = 0
  get setting() {
    return this.device === 'box' ? 8 * (this.volume / 100) ** 2 : this.volume / 100
  }
  get radius() {
    return this.phase === 'quiet' ? this.setting : 0
  }
  get levels() {
    return levelsAt(this.radius)
  }
  advance() {
    if (this.phase === 'idle') this.phase = 'room'
    else if (this.phase === 'quiet') {
      this.phase = 'pause'
      if (this.exposure > 0.005) {
        this.cycles++
        this.peak = this.sensitivity
      }
      this.exposure = 0
    } else this.phase = 'quiet'
  }
  tick(seconds: number) {
    if (this.phase === 'idle') return
    const suppression = this.levels.reduce((sum, v) => sum + 1 - v, 0) / sources.length
    if (suppression > 0) {
      const dose = seconds * 0.14 * Math.sqrt(suppression)
      this.exposure += dose
      this.sensitivity = 1 - (1 - this.sensitivity) * Math.exp(-dose)
    } else if (this.sensitivity > 0) {
      this.sensitivity = Math.max(0, this.sensitivity - seconds / (24 + 32 * this.sensitivity))
      if (!this.sensitivity) {
        this.cycles = 0
        this.exposure = 0
      }
    }
  }
  reset() {
    Object.assign(this, new Model())
  }
}
