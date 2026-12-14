import { chromium } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = process.env.SITE_URL || 'http://127.0.0.1:4173/'
const dest = 'test-results'
mkdirSync(dest, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
  args: ['--enable-unsafe-swiftshader', '--mute-audio'],
})
const errors = []
async function open(options = {}, setup = null) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...options })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (e) => {
    errors.push(e.message)
  })
  if (setup) await setup(page)
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  return page
}
async function shot(page, name) {
  await page.screenshot({ path: `${dest}/${name}.png` })
}
async function inspect(page) {
  return page.evaluate(() => {
    function rect(s) {
      return document.querySelector(s).getBoundingClientRect()
    }
    const visible = (a, b) =>
      a.right > b.left + 1 && a.left < b.right - 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
    const lines = rect('.promise')
    const over =
      document.documentElement.scrollWidth > innerWidth ||
      lines.top < 0 ||
      rect('#download').right > innerWidth ||
      visible(rect('.transport'), rect('.notice'))
    return {
      over,
      width: innerWidth,
      heading: Math.round(rect('h1').width),
      play: Math.round(rect('#play').bottom),
    }
  })
}
async function goPlayer(page) {
  await page.locator('#player').evaluate((el) => el.scrollIntoView())
  await page.waitForSelector('#cloud:visible')
  await page.waitForTimeout(300)
}
async function screenshots() {
  const page = await open()
  for (const [width, height] of [
    [320, 640],
    [360, 800],
    [390, 844],
    [706, 854],
    [768, 1024],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(300)
    const check = await inspect(page)
    console.log(check)
    await shot(page, width)
    assert.equal(check.over, false)
    await goPlayer(page)
    await shot(page, `player-${width}`)
    const pos = await page.locator('#still').boundingBox()
    if (height >= 800) assert.ok(pos.y + pos.height <= height + 1)
    await page.evaluate(() => window.scrollTo(0, 0))
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addStyleTag({ content: ':root {--font-body:"Inter",sans-serif} ' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(200)
  await shot(page, 'inter')
  await page.close()
  const zoom = await open({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 })

  await shot(zoom, 'zoom200')
  assert.equal((await inspect(zoom)).over, false)
  await zoom.close()
}
async function testRoom() {
  const page = await open({}, (p) =>
    p.addInitScript(() => {
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (node, ...args) {
        if (node instanceof AudioDestinationNode) window.finalGain = this
        if (this instanceof AnalyserNode) window.mix = this
        return connect.call(this, node, ...args)
      }
      window.amplitude = () => {
        const data = new Float32Array(window.mix.fftSize)
        window.mix.getFloatTimeDomainData(data)
        return data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      }
    }),
  )
  const button = (id) => page.locator(`#${id}`)
  const wait = (ms) => page.waitForTimeout(ms)
  await goPlayer(page)
  await page.mouse.move(640, 350)
  await page.mouse.down()
  await page.mouse.move(382, 340, { steps: 5 })
  await page.mouse.up()
  await shot(page, 'angle')
  await button('home').click()
  await button('far').click()
  assert.equal(await button('zoom').inputValue(), '90')
  await button('zoom').press('Home')
  assert.equal(await button('zoom').inputValue(), '55')
  await button('near').click()
  assert.equal(await button('zoom').inputValue(), '65')
  await button('home').click()
  await button('expand').click()
  await wait(300)
  await shot(page, 'full')
  await page.keyboard.press('Escape')
  assert.equal(await button('expand').getAttribute('aria-pressed'), 'false')
  await button('phone').check()
  assert.equal(await page.evaluate(() => !!window.mix), false)
  await button('listen').focus()
  await page.keyboard.press('Enter')
  await page.waitForSelector('#wave:visible')
  await wait(950)
  await page.waitForFunction(() => window.amplitude() > 0.005)
  console.log('normal', await page.evaluate(() => window.amplitude()))
  await button('volume').press('End')
  await button('play').press('Enter')
  await wait(440)
  assert.match(await button('metres').innerText(), /1,0/)
  assert.ok(await page.evaluate(() => window.amplitude() > 0))
  await button('box').check()
  await wait(490)
  assert.equal(await page.evaluate(() => window.amplitude()), 0)
  console.log('full silence', await page.evaluate(() => window.amplitude()))
  await wait(4800)
  await button('play').click()
  await wait(680)
  assert.ok(await page.evaluate(() => window.amplitude() > 0))
  assert.match(await button('price').innerText(), /часы/)
  await button('before').click()
  await wait(420)
  await button('after').click()
  await wait(420)
  await shot(page, 'compare')
  await button('play').click()
  await button('volume').press('Home')
  await wait(350)
  assert.ok(await page.evaluate(() => window.amplitude() > 0))
  await button('volume').fill('49')
  await wait(1450)
  await goPlayer(page)
  await shot(page, 'radius')
  await button('play').click()
  await wait(470)
  assert.match(await button('price').innerText(), /холодильник/)
  await button('mute').click()
  await wait(220)
  assert.equal(await page.evaluate(() => window.finalGain.gain.value), 0)
  assert.ok(await page.evaluate(() => window.amplitude() > 0))
  await button('mute').click()
  await wait(280)
  assert.equal(await page.evaluate(() => window.finalGain.gain.value), 1)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wait(200)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wait(460)
  assert.equal(await page.evaluate(() => window.finalGain.gain.value), 0)
  await button('reset').click()
  assert.equal(await button('volume').inputValue(), '65')
  assert.equal(await button('wave').isVisible(), false)
  await button('mute').click()
  await page.waitForSelector('#wave:visible')
  await button('play').click()
  await wait(190)
  await button('play').click()
  await page.waitForFunction(
    () => document.querySelector('#price').textContent.includes('как прежде'),
    null,
    { timeout: 8500 },
  )
  console.log('recovery complete')
  await button('reset').click()
  const [dl] = await Promise.all([page.waitForEvent('download'), button('download').click()])
  assert.equal(dl.suggestedFilename(), 'silence.wav')
  const data = readFileSync(await dl.path())
  assert.equal(data.length, 5292044)
  assert.deepEqual(data, readFileSync('public/silence.wav'))
  console.log('download', dl.suggestedFilename(), data.length)
  await page.close()
}
async function fallbacks() {
  const page = await open({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  await page.tap('#silent')
  await page.waitForSelector('#cloud:visible')
  await page.tap('#right')
  await page.waitForSelector('#wave:visible')
  await page.tap('#play')
  await page.waitForTimeout(430)
  await shot(page, 'mobile-active')
  await page.tap('#play')
  await page.tap('#phone')
  await page.tap('#reset')
  await page.close()
  const noGl = await open({}, (p) =>
    p.addInitScript(() => {
      const create = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (id, ...args) {
        return id === 'webgl2' ? null : create.call(this, id, ...args)
      }
    }),
  )
  await noGl.click('#silent')
  await noGl.waitForTimeout(800)
  await noGl.click('#play')
  await noGl.waitForTimeout(480)
  assert.ok(await noGl.isVisible('#poster'))
  assert.ok(
    await noGl.evaluate(() =>
      document
        .querySelector('#zone')
        .getContext('2d')
        .getImageData(0, 0, 1000, 690)
        .data.some((v) => v > 0),
    ),
  )
  await shot(noGl, 'no-webgl')
  await noGl.close()
  const broken = await open({}, async (p) => {
    await p.route('**/room.bin.gz', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1350))
      await route.abort()
    })
    await p.addInitScript(() => {
      window.AudioContext = undefined
    })
  })
  await broken.click('#play')
  assert.ok(await broken.isVisible('#failure'))
  await broken.waitForTimeout(1500)
  assert.ok(await broken.isVisible('#poster'))
  await broken.close()
  const plain = await open({ javaScriptEnabled: false })
  assert.ok(await plain.isVisible('#poster'))
  assert.ok(await plain.isVisible('#download'))
  assert.equal(await plain.isVisible('#play'), false)
  await plain.locator('#poster').scrollIntoViewIfNeeded()
  await shot(plain, 'no-js')
  await plain.close()
}
try {
  if (process.env.PART !== 'audio') await screenshots()
  if (process.env.PART !== 'shots') {
    await testRoom()
    await fallbacks()
  }
  assert.deepEqual(errors, [])
  console.log('ok')
} finally {
  await browser.close()
}
