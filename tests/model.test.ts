import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { distances, levelsAt, metres, Model } from '../src/model'

test('wav, 60 seconds of PCM silence, no extra chunks', () => {
  const b = readFileSync('public/silence.wav')
  assert.equal(b.length, 5292044)
  assert.equal(b.toString('ascii', 0, 4), 'RIFF')
  assert.equal(b.readUInt32LE(4), b.length - 8)
  assert.equal(b.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(b.readUInt32LE(16), 16)
  assert.equal(b.readUInt16LE(20), 1)
  assert.equal(b.readUInt16LE(22), 1)
  assert.equal(b.readUInt32LE(24), 44100)
  assert.equal(b.readUInt32LE(28), 88200)
  assert.equal(b.readUInt16LE(32), 2)
  assert.equal(b.readUInt16LE(34), 16)
  assert.equal(b.toString('ascii', 36, 40), 'data')
  assert.equal(b.readUInt32LE(40), 5292000)
  assert.equal(
    b.subarray(44).every((v) => v === 0),
    true,
  )
})
test('point cloud contains furniture and both devices and moving hand', () => {
  const data = gunzipSync(readFileSync('public/room.bin.gz'))
  assert.equal(data.length % 8, 0)
  const counts = [0, 0, 0, 0]
  for (let i = 7; i < data.length; i += 8) counts[data[i]]++
  assert.ok(counts[0] > 100000 && counts.slice(1).every((n) => n > 1))
})
test('smooth spatial boundary and both devices', () => {
  assert.deepEqual(levelsAt(0), [1, 1, 1, 1, 1])
  assert.deepEqual(levelsAt(1), [0, 1, 1, 1, 1])
  assert.deepEqual(levelsAt(8), [0, 0, 0, 0, 0])
  distances.forEach((d, i) => {
    assert.equal(levelsAt(d)[i], 0.5)
  })
  const m = new Model()
  m.volume = 100
  assert.equal(m.radius, 0)
  m.advance()
  m.advance()
  assert.equal(m.radius, 8)
  m.device = 'phone'
  assert.equal(m.radius, 1)
  assert.equal(metres(m.radius), '1,0 м')
})
test('partial exposure, second cycle, recovery and reset', () => {
  const m = new Model()
  m.tick(600)
  m.advance()
  m.tick(600)
  m.advance()
  m.volume = 0
  m.tick(600)
  assert.equal(m.sensitivity, 0)
  m.advance()
  assert.equal(m.cycles, 0)
  m.volume = 100
  m.advance()
  m.tick(6)
  m.advance()
  assert.ok(m.peak > 0.45 && m.peak < 0.7)
  const first = m.peak
  m.tick(2)
  assert.ok(m.sensitivity < first)
  m.advance()
  m.tick(6)
  m.advance()
  assert.equal(m.cycles, 2)
  assert.ok(m.peak > first)
  for (let i = 0; i < 600; i++) m.tick(0.1)
  assert.equal(m.sensitivity, 0)
  assert.equal(m.cycles, 0)
  m.reset()
  assert.deepEqual(m, new Model())
})
