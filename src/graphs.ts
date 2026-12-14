import { find, context } from './dom'
export class Graphs {
  private scope = find<HTMLCanvasElement>('#spectrum')
  private wave = find<HTMLCanvasElement>('#wave')
  private line = context(this.wave)
  private ctx = context(this.scope)
  private frequency = new Uint8Array(2048)
  private signal = new Float32Array(4096)
  private last = -1
  private start = 0
  private column: ImageData
  private reduce = matchMedia('(prefers-reduced-motion: reduce)')
  private visible = true
  constructor() {
    this.scope.width = 720
    this.scope.height = 128
    this.wave.width = 560
    this.wave.height = 84
    this.column = this.ctx.createImageData(1, this.scope.height)
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting
    }).observe(find('#player'))
  }
  clear() {
    this.ctx.clearRect(0, 0, this.scope.width, this.scope.height)
    this.line.clearRect(0, 0, this.wave.width, this.wave.height)
    this.last = -1
  }
  draw(a: AnalyserNode) {
    const t = a.context.currentTime
    if (this.last < 0) {
      this.start = t
      this.last = 0
    }
    const frame = Math.floor(60 * (t - this.start))
    const dx = Math.min(720, frame - this.last)
    if (dx < (this.reduce.matches ? 12 : 2)) return
    if (!this.visible) {
      this.clear()
      return
    }
    this.last = frame
    a.getFloatTimeDomainData(this.signal)
    const line = this.line
    line.clearRect(0, 0, 560, 84)
    line.strokeStyle = '#00ff98'
    line.lineWidth = 2
    line.beginPath()
    for (let i = 0; i < 560; i++) {
      const y = 42 - Math.max(-41, Math.min(41, this.signal[1856 + i * 4] * 620))
      if (!i) line.moveTo(0, y)
      else line.lineTo(i, y)
    }
    line.stroke()
    a.getByteFrequencyData(this.frequency)
    const { ctx, column, scope } = this
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(scope, -dx, 0)
    ctx.globalCompositeOperation = 'source-over'
    const bin = a.context.sampleRate / a.fftSize
    let prev = 1
    for (let y = 0; y < 128; y++) {
      const high = Math.ceil((20 + 8000 * ((y + 1) / 128) ** 2) / bin)
      let level = 0
      for (let j = prev; j <= high; j++) level = Math.max(level, this.frequency[j] || 0)
      prev = high
      const k = (127 - y) * 4
      const v = Math.min(255, Math.round((level / 255) ** 1.43 * 325))
      column.data[k] = 2
      column.data[k + 1] = Math.max(3, v)
      column.data[k + 2] = Math.max(2, v * 0.6)
      column.data[k + 3] = 255
    }
    for (let x = 720 - dx; x < 720; x++) ctx.putImageData(column, x, 0)
  }
}
