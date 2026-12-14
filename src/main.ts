import { find } from './dom'
import { RoomAudio } from './audio'
import { Graphs } from './graphs'
import { Model, metres, sources } from './model'
import { Room } from './scene'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const title = find('h1')
function sizeTitle() {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return
  const style = getComputedStyle(title)
  ctx.font = `200 300px ${style.fontFamily}`
  ctx.letterSpacing = '-15px'
  const metrics = ctx.measureText('silence.wav')
  const ratio = (title.clientWidth - 2) / (metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight)
  title.style.fontSize = `${ratio * 300}px`
  title.style.setProperty('--start', `${1 + ratio * metrics.actualBoundingBoxLeft}px`)
}
new ResizeObserver(sizeTitle).observe(title)
document.fonts.ready.then(sizeTitle)
document.fonts.addEventListener('loadingdone', sizeTitle)
sizeTitle()

const room = new Room()
const model = new Model()
const audio = new RoomAudio()
const graphs = new Graphs()
const play = byId('play'),
  mute = byId('mute'),
  volume = byId<HTMLInputElement>('volume')
const device = byId<HTMLInputElement>('box')
const error = byId('failure')
const price = byId('price'),
  intro = price.textContent
const story = byId('story'),
  text = story.textContent
const list = byId('sounds')
const levels = sources.map(({ name }) => {
  const li = document.createElement('li'),
    status = document.createElement('span')
  li.textContent = name
  li.append(status)
  list.append(li)
  return status
})
let sound = false,
  pending = false,
  failed = false,
  request = 0,
  stamp = 0,
  elapsed = 0
let comparing: 'before' | 'after' | null = null
let savedCycles = 0
let activeBeforeHide = false
const visualOnly = () => model.phase !== 'idle' && !sound

