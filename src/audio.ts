// The room is printed once, in memory. All pitches, noises, events and
// reflections below are synthesized locally. No network or microphone input.
const RATE = 24_000
const TAU = Math.PI * 2
const PAN = [-0.22, 0, -0.48, 0.19, 0.45]
const CLIP = 4.5
const ALL = [1, 1, 1, 1, 1]
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const frames = (seconds: number) => Math.round(seconds * RATE)
type Tape = Float32Array<ArrayBuffer>

// Fixed seeds keep both versions of the comparison sample-identical at source.
function noise(seed: number) {
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return seed / 2147483648
  }
}

function low(hz: number) {
  const pole = 1 - Math.exp((-TAU * hz) / RATE)
  let y = 0
  return (x: number) => (y += (x - y) * pole)
}

// A short contact, followed by the resonances of the struck material.
function strike(tape: Tape, at: number, strength: number, pitch: number, decay: number, seed: number) {
  const r = noise(seed)
  const from = frames(at)
  const to = Math.min(tape.length, from + frames(5 * decay))
  for (let i = from; i < to; i++) {
    const t = (i - from) / RATE
    const a = TAU * pitch * t
    const click = r() * Math.exp(-t / 0.0014)
    const ring =
      (0.53 * Math.sin(a) + 0.31 * Math.sin(1.63 * a) + 0.18 * Math.sin(2.71 * a)) * Math.exp(-t / decay)
    tape[i] += strength * (1 - Math.exp(-t / 0.00029)) * (click + ring)
  }
}

function relay(tape: Tape, at: number, gain: number) {
  strike(tape, at, 1.0 * gain, 498, 0.012, 2184)
  strike(tape, at + 0.018, 0.72 * gain, 1017, 0.007, 9427)
  strike(tape, at + 0.023, 0.61 * gain, 142, 0.034, 5846)
}

// Print early reflections, trim the preroll and splice the loop, normalizing
// steady layers by energy and isolated events by peak.
function print(tape: Tape, seconds: number, level: number, transient = false, room = 1) {
  const size = frames(seconds)
  const tail = tape.length - size
  const bounce = low(1900)
  const smear = low(850)
  const wet = new Float32Array(tape.length)
  for (let j = 0; j < tape.length; j++) {
    const early = 0.17 * (tape[j - 139] ?? 0) - 0.12 * (tape[j - 267] ?? 0) + 0.09 * (tape[j - 491] ?? 0)
    const late = 0.11 * (tape[j - 790] ?? 0) + 0.07 * (tape[j - 1113] ?? 0) - 0.06 * (tape[j - 1499] ?? 0)
    wet[j] = tape[j] + room * (bounce(early) + smear(late))
  }
  const result = wet.subarray(tail)
  let mean = 0
  for (let i = 0; i < size; i++) {
    if (i >= size - tail) {
      const j = i + tail - size
      const weight = 0.5 - 0.5 * Math.cos((Math.PI * j) / tail)
      result[i] += (wet[j] - result[i]) * weight
    }
    mean += result[i]
  }
  mean /= size
  let peak = 0,
    power = 0
  for (let i = 0; i < size; i++) {
    const x = result[i] - mean
    result[i] = x
    peak = Math.max(peak, Math.abs(x))
    power += x * x
  }
  const scale = level / (transient ? peak : Math.sqrt(power / size))
  for (let i = 0; i < size; i++) result[i] *= scale
  return result
}

const preroll = 0.125
function blank(seconds: number) {
  return new Float32Array(frames(seconds + preroll))
}

function fan() {
  const length = 6.43,
    out = blank(length),
    r = noise(54981)
  const body = low(530),
    vent = low(2450),
    rumble = low(118),
    casing = low(1550)
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE
    const rpm = 1 + 0.015 * Math.sin(1.3 * t) + 0.003 * Math.sin(4.6 * t)
    phase += (TAU * 58 * rpm) / RATE
    const blades = 0.044 * Math.sin(7 * phase) + 0.018 * Math.sin(14 * phase) + 0.065 * Math.sin(2 * phase)
    const air = r()
    const bass = rumble(air)
    const hiss = casing(0.27 * (vent(air) - bass) + 0.78 * (body(air) - bass))
    out[i] = (hiss * (1 + 0.048 * Math.sin(phase)) + blades) * (1 + 0.1 * Math.sin(t * 0.94))
  }
  return print(out, length, 0.015, false, 0.68)
}

