import { find } from './dom'
import { center, type Model } from './model'
import { frame, yaw } from './projection'
import type { makeCloud } from './cloud'

export class Room {
  private area = find<HTMLElement>('#view')
  private preview = find<HTMLImageElement>('#poster')
  private canvas = find<HTMLCanvasElement>('#cloud')
  private controls = find<HTMLElement>('#camera')
  private overlay = find<HTMLCanvasElement>('#zone')
  private cloud?: ReturnType<typeof makeCloud>
  private angle = yaw
  private zoom = 1
  private width = 1
  private height = 1
  private dirty = true
  private reduce = matchMedia('(prefers-reduced-motion: reduce)')
  private last = 0
  private key = ''
  visible = true
  constructor() {
    new ResizeObserver(() => {
      this.width = this.area.clientWidth
      this.height = this.canvas.clientHeight || this.preview.clientHeight
      this.dirty = true
    }).observe(this.area)
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting
      this.dirty = true
    }).observe(this.area)
    this.canvas.addEventListener('webglcontextlost', () => this.fallback())
    this.load().catch(() => this.fallback())
    let drag: { x: number; angle: number } | null = null
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return
      this.canvas.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, angle: this.angle }
    })
    this.canvas.addEventListener('lostpointercapture', () => {
      drag = null
    })
    this.canvas.addEventListener('pointermove', (e) => {
      if (!drag || !e.isPrimary) return
      this.orbit(drag.angle + ((e.clientX - drag.x) * 1.3) / this.width)
    })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.documentElement.classList.contains('immersive')) this.expand()
    })
    const slider = find<HTMLInputElement>('#zoom')
    const setZoom = (amount: number) => {
      this.zoom = Math.max(0.55, Math.min(1.65, amount))
      this.updateZoom()
      this.dirty = true
    }
    slider.addEventListener('input', () => setZoom(slider.valueAsNumber / 100))
    this.updateZoom()
    this.controls.addEventListener('click', (e) => {
      const cmd = (e.target as Element).closest('button')?.id
      if (cmd === 'left') this.orbit(this.angle - 0.18)
      if (cmd === 'right') this.orbit(this.angle + 0.18)
      if (cmd === 'home') this.reset()
      if (cmd === 'expand') this.expand()
      if (cmd === 'far') setZoom(this.zoom - 0.1)
      if (cmd === 'near') setZoom(this.zoom + 0.1)
    })
  }
  private expand() {
    const active = document.documentElement.classList.toggle('immersive')
    const label = active ? 'закрыть полный экран' : 'на весь экран'
    const btn = find('#expand')
    btn.setAttribute('aria-label', label)
    btn.setAttribute('aria-pressed', String(active))
    btn.title = label
    for (const element of document.querySelectorAll<HTMLElement>(
      '.cover,.transport,.deck,.reverse,.listening,footer',
    )) {
      element.inert = active
    }
    this.height = this.canvas.clientHeight
    this.width = this.canvas.clientWidth
    this.dirty = true
  }
  private async load() {
    const [module, res] = await Promise.all([import('./cloud'), fetch('./room.bin.gz')])
    if (!res.ok) throw Error('scan')
    let bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes[0] === 31 && bytes[1] === 139) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    }
    if (bytes.length < 80000 || bytes.length % 8) throw Error('data')
    this.cloud = module.makeCloud(this.canvas, bytes)
    this.height = this.preview.clientHeight
    this.width = this.preview.clientWidth
    this.dirty = true
  }
  private orbit(angle: number) {
    this.angle = Math.max(-0.99, Math.min(0.11, angle))
    this.dirty = true
  }
  private updateZoom() {
    const slider = find<HTMLInputElement>('#zoom')
    slider.value = String(Math.round(100 * this.zoom))
    slider.setAttribute('aria-valuetext', `${slider.value}%`)
    find<HTMLButtonElement>('#far').disabled = this.zoom <= 0.55
    find<HTMLButtonElement>('#near').disabled = this.zoom >= 1.65
  }
  reset() {
    this.angle = yaw
    this.zoom = 1
    this.updateZoom()
    this.dirty = true
  }
  private fallback() {
    if (document.documentElement.classList.contains('immersive')) this.expand()
    this.cloud = undefined
    this.controls.hidden = true
    this.canvas.hidden = true
    this.preview.hidden = false
    this.overlay.hidden = false
    this.dirty = true
  }
  private zone(r: number) {
    const f = frame()
    const ctx = this.overlay.getContext('2d')
    if (!ctx) return
    const width = 1000,
      height = Math.round((width * f.height) / f.width)
    this.overlay.width = width
    this.overlay.height = height
    if (!r) return
    ctx.strokeStyle = '#00ff98'
    ctx.lineWidth = 2.8
    ctx.setLineDash([3, 3])
    // Intersect the actual sphere with the floor, desk and both walls.
    for (const [j, plane] of [
      [1, 0],
      [1, 0.77],
      [2, -2.1],
      [0, 3.4],
    ]) {
      const rr = Math.sqrt(r * r - (plane - center[j]) ** 2)
      if (!Number.isFinite(rr)) continue
      ctx.beginPath()
      for (let i = 0; i <= 480; i++) {
        const a = (i / 240) * Math.PI
        const p = [...center]
        p[j] = plane
        p[(j + 1) % 3] += Math.sin(a) * rr
        p[(j + 2) % 3] += Math.cos(a) * rr
        const [x, y] = f.screen(p[0], p[1], p[2])
        const cut =
          Math.abs(p[0]) > 3.41 ||
          p[1] < 0 ||
          p[1] > 2.8 ||
          Math.abs(p[2]) > 2.11 ||
          (plane === 0.77 && (p[0] < -2.85 || p[0] > -0.73 || p[2] > -0.65 || p[2] < -1.86))
        if (cut || !i) ctx.moveTo(width * x, height * y)
        else ctx.lineTo(width * x, height * y)
      }
      ctx.stroke()
    }
    this.preview.style.filter = r > 5.4 ? 'brightness(.66)' : ''
  }
  draw(model: Model, time: number, power: number) {
    if (!this.visible || this.height <= 1 || this.width <= 1) return
    const now = performance.now(),
      delta = now - this.last
    const active = model.phase !== 'idle'
    const moving = active && !this.reduce.matches
    const key = [model.radius, model.device, active, Math.floor(time)].join('/')
    if (!this.dirty && (this.cloud && moving ? delta < 30 : this.key === key)) return
    this.key = key
    this.dirty = false
    this.last = now
    if (!this.cloud) {
      if (!model.radius) this.preview.style.filter = ''
      this.zone(model.radius)
      return
    }
    try {
      this.cloud.render(
        this.width,
        this.height,
        this.angle,
        this.zoom,
        model.radius,
        model.device === 'phone' ? 1 : 2,
        time,
        power,
        moving,
        delta,
      )
      this.canvas.hidden = false
      this.controls.hidden = false
      this.overlay.hidden = true
      this.preview.hidden = true
    } catch {
      this.fallback()
    }
  }
}