function show() {
  const idle = model.phase === 'idle',
    quiet = model.phase === 'quiet',
    paused = model.phase === 'pause'
  const measured = audio.running && !idle
  byId('action').textContent = idle ? 'послушать комнату' : quiet ? 'поставить на паузу' : 'включить тишину'
  play.classList.toggle('playing', quiet)
  byId('output').textContent = idle ? 'без звука' : sound ? 'выключить звук' : 'включить звук'
  mute.classList.toggle('initial', idle)
  mute.classList.toggle('audible', sound)
  mute.setAttribute('aria-label', byId('output').textContent ?? '')
  mute.title = byId('output').textContent ?? ''
  byId('reset').hidden = idle && model.volume === 65 && model.device === 'box'
  byId('spectrum').hidden = !measured
  byId('still').hidden = measured || failed
  byId('scope').hidden = failed
  byId('signal').textContent = visualOnly() ? 'графики показывают сигнал модели' : 'спектрограмма комнаты'
  byId('past').textContent = measured ? '−12 с' : '0 с'
  byId('now').textContent = measured ? 'сейчас' : '12 с'
  byId('wave').hidden = !measured

  byId('comparison').hidden = !(measured && paused && model.peak > 0)
  byId('before').setAttribute('aria-pressed', String(comparing === 'before'))
  byId('after').setAttribute('aria-pressed', String(comparing === 'after'))
  volume.parentElement?.style.setProperty('--pos', `${model.volume}%`)
  const setting = metres(model.setting)
  volume.setAttribute('aria-valuetext', `${model.volume}%, ${setting}`)
  byId('metres').textContent = setting
  byId('radius-title').textContent = quiet ? 'радиус' : 'радиус при включении'
  const gain = model.levels
  levels.forEach((s, i) => {
    s.textContent = idle
      ? 'выключено'
      : !gain[i]
        ? 'тишина'
        : gain[i] < 0.995
          ? 'тише'
          : visualOnly()
            ? 'в модели'
            : 'слышно'
  })
  let phrase = intro
  if (quiet) {
    if (gain.every((l) => l === 0)) phrase = 'теперь тихо во всей квартире. часы всё ещё идут.'
    else if (!gain[1]) phrase = 'стрелка движется. часы больше не тикают.'
    else if (!gain[0]) phrase = 'ноутбук затих. с улицы по-прежнему доносятся машины.'
    else phrase = 'прибавь громкость, чтобы тишина дошла до ноутбука.'
  } else if (paused) {
    phrase =
      model.cycles > 1
        ? 'а теперь прислушайся к холодильнику на кухне.'
        : model.cycles
          ? visualOnly()
            ? 'теперь часы заметнее. они тикали и раньше.'
            : 'слышишь часы? они тикали и раньше.'
          : model.peak
            ? 'комната снова звучит как прежде.'
            : 'тишина ещё не успела заглушить ни одного звука.'
  }
  if (price.textContent !== phrase) price.textContent = phrase
  story.textContent =
    model.cycles > 1
      ? 'пока работаешь, легко забыть про холодильник на кухне. после паузы слышно даже, как он выключается.'
      : text
  error.hidden = !failed
  error.textContent = failed
    ? 'звук и графики недоступны. попробуй включить звук ещё раз или продолжай без него.'
    : ''
  audio.update(gain, model.sensitivity, sound, model.cycles)
}
async function start(audible: boolean) {
  if (pending) return
  const id = ++request
  pending = true
  failed = false
  try {
    await audio.start()
    if (id !== request || document.hidden) return
    if (!audio.running) throw Error('audio')
    sound = audible
  } catch {
    if (id !== request) return
    sound = false
    failed = true
    audio.reset()
  } finally {
    if (id === request) {
      pending = false
      if (model.phase === 'idle') model.advance()
      stamp = performance.now()
      show()
    }
  }
}
function cancel() {
  comparing = null
  audio.cancelCompare()
}
for (const id of ['listen', 'silent']) {
  byId(id).addEventListener('click', (e) => {
    e.preventDefault()
    const audible = id === 'listen'
    if (!audio.running) void start(audible)
    else {
      sound = audible
      show()
    }
    byId('player').scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
    play.focus({ preventScroll: true })
  })
}
play.addEventListener('click', () => {
  if (pending) return
  if (model.phase === 'idle') {
    void start(true)
    return
  }
  cancel()
  model.advance()
  if (model.phase === 'pause' && model.cycles) savedCycles = model.cycles
  if (!audio.running && !failed) void start(false)
  show()
})
mute.addEventListener('click', () => {
  if (pending) return
  if (model.phase === 'idle') {
    void start(false)
    return
  }
  if (!audio.running) {
    void start(true)
    return
  }
  sound = !sound
  show()
})
for (const id of ['before', 'after'] as const) {
  byId(id).addEventListener('click', () => {
    if (comparing === id) cancel()
    else {
      audio.compare(id, model.levels, model.peak, savedCycles)
      comparing = id
    }
    show()
  })
}
function settings() {
  model.volume = volume.valueAsNumber
  model.device = device.checked ? 'box' : 'phone'
  show()
}
volume.addEventListener('input', settings)
document.querySelector('fieldset')?.addEventListener('change', settings)
byId('reset').addEventListener('click', () => {
  ++request
  pending = false
  sound = false
  failed = false
  savedCycles = 0
  elapsed = 0
  cancel()
  audio.reset()
  graphs.clear()
  model.reset()
  room.reset()
  volume.value = String(model.volume)
  device.checked = true
  byId<HTMLDetailsElement>('sources').open = false
  show()
  play.focus({ preventScroll: true })
})
function hide() {
  ++request
  pending = false
  activeBeforeHide = audio.running
  sound = false
  cancel()
  audio.suspend()
  show()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hide()
  else {
    stamp = performance.now()
    if (activeBeforeHide && model.phase !== 'idle') void start(false)
  }
})
window.addEventListener('pagehide', hide)
function animate(now: number) {
  requestAnimationFrame(animate)
  if (document.hidden) return
  const dt = Math.max(0, Math.min(0.5, (now - stamp) / 1000))
  stamp = now
  if (model.phase !== 'idle') {
    if (sound && !audio.running) {
      sound = false
      show()
    }
    const prev = model.cycles
    if (audio.running || failed) {
      model.tick(dt)
      elapsed += dt
    }
    if (comparing && !audio.comparing) {
      comparing = null
      show()
    }
    if (prev !== model.cycles) show()
    audio.update(model.levels, model.sensitivity, sound, model.cycles)
    if (audio.running && audio.analyser) graphs.draw(audio.analyser)
  }
  room.draw(
    model,
    audio.running ? audio.time : elapsed,
    comparing === 'before' ? 0 : comparing === 'after' ? model.peak : model.cycles ? model.sensitivity : 0,
  )
}
document.documentElement.classList.add('ready')
settings()
requestAnimationFrame(animate)
