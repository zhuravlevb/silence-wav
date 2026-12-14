import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { EdgesGeometry, Mesh, Vector3, Matrix4, PerspectiveCamera, type BufferAttribute } from 'three'
import { PNG } from 'pngjs'
import { interior } from '../src/interior'
import { frame } from '../src/projection'

let seed = 936125
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

type Point = [number, number, number, number, number]
type Facet = { a: Vector3; b: Vector3; c: Vector3; br: number; kind: string }
const facets: Facet[] = [],
  lines: Facet[] = []
const geometry = interior('box')
const v = (attribute: BufferAttribute, i: number, m: Matrix4) =>
  new Vector3().fromBufferAttribute(attribute, i).applyMatrix4(m)
function collect(scene: typeof geometry, phone: boolean) {
  scene.updateMatrixWorld(true)
  scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return
    let kind = obj.userData.kind || ''
    if (phone && kind !== 'device') return
    if (kind === 'device') kind = phone ? 'phone' : 'box'
    const g = obj.geometry,
      m = obj.matrixWorld
    const br = (Array.isArray(obj.material) ? obj.material[0] : obj.material).color.r
    const xyz = g.attributes.position
    const point = (i: number) => v(xyz, g.index ? g.index.getX(i) : i, m)
    for (let i = 0; i < (g.index?.count ?? xyz.count); i += 3) {
      facets.push({ a: point(i), b: point(i + 1), c: point(i + 2), br, kind })
    }
    const edge = new EdgesGeometry(g, 32)
    const p = edge.attributes.position as BufferAttribute
    for (let i = 0; i < p.count; i += 2) {
      const a = v(p, i, m),
        b = v(p, i + 1, m)
      if (a.distanceTo(b) > 0.012) lines.push({ a, b, c: a, br, kind })
    }
  })
}
collect(geometry, false)
collect(interior('phone'), true)