function clock() {
  const length = 6,
    out = blank(length)
  for (let beat = 0; beat < length; beat++) {
    const at = beat + preroll + 0.006
    const pitch = [1290, 1006, 1253, 1047, 1272, 1026][beat]
    strike(out, at, 0.46, 2167, 0.003, 4645 + beat)
    strike(out, at + 0.0016, beat % 2 ? 0.85 : 1, pitch, 0.0077, 8984 + beat)
    strike(out, at + 0.0059, 0.46, 472, 0.014, 1293 + beat)
    strike(out, at + 0.016, 0.43, pitch * 1.49, 0.0053, 9581 + beat)
  }
  return print(out, length, 0.064, true, 1.63)
}

function street() {
  const length = 21.29,
    out = blank(length),
    r = noise(219874)
  const lane = low(425),
    wind = low(185),
    sub = low(65),
    wall = low(1170)
  for (let i = 0; i < out.length; i++) {
    const x = r()
    out[i] = 0.31 * wall(lane(x) + 0.74 * wind(x) - 1.74 * sub(x))
  }
  // Motive sound bends down in pitch at the window. Tyre wash leads and
  // follows it, with air and low road rumble on different envelopes.
  function car(at: number, speed: number, pitch: number, amp: number) {
    const road = low(310),
      tire = low(1670),
      glass = low(920),
      frame = low(1950)
    let phase = 0
    const from = Math.max(0, frames(at - 4.6 / speed + preroll))
    const to = Math.min(out.length, frames(at + 4.6 / speed + preroll))
    for (let i = from; i < to; i++) {
      const d = (i / RATE - preroll - at) * speed
      const angle = d / Math.sqrt(1 + d * d)
      const distance = 1 / (1 + d * d)
      const edge = clamp(4.6 - Math.abs(d))
      const x = r(),
        lowRoad = road(x)
      const wash = frame(0.65 * (tire(x) - lowRoad) + 0.48 * (glass(x) - lowRoad))
      phase += (TAU * pitch * (1 - 0.077 * angle)) / RATE
      const motor = 0.15 * Math.sin(phase) + 0.085 * Math.sin(2 * phase) + 0.034 * Math.sin(4 * phase)
      out[i] += amp * edge * ((motor + lowRoad * 0.89) * Math.sqrt(distance) + wash * distance)
    }
  }
  car(1.85, 1.17, 102, 0.85)
  car(9.72, 0.92, 83, 1.06)
  car(11.45, 1.87, 136, 0.56)
  car(17.91, 1.39, 93, 0.62)
  return print(out, length, 0.0195, false, 0.79)
}

function fridge() {
  const length = 14.78,
    out = blank(length),
    r = noise(312119)
  const chassis = low(310),
    bass = low(74)
  let motor = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE - preroll
    const stop = clamp((t - 3.28) / 0.19),
      restart = clamp((t - 6.73) / 0.34)
    const level = 1 - stop + restart
    const speed = 0.92 + 0.08 * level + 0.0014 * Math.sin(t * 4.5)
    motor += (TAU * 49.87 * speed) / RATE
    const x = r()
    const drone = Math.sin(motor) * 0.43 + Math.sin(2 * motor) * 0.62 + 0.3 * Math.sin(3 * motor)
    const rattle = Math.sin(motor * 6.029 + 0.37 * Math.sin(t * 3.3)) * (0.12 + 0.078 * Math.sin(t * 9.91))
    const shake = 0.27 * Math.sin(4 * motor) + 0.18 * Math.sin(7 * motor) + 0.09 * Math.sin(11 * motor)
    const vibration = shake * (1 + 0.39 * Math.sin(t * 17.12)) + (chassis(x) - bass(x)) * 1.03
    out[i] = level * (drone + vibration + rattle) * (1 + 0.078 * Math.sin(3.7 * t))
  }
  relay(out, preroll + 3.28, 2.26)
  relay(out, preroll + 6.71, 1.87)
  return print(out, length, 0.0105, false, 1.8)
}

function upstairs() {
  const length = 16.83,
    out = blank(length),
    r = noise(4184)
  function drag(at: number, duration: number, gain: number) {
    const floor = low(420),
      grain = low(91)
    const from = frames(at + preroll)
    let phase = 0
    for (let i = 0; i < frames(duration); i++) {
      const u = i / frames(duration)
      const env = Math.sin(Math.PI * u)
      const x = r()
      phase += (TAU * (122 + 64 * env + 21 * Math.sin(16 * u) + 7.2 * x)) / RATE
      const creak = Math.sin(phase) + 0.38 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase)
      const friction = (floor(x) - grain(x)) * 4.2 + 0.22 * creak
      out[from + i] += gain * env * friction * (1 + 0.47 * Math.sin(35 * u ** 1.26))
    }
  }
  function step(at: number, gain: number) {
    strike(out, at + preroll, gain, 73, 0.056, frames(at))
    strike(out, at + preroll + 0.021, 0.52 * gain, 109, 0.033, 109)
  }
  step(2.91, 1.23)
  step(3.48, 1.76)
  drag(3.65, 0.42, 0.71)
  step(4.08, 1.34)
  step(10.49, 1.06)
  drag(11.05, 0.64, 0.77)
  drag(11.92, 0.24, 0.43)
  step(12.17, 1.51)
  step(12.98, 1.39)
  step(13.69, 0.98)
  const ceiling = low(680),
    plaster = low(390)
  for (let i = 0; i < out.length; i++) out[i] = plaster(ceiling(out[i]))
  return print(out, length, 0.064, true, 1.81)
}

function roomTapes() {
  return [fan(), clock(), street(), fridge(), upstairs()]
}

function makeBuffers(ctx: AudioContext) {
  const click = new Float32Array(frames(0.25))
  relay(click, 0.01, 0.039)
  return [...roomTapes(), click].map((data) => {
    const buffer = ctx.createBuffer(1, data.length, RATE)
    buffer.copyToChannel(data, 0)
    return buffer
  })
}

const destinations = new WeakMap<AudioParam, number>()
function ramp(param: AudioParam, value: number, now: number, seconds = 0.09) {
  if (destinations.get(param) === value) return
  const current = param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(current, now)
  param.linearRampToValueAtTime(value, now + seconds)
  destinations.set(param, value)
}

function balance(sensitivity: number, cycles: number) {
  const focus = cycles ? Math.sqrt(clamp(sensitivity)) : 0
  const second = cycles >= 2
  // De-emphasize the bed as the clock or compressor comes forward.
  return {
    gain: [
      1 - (second ? 0.34 : 0.14) * focus,
      1 + (second ? 1.66 : 3.04) * focus,
      1 - (second ? 0.42 : 0.18) * focus,
      1 + (second ? 1.15 : 0.16) * focus,
      1 - 0.15 * focus,
    ].map((level) => (second ? level * (1 - 0.1 * focus * focus) : level)),
    clockEQ: (second ? 1.2 : 2.75) * focus,
    fridgeEQ: (second ? 2.2 : 0.46) * focus,
  }
}

// Offline source for static artwork, at the same 24 kHz as the original tapes.
// Downmix a mono voice after constant-power stereo panning to (left + right) / 2.
export function previewMono(seconds: number, sensitivity = 0): Float32Array {
  const mono = new Float32Array(frames(seconds))
  const { gain } = balance(sensitivity, 1)
  roomTapes().forEach((tape, i) => {
    const angle = ((PAN[i] + 1) * Math.PI) / 4
    const weight = gain[i] * (Math.cos(angle) + Math.sin(angle)) * 0.5
    for (let j = 0; j < mono.length; j++) mono[j] += weight * tape[j % tape.length]
  })
  return mono
}