// Each scanner stores inverse depth. Barycentric interpolation keeps depth
// perspective-correct, including the spaces between thin slats of the radiator.
const main = frame()
function scan(eye: number[], target: number[], fov: number, n: number) {
  const camera = new PerspectiveCamera(fov, 1, 0.04, 60)
  camera.position.fromArray(eye)
  camera.lookAt(new Vector3().fromArray(target))
  camera.updateMatrixWorld()
  const e = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements
  const depth = new Float32Array(n * n)
  const project = (p: Vector3) => {
    const { x, y, z } = p
    const t = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15])
    return [
      n * 0.5 * (1 + (e[0] * x + e[4] * y + e[8] * z + e[12]) * t),
      n * 0.5 * (1 + (e[1] * x + e[5] * y + e[9] * z + e[13]) * t),
      t,
    ]
  }
  for (const f of facets) {
    if (['glass', 'phone', 'box'].includes(f.kind)) continue
    const [x0, y0, z0] = project(f.a),
      [x1, y1, z1] = project(f.b),
      [x2, y2, z2] = project(f.c)
    if (Math.min(z0, z1, z2) < 0 || Math.max(z0, z1, z2) > 12) continue
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if (Math.abs(det) < 0.001) continue
    const l = Math.max(0, Math.floor(Math.min(x0, x1, x2))),
      r = Math.min(n - 1, Math.ceil(Math.max(x0, x1, x2)))
    const top = Math.max(0, Math.floor(Math.min(y0, y1, y2))),
      bot = Math.min(n - 1, Math.ceil(Math.max(y0, y1, y2)))
    for (let y = top; y <= bot; y++)
      for (let x = l; x <= r; x++) {
        const u = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / det
        const w = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / det
        if (u < 0 || w < 0 || u + w > 1) continue
        const i = y * n + x
        depth[i] = Math.max(depth[i], u * z0 + w * z1 + (1 - u - w) * z2)
      }
  }
  return (p: Vector3) => {
    const [u, v, t] = project(p),
      x = Math.round(u),
      y = Math.round(v)
    return t > 0 && x >= 0 && x < n && y >= 0 && y < n && 1 / t < 1 / depth[y * n + x] + 0.018
  }
}
const views = [
  scan(main.eye, [0, 1.4, 0], 34, 1600),
  scan([-3, 1.7, 1.76], [0.3, 1.3, -1.45], 112, 880),
  scan([0.34, 2, 1.44], [0.12, 0.93, -1.91], 116, 960),
  scan([2.31, 1.66, -0.81], [-0.7, 0.58, -0.65], 106, 800),
  scan([-2, 1.32, -0.28], [2.5, 1.3, -0.48], 115, 800),
]
const points: Point[] = []
function sample({ a, b, c, br, kind }: Facet, edge = false) {
  const ab = b.clone().sub(a),
    ac = c.clone().sub(a)
  const normal = ab.clone().cross(ac)
  const area = normal.length() * 0.5
  normal.normalize()
  const device = kind === 'phone' ? 1 : kind === 'box' ? 2 : kind === 'second' ? 3 : 0
  const light = edge ? 1 : 0.73 + 0.24 * normal.y + 0.13 * normal.z - 0.06 * normal.x
  const density = kind === 'glass' ? 0.21 : device === 3 ? 3 : device ? 1.12 : Math.min(1.6, 0.47 + br * 1.6)
  const n = Math.floor(rand() + (edge ? ab.length() * 68 : area * 3800) * density)
  const p = new Vector3()
  for (let i = 0; i < n; i++) {
    let u = rand(),
      w = rand()
    if (u + w > 1) {
      u = 1 - u
      w = 1 - w
    }
    p.copy(a)
      .addScaledVector(ab, u)
      .addScaledVector(ac, edge ? 0 : w)
    const visible = views[0](p)
    if (!visible && !device && (rand() < 0.52 || !views.slice(1).some((check) => check(p)))) continue
    const patch = Math.sin(p.x * 7 + p.y * 2 + p.z) * Math.cos(8 * p.z + p.y * 9)
    if (!edge && patch > 0.53 && rand() < 0.27) continue
    const noise = (rand() + rand() - 1) * (kind === 'fabric' ? 0.019 : edge ? 0.005 : 0.011)
    p.addScalar(noise)
    const value =
      (edge ? 0.25 + br * 0.86 : br * light) *
      (visible ? 1 : 0.36) *
      (0.52 + rand() * 0.84) *
      (1 + 0.13 * patch)
    points.push([p.x, p.y, p.z, Math.min(1, value), device])
  }
}
for (const f of facets) sample(f)
for (const l of lines) sample(l, true)
console.log(
  facets.length,
  'triangles',
  lines.length,
  'edges',
  points.length,
  'returns',
  main.width / main.height,
)
for (let i = points.length - 1; i > 0; i--) {
  const j = Math.floor(rand() * (i + 1))
  ;[points[i], points[j]] = [points[j], points[i]]
}
points.length = Math.min(265000, points.length)
const buf = Buffer.alloc(points.length * 8)
points.forEach((p, i) => {
  for (let j = 0; j < 3; j++) buf.writeInt16LE(Math.round(p[j] * 6000), 8 * i + j * 2)
  buf[8 * i + 6] = Math.round(255 * p[3])
  buf[8 * i + 7] = p[4]
})
writeFileSync('public/room.bin.gz', gzipSync(buf, { level: 9 }))
const width = 1500,
  height = Math.round((width * main.height) / main.width)
const png = new PNG({ width, height })
const light = new Float32Array(width * height)
for (const [x, y, z, l, k] of points) {
  if (k === 1) continue
  const [u, v] = main.screen(x, y, z)
  const px = u * width,
    py = v * height
  for (let j = Math.floor(py) - 1; j <= py + 1; j++)
    for (let i = Math.floor(px) - 1; i <= px + 1; i++) {
      light[j * width + i] += Math.max(0, 1 - Math.hypot(i - px, j - py) / 1.44) * l * 1.32
    }
}
for (let i = 0; i < light.length; i++) {
  const t = Math.round(light[i] * 24) / 24
  png.data[i * 4] = Math.min(130, 2 + Math.max(0, t - 1) * 60)
  png.data[i * 4 + 1] = Math.min(255, 3 + 252 * t)
  png.data[i * 4 + 2] = Math.min(220, 2 + 150 * t)
  png.data[i * 4 + 3] = 255
}
writeFileSync('public/room.png', PNG.sync.write(png, { colorType: 2 }))