class Mix {
  readonly bus: GainNode
  readonly start: number
  private voices: { source: AudioBufferSourceNode; filter: BiquadFilterNode; volume: GainNode }[]
  private ctx: AudioContext
  private buffers: AudioBuffer[]
  private click?: AudioBufferSourceNode
  private cycles = 0

  constructor(
    ctx: AudioContext,
    buffers: AudioBuffer[],
    destination: AudioNode,
    at: number,
    preview = false,
  ) {
    this.ctx = ctx
    this.buffers = buffers
    this.start = at
    this.bus = ctx.createGain()
    this.bus.gain.value = 0
    this.bus.connect(destination)
    this.voices = PAN.map((pan, i) => {
      const source = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      const volume = ctx.createGain()
      const stereo = ctx.createStereoPanner()
      source.buffer = buffers[i]
      source.loop = !preview
      stereo.pan.value = pan
      filter.type = 'peaking'
      filter.frequency.value = i === 1 ? 1460 : 219
      filter.Q.value = 0.74
      filter.gain.value = 0
      source.connect(filter).connect(volume).connect(stereo).connect(this.bus)
      source.start(at)
      if (preview) source.stop(at + CLIP)
      return { source, filter, volume }
    })
  }

  update(levels: number[], sensitivity: number, cycles: number, preview = false) {
    const now = this.ctx.currentTime
    const tone = balance(sensitivity, cycles)
    this.voices.forEach(({ filter, volume }, i) => {
      const gain = tone.gain[i] * clamp(levels[i] ?? 0)
      const eq = i === 1 ? tone.clockEQ : i === 3 ? tone.fridgeEQ : 0
      if (preview) {
        volume.gain.value = gain
        filter.gain.value = eq
      } else {
        ramp(volume.gain, gain, now)
        ramp(filter.gain, eq, now, 0.14)
      }
    })
    // The second pause reveals a separate relay contact near the compressor.
    // Comparisons keep the very same source material on both passes.
    if (!preview && cycles >= 2 && cycles > this.cycles && sensitivity > 0) {
      this.click?.stop(now)
      this.click = this.ctx.createBufferSource()
      this.click.buffer = this.buffers[5]
      this.click.connect(this.voices[3].filter)
      this.click.start(now + 0.43)
    }
    this.cycles = cycles
  }

  stop() {
    const now = this.ctx.currentTime
    ramp(this.bus.gain, 0, now, 0.032)
    for (const { source } of this.voices) source.stop(now + 0.04)
    this.click?.stop(now + 0.04)
  }
}

function limiter(ctx: AudioContext) {
  // Symmetric soft knee, unity below 0.5. Zero maps to exactly zero.
  const limit = ctx.createWaveShaper()
  limit.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i - 2048) / 2048
    if (Math.abs(x) <= 0.5) return x
    return Math.sign(x) * (0.5 + 0.23 * Math.tanh((Math.abs(x) - 0.5) / 0.23))
  })
  return limit
}

export class RoomAudio {
  private ctx?: AudioContext
  private buffers?: AudioBuffer[]
  private main?: Mix
  private preview?: Mix
  private sum?: WaveShaperNode
  private analysis: AnalyserNode | null = null
  private output?: GainNode
  private wanted = false
  private suspending?: number

  get analyser() {
    return this.analysis
  }
  get running() {
    return this.wanted && this.ctx?.state === 'running'
  }
  get comparing() {
    if (this.ctx && this.preview && this.ctx.currentTime >= this.preview.start + CLIP) {
      this.preview = undefined
    }
    return !!this.preview
  }
  get time() {
    const mix = this.comparing ? this.preview : this.main
    return this.ctx && mix ? Math.max(0, this.ctx.currentTime - mix.start) : 0
  }

  async start() {
    window.clearTimeout(this.suspending)
    if (this.ctx?.state === 'closed') this.reset()
    if (!this.ctx) {
      const ctx = new AudioContext()
      this.ctx = ctx
      this.output = ctx.createGain()
      this.output.gain.value = 0
      this.sum = limiter(ctx)
      this.analysis = ctx.createAnalyser()
      this.analysis.fftSize = 4096
      this.analysis.smoothingTimeConstant = 0
      this.analysis.minDecibels = -95
      this.analysis.maxDecibels = -30
      this.sum.connect(this.analysis).connect(this.output).connect(ctx.destination)
    }
    const ctx = this.ctx
    this.wanted = true
    // Resume inside the user gesture, before any potentially expensive work.
    await ctx.resume()
    if (!this.wanted || this.ctx !== ctx) return
    if (!this.main && this.sum) {
      this.buffers ??= makeBuffers(ctx)
      this.main = new Mix(ctx, this.buffers, this.sum, ctx.currentTime + 0.03)
      ramp(this.main.bus.gain, 1, ctx.currentTime, 0.1)
    }
    ctx.onstatechange = () => {
      if (ctx === this.ctx && ctx.state !== 'running' && this.wanted) this.suspend()
    }
  }

  update(levels: number[], sensitivity: number, audible: boolean, cycles: number) {
    if (!this.ctx || !this.main || !this.output) return
    this.main.update(levels, sensitivity, cycles)
    ramp(this.output.gain, audible && this.running ? 1 : 0, this.ctx.currentTime, audible ? 0.115 : 0.034)
  }

  compare(mode: 'before' | 'after', _levels: number[], sensitivity: number, cycles: number) {
    if (!this.running || !this.ctx || !this.main || !this.sum || !this.buffers) return
    const now = this.ctx.currentTime
    this.preview?.stop()
    const at = now + 0.038
    const preview = new Mix(this.ctx, this.buffers, this.sum, at, true)
    preview.update(ALL, mode === 'after' ? sensitivity : 0, cycles, true)
    this.preview = preview
    // Schedule on the audio clock, independent of rendering and timer throttling.
    const live = this.main.bus.gain
    const current = live.value
    live.cancelScheduledValues(now)
    live.setValueAtTime(current, now)
    live.linearRampToValueAtTime(0, at)
    live.setValueAtTime(0, at + CLIP - 0.055)
    live.linearRampToValueAtTime(1, at + CLIP)
    destinations.delete(live)
    preview.bus.gain.setValueAtTime(0, now)
    preview.bus.gain.linearRampToValueAtTime(1, at + 0.025)
    preview.bus.gain.setValueAtTime(1, at + CLIP - 0.055)
    preview.bus.gain.linearRampToValueAtTime(0, at + CLIP)
  }

  cancelCompare() {
    if (!this.preview || !this.ctx || !this.main) return
    this.preview.stop()
    this.preview = undefined
    ramp(this.main.bus.gain, 1, this.ctx.currentTime, 0.048)
  }

  suspend() {
    this.wanted = false
    this.cancelCompare()
    const ctx = this.ctx
    if (!ctx || !this.output) return
    if (ctx.state === 'running') {
      ramp(this.output.gain, 0, ctx.currentTime, 0.034)
    } else {
      // An interrupted device has no running clock on which to fade.
      const gate = this.output.gain
      gate.cancelScheduledValues(ctx.currentTime)
      gate.setValueAtTime(0, ctx.currentTime)
      destinations.set(gate, 0)
    }
    window.clearTimeout(this.suspending)
    this.suspending = window.setTimeout(() => {
      if (!this.wanted && this.ctx === ctx && ctx.state === 'running') {
        void ctx.suspend().catch(() => undefined)
      }
    }, 65)
  }

  reset() {
    this.wanted = false
    window.clearTimeout(this.suspending)
    const ctx = this.ctx
    if (ctx) {
      ctx.onstatechange = null
      if (this.output) ramp(this.output.gain, 0, ctx.currentTime, 0.034)
      window.setTimeout(() => void ctx.close().catch(() => undefined), 65)
    }
    this.ctx = this.main = this.preview = this.output = this.sum = undefined
    this.analysis = null
  }
}
