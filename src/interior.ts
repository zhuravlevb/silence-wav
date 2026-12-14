/**
 * Домашний кабинет, один метр на единицу. Все поверхности построены здесь.
 * Яркость материала хранит коэффициент отражения в линейном пространстве.
 * В браузер попадает только результат съёмки, без этой геометрии.
 */
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

type XYZ = [number, number, number]
type Surface = (u: number, v: number) => XYZ
type Kind = '' | 'fabric' | 'device' | 'glass' | 'second'
const V = (p: XYZ) => new T.Vector3(...p)
const { sin, cos, PI, pow } = Math
const tau = PI * 2

export function interior(device: 'phone' | 'box'): T.Group {
  const room = new T.Group()
  let seed = 43
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const materials = new Map<number, T.MeshBasicMaterial>()
  let parent = room
  function group(p: XYZ, angle: number, build: () => void) {
    const saved = parent
    parent = new T.Group()
    parent.position.set(...p)
    parent.rotation.y = angle
    saved.add(parent)
    build()
    parent = saved
  }
  function mesh(geometry: T.BufferGeometry, p: XYZ, a: number, kind: Kind = '') {
    let material = materials.get(a)
    if (!material) {
      material = new T.MeshBasicMaterial({ color: new T.Color().setScalar(a), side: T.DoubleSide })
      materials.set(a, material)
    }
    const m = new T.Mesh(geometry, material)
    if (kind) m.userData.kind = kind
    m.position.set(...p)
    parent.add(m)
    return m
  }
  function block(p: XYZ, size: XYZ, a: number, r = 0, kind: Kind = '') {
    return mesh(r ? new RoundedBoxGeometry(...size, 2, r) : new T.BoxGeometry(...size), p, a, kind)
  }
  function disc(
    p: XYZ,
    radius: number,
    height: number,
    a: number,
    bottom = radius,
    kind: Kind = '',
    sides = 24,
  ) {
    return mesh(new T.CylinderGeometry(radius, bottom, height, sides), p, a, kind)
  }
  function ball(p: XYZ, radii: XYZ, a: number, kind: Kind = '') {
    const b = mesh(new T.SphereGeometry(1, 14, 9), p, a, kind)
    b.scale.set(...radii)
    return b
  }
  function rod(a: XYZ, b: XYZ, radius: number, albedo: number, kind: Kind = '') {
    const axis = V(b).sub(V(a))
    const result = disc(V(a).lerp(V(b), 0.5).toArray(), radius, axis.length(), albedo, radius, kind, 8)
    result.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize())
    return result
  }
  function bend(points: XYZ[], radius: number, a: number, kind: Kind = '') {
    const path = new T.CatmullRomCurve3(points.map(V))
    return mesh(new T.TubeGeometry(path, points.length * 5, radius, 6), [0, 0, 0], a, kind)
  }
  function torus(p: XYZ, radius: number, thickness: number, a: number, kind: Kind = '') {
    return mesh(new T.TorusGeometry(radius, thickness, 7, 42), p, a, kind)
  }
  function sheet(cols: number, rows: number, fn: Surface, a: number, kind: Kind = 'fabric') {
    const g = new T.BufferGeometry()
    const vertices = [],
      indices = []
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        vertices.push(...fn(i / cols, j / rows))
        if (i < cols && j < rows) {
          const n = i + j * (cols + 1)
          indices.push(n, n + 1, n + cols + 1, n + 1, n + cols + 2, n + cols + 1)
        }
      }
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    return mesh(g, [0, 0, 0], a, kind)
  }

  // Дощатый пол. У соседних рядов разные длины и положение торцевых швов.
  for (let j = 0; j < 20; j++) {
    const z = -1.995 + j * 0.21
    let x = -3.4
    while (x < 3.399) {
      const w = Math.min(3.4 - x, (x === -3.4 ? 0.35 : 1.4) + rand() * 1.18)
      block([x + w / 2, -0.031, z], [w - 0.003, 0.062, 0.206], 0.244 + rand() * 0.082)
      x += w
    }
  }
  block([0, -0.057, 2.096], [6.8, 0.104, 0.028], 0.47)
  block([-3.39, -0.057, 0], [0.028, 0.104, 4.2], 0.47)
  function wall(left: number, right: number, low = 0, high = 2.8) {
    block([(left + right) / 2, (low + high) / 2, -2.153], [right - left, high - low, 0.106], 0.225)
  }
  wall(-3.4, -3.13)
  wall(-3.13, -0.87, 0, 0.85)
  wall(-3.13, -0.87, 2.49)
  wall(-0.87, 0.04)
  wall(0.04, 1.08, 2.2)
  wall(1.08, 3.4)
  block([3.452, 1.4, -0.05], [0.104, 2.8, 4.3], 0.193)
  for (const [y, h] of [
    [0.055, 0.105],
    [2.763, 0.065],
  ]) {
    for (const [x, w] of [
      [-1.68, 3.44],
      [2.24, 2.32],
    ]) {
      block([x, y, -2.076], [w, h, 0.045], 0.47)
    }
    block([3.376, y, 0], [0.046, h, 4.2], 0.43)
    if (y > 2) block([0.56, y, -2.076], [1.04, h, 0.045], 0.47)
  }
  // Наличники, выключатель, плитка и холодильник за проёмом.
  for (const x of [0.045, 1.075]) {
    block([x, 1.096, -2.119], [0.071, 2.192, 0.223], 0.74)
    block([x, 1.1, -2.002], [0.024, 2.2, 0.022], 0.93)
  }
  block([0.56, 2.187, -2.111], [1.114, 0.084, 0.23], 0.75)
  block([0.56, 0.016, -2.09], [0.987, 0.032, 0.151], 0.62)
  block([-0.111, 1.086, -2.078], [0.104, 0.104, 0.042], 0.86)
  block([-0.111, 1.086, -2.052], [0.075, 0.075, 0.012], 0.53)
  block([0.77, 1.078, -3.552], [1.47, 2.156, 0.061], 0.137)
  block([1.51, 1.078, -2.865], [0.067, 2.156, 1.38], 0.263)
  for (let col = 0; col < 4; col++)
    for (let j = 0; j < 4; j++) {
      block(
        [0.22 + col * 0.365, -0.012, -2.32 - j * 0.354],
        [0.361, 0.025, 0.35],
        (col + j) % 2 ? 0.24 : 0.54,
      )
    }
  group([0.77, 0, -2.94], 0, () => {
    block([0, 0.959, -0.255], [0.69, 1.872, 0.553], 0.43, 0.047)
    for (const [y, height] of [
      [0.385, 0.637],
      [1.309, 1.164],
    ]) {
      block([0, y, 0.064], [0.701, height, 0.115], 0.763, 0.036)
      block([-0.261, y + (y < 1 ? 0.131 : -0.301), 0.15], [0.034, 0.33, 0.061], 0.191)
    }
    for (let i = 0; i < 7; i++) {
      block(
        [rand() * 0.41 - 0.155, 1.21 + rand() * 0.55, 0.136],
        [0.064 + rand() * 0.034, 0.085, 0.021],
        0.14 + rand() * 0.22,
      ).rotation.z = rand() * 0.7 - 0.35
    }
    block([0.068, 1.222, 0.156], [0.153, 0.201, 0.009], 0.86).rotation.z = -0.19
    disc([0.09, 1.285, 0.168], 0.026, 0.016, 0.143).rotation.x = PI / 2
  })

  // Трёхстворчатое окно. Между рамой и стеклом тёмный штапик.
  block([-2, 0.848, -1.997], [2.416, 0.059, 0.417], 0.972)
  for (const y of [0.903, 2.09, 2.456]) {
    block([-2, y, -2.126], [2.262, 0.064, 0.129], 0.858)
    block([-2, y - 0.035, -2.082], [2.26, 0.014, 0.029], 0.32)
  }
  const lattice = [-3.1, -2.48, -1.51, -0.9]
  for (let j = 0; j < lattice.length; j++) {
    const x = lattice[j]
    block([x, 1.683, -2.12], [0.062, 1.575, 0.117], 0.934)
    if (j === 0) continue
    const l = lattice[j - 1]
    for (const [y, h] of [
      [1.496, 1.117],
      [2.271, 0.298],
    ]) {
      block([(l + x) / 2, y, -2.178], [x - l - 0.063, h, 0.012], 0.09, 0, 'glass')
      for (const edge of [x - 0.046, l + 0.046]) block([edge, y, -2.132], [0.019, h, 0.054], 0.55)
    }
    if (j !== 2) block([j === 1 ? x - 0.012 : l + 0.012, 1.409, -2.014], [0.023, 0.149, 0.074], 0.98)
  }
  // Старый секционный радиатор и стальные стояки.
  for (const x of [-3.317, -3.237]) rod([x, 0, -1.94], [x, 2.8, -1.94], 0.024, 0.67)
  for (const y of [0.178, 0.632]) {
    rod([-3.3, y, -1.94], [-1.104, y, -1.94], 0.031, 0.57)
    rod([-3.139, y, -1.94], [-3.043, y, -1.94], 0.052, 0.784)
    rod([-3.09, y, -1.94], [-3.09, y + 0.089, -1.94], 0.018, 0.89)
  }
  for (let j = 0; j < 20; j++) {
    const x = -2.978 + j * 0.097
    block([x, 0.405, -1.936], [0.069, 0.522, 0.168], 0.787, 0.029)
    block([x, 0.405, -1.849], [0.028, 0.415, 0.023], 0.974)
  }
  // Два полотна с разной сборкой у пола, мягкие швы проходят по складкам.
  rod([-3.391, 2.638, -1.777], [-0.753, 2.638, -1.777], 0.021, 0.786)
  for (const side of [-1, 1]) {
    const width = side === 1 ? 0.33 : 0.414
    const cloth: Surface = (u, v) => {
      const shift = u * tau * 4.42 + sin(v * 7 + 4 * u) * 0.54
      const x = -2 + side * ((side < 0 ? 1.37 : 1.207) - (width + v * v * 0.156) * u) + sin(v * 6 + u) * 0.038
      const y = 2.606 - v * (2.51 + 0.052 * sin(shift * 0.47) + 0.043 * sin(u * 3 * PI))
      const z = -1.744 + 0.073 * cos(shift) + 0.023 * cos(shift * 1.71) + v * v * 0.097
      return [x, y, z]
    }
    sheet(72, 32, cloth, side === 1 ? 0.543 : 0.639)
    for (const u of [0, 1])
      bend(
        Array.from({ length: 14 }, (_, i) => cloth(u, i / 13)),
        0.012,
        0.875,
        'fabric',
      )
    for (let j = 0; j < 7; j++) {
      torus([cloth(j / 6, 0)[0], 2.632, -1.776], 0.034, 0.009, 0.81).rotation.y = PI / 2
    }
  }

  // Часы с ободом, рисками, короткой и длинной стрелками.
  group([-0.31, 1.94, -1.983], 0, () => {
    parent.scale.setScalar(0.925)
    disc([0, 0, -0.059], 0.257, 0.084, 0.32, 0.254, '', 50).rotation.x = PI / 2
    disc([0, 0, -0.023], 0.234, 0.02, 0.108, 0.234, '', 50).rotation.x = PI / 2
    torus([0, 0, -0.017], 0.249, 0.021, 1.09)
    for (let j = 0; j < 12; j++) {
      const phase = (tau * j) / 12
      block(
        [sin(phase) * 0.199, cos(phase) * 0.199, -0.004],
        [j % 3 ? 0.013 : 0.024, 0.046, 0.01],
        0.99,
      ).rotation.z = -phase
    }
    rod([0, 0, 0.006], [-0.121, -0.065, 0.006], 0.016, 1.16)
    rod([0, 0, 0.009], [0.111, 0.133, 0.009], 0.011, 1.175)
    rod([0, -0.035, 0.023], [0, 0.193, 0.023], 0.009, 1.2, 'second')
    disc([0, 0, 0.029], 0.023, 0.02, 1.13).rotation.x = PI / 2
  })

  function book(p: XYZ, size: XYZ, angle: number, colour: number) {
    group(p, angle, () => {
      const [x, y, z] = size
      block([0, y / 2, 0], [x * 0.98, y * 0.92, z * 0.976], 0.83)
      for (const h of [0, y]) block([0, h, 0], [x, 0.006, z], colour)
      block([-x / 2, y / 2, 0], [0.012, y, z], colour)
    })
  }
  function cup(x: number, y: number, z: number) {
    disc([x, y + 0.064, z], 0.064, 0.127, 0.973, 0.052)
    disc([x, y + 0.1285, z], 0.055, 0.004, 0.114)
    torus([x + 0.072, y + 0.068, z], 0.0375, 0.01, 0.929)
  }

  // Два козла под массивной столешницей и тумба с выдвижными ящиками.
  block([-1.622, 0.739, -1.159], [2.023, 0.074, 0.873], 0.438, 0.018)
  block([-1.622, 0.716, -0.728], [2.021, 0.037, 0.025], 0.926)
  for (const x of [-2.51, -0.735]) {
    for (const j of [-1, 1]) rod([x, 0.699, -1.162 + j * 0.146], [x, 0.016, -1.162 + j * 0.353], 0.041, 0.72)
    rod([x, 0.28, -1.427], [x, 0.28, -0.895], 0.021, 0.648)
  }
  rod([-2.512, 0.664, -1.324], [-0.732, 0.664, -1.324], 0.032, 0.542)
  block([-0.912, 0.342, -1.185], [0.395, 0.59, 0.606], 0.28)
  for (const y of [0.167, 0.362, 0.55]) {
    block([-0.912, y, -0.862], [0.384, 0.178, 0.042], 0.515)
    block([-0.912, y + 0.039, -0.83], [0.139, 0.021, 0.034], 0.17)
  }
  // Раскрытый ноутбук. Клавиши, тачпад, широкая тёмная рамка экрана.
  group([-1.625, 0.776, -1.086], -0.236, () => {
    parent.scale.setScalar(1.121)
    block([0, 0.016, 0], [0.513, 0.032, 0.341], 0.907, 0.013)
    block([0, 0.033, 0.101], [0.17, 0.003, 0.095], 0.435)
    block([0, 0.033, -0.048], [0.451, 0.004, 0.151], 0.124)
    for (let col = 0; col < 14; col++)
      for (let row = 0; row < 5; row++) {
        block([-0.205 + col * 0.0315, 0.038, -0.111 + row * 0.031], [0.027, 0.006, 0.025], 0.39)
      }
    block([0, 0.187, -0.205], [0.51, 0.318, 0.02], 0.915, 0.009).rotation.x = -0.266
    block([0, 0.187, -0.187], [0.471, 0.275, 0.011], 0.02).rotation.x = -0.266
  })
  // Магнитола или смартфон в подставке. Метки нужны для смены облака.
  group([-1.06, 0.776, -1.06], -0.36, () => {
    if (device === 'box') {
      block([0, 0.137, 0], [0.451, 0.272, 0.179], 0.446, 0.021, 'device')
      block([0, 0.123, 0.091], [0.423, 0.199, 0.022], 0.093, 0, 'device')
      for (const x of [-0.132, 0.132]) {
        disc([x, 0.124, 0.106], 0.081, 0.025, 0.04, 0.081, 'device').rotation.x = PI / 2
        torus([x, 0.124, 0.121], 0.075, 0.008, 1.04, 'device')
        disc([x, 0.124, 0.122], 0.028, 0.009, 0.751, 0.028, 'device').rotation.x = PI / 2
        block([x, 0.318, 0], [0.023, 0.116, 0.028], 1, 0, 'device')
      }
      block([0, 0.365, 0], [0.283, 0.027, 0.028], 1, 0, 'device')
      block([0, 0.123, 0.107], [0.095, 0.097, 0.019], 0.789, 0, 'device')
      rod([-0.192, 0.265, -0.056], [-0.341, 0.541, -0.075], 0.008, 0.978, 'device')
    } else {
      block([0, 0.021, 0], [0.164, 0.042, 0.114], 0.41, 0, 'device')
      block([0, 0.123, 0], [0.114, 0.218, 0.022], 1.18, 0.01, 'device').rotation.x = -0.317
      block([0, 0.121, 0.013], [0.093, 0.184, 0.007], 0.278, 0, 'device').rotation.x = -0.317
      block([0, 0.146, 0.011], [0.073, 0.076, 0.008], 1.19, 0, 'device').rotation.x = -0.317
    }
  })
  // Настольная лампа с шарниром и коническим отражателем.
  disc([-2.384, 0.802, -1.34], 0.129, 0.052, 0.7, 0.151)
  for (const dz of [-0.037, 0.037]) {
    rod([-2.384, 0.816, -1.34 + dz], [-2.581, 1.19, -1.366 + dz], 0.013, 0.91)
    rod([-2.581, 1.19, -1.366 + dz], [-2.22, 1.47, -1.316 + dz], 0.012, 0.964)
  }
  for (const pivot of [
    [-2.384, 0.835, -1.34],
    [-2.581, 1.19, -1.366],
    [-2.22, 1.47, -1.316],
  ] as XYZ[]) {
    ball(pivot, [0.041, 0.041, 0.065], 0.676)
  }
  disc([-2.168, 1.386, -1.284], 0.057, 0.192, 0.893, 0.146).rotation.set(-0.31, 0, 0.547)
  ball([-2.102, 1.299, -1.244], [0.065, 0.061, 0.061], 1.12)
  book([-2.362, 0.78, -0.979], [0.312, 0.052, 0.222], 0.031, 0.255)
  book([-2.376, 0.839, -0.974], [0.214, 0.038, 0.257], -0.254, 0.613)
  cup(-2.056, 0.78, -1.045)

  // Рабочее кресло. Пятиконечная крестовина и открытая поясничная опора.
  group([-1.669, 0, -0.127], -0.352, () => {
    for (let j = 0; j < 5; j++) {
      const x = 0.325 * sin((tau * j) / 5),
        z = 0.325 * cos((tau * j) / 5)
      rod([0, 0.153, 0], [x, 0.086, z], 0.026, 0.797)
      ball([x, 0.046, z], [0.042, 0.046, 0.046], 0.46)
    }
    disc([0, 0.261, 0], 0.042, 0.362, 0.513)
    block([0, 0.46, 0], [0.571, 0.113, 0.527], 0.521, 0.054, 'fabric')
    for (const x of [-0.296, 0.296]) {
      rod([x * 0.83, 0.428, 0.038], [x, 0.678, 0.018], 0.022, 0.85)
      block([x, 0.691, 0.021], [0.066, 0.053, 0.311], 0.596, 0.022)
    }
    // Выпуклая спинка с узкой яркой окантовкой.
    const back: Surface = (u, v) => [
      (u - 0.5) * (0.511 + 0.072 * sin(v * PI)),
      0.598 + 0.513 * v - 0.019 * cos(u * tau),
      0.321 - pow(2 * u - 1, 2) * 0.082 + 0.075 * v - 0.033 * sin(v * PI),
    ]
    sheet(19, 15, back, 0.393)
    for (const u of [0, 1]) {
      bend(
        Array.from({ length: 8 }, (_, i) => back(u, i / 7)),
        0.023,
        0.817,
      )
      bend(
        Array.from({ length: 8 }, (_, i) => back(i / 7, u)),
        0.021,
        0.954,
      )
    }
    bend(
      [
        [0, 0.425, 0],
        [0, 0.407, 0.298],
        [0, 0.489, 0.36],
        [0, 0.74, 0.364],
      ],
      0.032,
      0.895,
    )
    bend(
      [
        [-0.24, 0.784, 0.283],
        [0, 0.721, 0.359],
        [0.24, 0.784, 0.283],
      ],
      0.029,
      0.93,
    )
  })

  // Удлинитель, провод ноутбука и свободная петля на полу.
  block([-2.313, 0.031, -0.272], [0.358, 0.062, 0.101], 0.891, 0.023).rotation.y = 0.417
  for (let j = -1; j <= 1; j++) {
    disc([-2.313 + j * 0.097, 0.065, -0.272 - j * 0.041], 0.031, 0.008, 0.191)
  }
  block([-2.394, 0.103, -0.24], [0.075, 0.089, 0.071], 0.556).rotation.y = 0.417
  bend(
    [
      [-1.87, 0.801, -1.202],
      [-2.06, 0.793, -1.493],
      [-2.473, 0.787, -1.614],
      [-2.705, 0.616, -1.58],
      [-2.794, 0.166, -0.794],
      [-2.699, 0.02, -0.267],
      [-2.521, 0.023, -0.136],
      [-2.394, 0.137, -0.24],
    ],
    0.011,
    0.67,
  )
  bend(
    [
      [-2.15, 0.034, -0.349],
      [-2.064, 0.02, -0.499],
      [-2.195, 0.017, -0.574],
      [-2.542, 0.017, -0.407],
      [-2.827, 0.018, -0.452],
      [-2.977, 0.023, -1.238],
      [-2.959, 0.212, -1.705],
      [-3.022, 0.292, -2.046],
    ],
    0.011,
    0.934,
  )

  // Диван. Две отдельные сидушки и слегка перекошенные подушки.
  for (const x of [1.357, 3.113])
    for (const z of [-1.868, -1.145]) {
      disc([x, 0.098, z], 0.06, 0.192, 0.839, 0.04)
    }
  block([2.24, 0.281, -1.521], [2.135, 0.268, 1.029], 0.365, 0.078, 'fabric')
  block([2.24, 0.635, -1.934], [2.098, 0.697, 0.217], 0.424, 0.088, 'fabric').rotation.x = -0.108
  for (const x of [1.269, 3.211]) {
    block([x, 0.488, -1.512], [0.226, 0.587, 1.013], 0.652, 0.093, 'fabric')
  }
  for (const x of [1.813, 2.668]) {
    block([x, 0.473, -1.404], [0.853, 0.191, 0.786], 0.691, 0.084, 'fabric')
    block([x, 0.812, -1.737], [0.848, 0.592, 0.219], 0.513, 0.099, 'fabric').rotation.x = -0.21
    bend(
      [
        [x - 0.387, 0.482, -1.031],
        [x, 0.48, -1.002],
        [x + 0.387, 0.482, -1.031],
      ],
      0.012,
      0.915,
      'fabric',
    )
  }
  // Набивные подушки собраны из сшитых половинок.
  function pillow(centre: XYZ, size: number, tilt: number, a: number) {
    for (const sign of [-1, 1]) {
      const face: Surface = (u, v) => {
        const f = sin(PI * v),
          g = sin(PI * u)
        const x = (u - 0.5) * size * (1 - 0.075 * f)
        const y = (v - 0.5) * size * (1 - 0.084 * g)
        const z = sign * size * 0.29 * pow(Math.max(0, f * g), 0.444)
        return [
          centre[0] + x * cos(tilt) + y * sin(tilt),
          centre[1] + y * cos(tilt) - x * sin(tilt) + 0.32 * z,
          centre[2] + z - y * 0.355 + 0.025 * sin(9 * u + 2 * v),
        ]
      }
      sheet(18, 18, face, a)
      if (sign === 1) {
        for (const j of [0, 1]) {
          bend(
            Array.from({ length: 9 }, (_, i) => face(i / 8, j)),
            0.009,
            0.92,
          )
          bend(
            Array.from({ length: 9 }, (_, i) => face(j, i / 8)),
            0.009,
            0.92,
          )
        }
      }
    }
  }
  pillow([1.649, 0.809, -1.399], 0.482, -0.29, 0.922)
  pillow([1.949, 0.777, -1.305], 0.361, 0.334, 0.29)
  pillow([2.937, 0.788, -1.478], 0.47, 0.32, 0.722)
  // Плед следует профилю сиденья, свисает почти до пола и расходится веером.
  const path = new T.CatmullRomCurve3([
    new T.Vector3(2.352, 1.029, -1.977),
    new T.Vector3(2.368, 1.147, -1.803),
    new T.Vector3(2.407, 1.071, -1.657),
    new T.Vector3(2.499, 0.675, -1.524),
    new T.Vector3(2.482, 0.608, -1.31),
    new T.Vector3(2.548, 0.608, -1.051),
    new T.Vector3(2.557, 0.532, -0.969),
    new T.Vector3(2.494, 0.17, -0.886),
    new T.Vector3(2.523, 0.074, -0.774),
  ])
  const blanket: Surface = (u, v) => {
    const t = v * (0.954 + 0.042 * sin(7 * u) + 0.009 * sin(29 * u))
    const pt = path.getPoint(t)
    const normal = path.getTangent(t)
    const fold =
      0.021 + 0.026 * sin(26 * u + sin(9 * v)) + 0.019 * sin(14 * u + 7 * v) + 0.009 * cos(52 * u + 8 * v)
    return [
      pt.x + (u - 0.5) * (0.558 + 0.13 * sin(v * 7) + 0.131 * v),
      pt.y + fold * normal.z,
      pt.z - fold * normal.y,
    ]
  }
  sheet(46, 61, blanket, 0.833)
  for (const v of [0.81, 0.841, 0.927, 0.941]) {
    bend(
      Array.from({ length: 31 }, (_, i) => blanket(i / 30, v)),
      0.009,
      0.244,
      'fabric',
    )
  }
  for (let j = 0; j < 20; j++) {
    const [x, y, z] = blanket(j / 19, 0.998)
    rod([x, y, z], [x + 0.016 * sin(j), Math.max(0.02, y - 0.052), z + 0.064], 0.006, 0.964)
  }

  // Графика над диваном. Две дуги, тонкий горизонт, силуэты холмов.
  group([2.151, 1.919, -2.046], 0, () => {
    block([0, 0, 0], [1.412, 0.948, 0.06], 0.724)
    block([0, 0, 0.034], [1.361, 0.903, 0.012], 0.121)
    for (const [x, y, radius] of [
      [-0.19, 0.088, 0.237],
      [0.243, 0.132, 0.104],
    ]) {
      disc([x, y, 0.047], radius, 0.008, 0.875, radius, '', 45).rotation.x = PI / 2
    }
    for (const [layer, a] of [
      [0, 0.377],
      [1, 0.637],
    ]) {
      sheet(
        52,
        1,
        (u, v) => [
          1.324 * (u - 0.5),
          -0.424 +
            v * (0.392 - 0.13 * layer + 0.116 * sin(u * 7.3 + layer * 3) + 0.032 * sin(u * 17 - layer)),
          0.059 + layer * 0.008,
        ],
        a,
        '',
      )
    }
    for (let j = 0; j < 4; j++) block([0, -0.361 + 0.052 * j, 0.077], [1.317, 0.018, 0.008], 0.165)
  })

  // Низкий открытый стеллаж и полки. Верхушки книг не образуют прямую.
  group([3.38, 0, 0.244], -PI / 2, () => {
    const levels = [0.117, 0.542, 0.964, 1.571, 2.141]
    for (const y of levels) {
      block([0, y, 0.173], [1.835, 0.058, 0.346], 0.753)
      if (y > 1)
        for (const x of [-0.676, 0.676]) {
          rod([x, y - 0.194, 0.016], [x, y - 0.025, 0.24], 0.016, 0.526)
        }
    }
    for (const x of [-0.886, -0.13, 0.887]) block([x, 0.482, 0.172], [0.046, 0.951, 0.329], 0.523)
    for (let j = 0; j < levels.length; j++) {
      const y = levels[j] + 0.029
      let l = j === 2 ? 0.412 : -0.836
      const end = [0.805, 0.377, 0.835, 0.128, 0.512][j]
      while (l < end) {
        if (l > -0.205 && l < -0.078) l = -0.07
        const w = 0.045 + rand() * 0.072
        const h = 0.217 + rand() * 0.151
        const z = 0.268 + rand() * 0.054
        const a = 0.145 + rand() * 0.769
        block([l + w / 2, y + h / 2, z / 2 + 0.014], [w, h, z], a)
        if (rand() > 0.29)
          block([l + w / 2, y + h * 0.74, z + 0.019], [w * 0.89, 0.035, 0.012], a > 0.5 ? 0.139 : 0.937)
        l += w + 0.008
      }
    }
    for (const y of [0.603, 0.694, 0.785]) book([0.609, y, 0.185], [0.31, 0.077, 0.212], rand() * 0.28, 0.427)
    block([-0.295, 1.158, 0.175], [0.588, 0.294, 0.305], 0.283, 0.023)
    for (const x of [-0.514, -0.079]) disc([x, 1.165, 0.331], 0.038, 0.026, 0.881).rotation.x = PI / 2
    block([-0.284, 1.16, 0.329], [0.305, 0.091, 0.019], 0.566)
    // Керамика на полке.
    for (const [x, size] of [
      [0.385, 1],
      [0.689, 0.716],
    ]) {
      ball([x, 1.602 + 0.128 * size, 0.161], [0.124 * size, 0.154 * size, 0.124 * size], 0.93)
      disc([x, 1.602 + 0.279 * size, 0.161], 0.055 * size, 0.141 * size, 0.823, 0.076 * size)
    }
  })

  // Ковёр с ромбами. Два ряда узелков по краям, кант и короткая бахрома.
  group([1.006, 0.014, 0.31], 0.032, () => {
    block([0, 0, 0], [2.912, 0.026, 2.081], 0.393, 0.013, 'fabric')
    for (const j of [-1, 1]) {
      for (const k of [0, 0.069]) {
        block([0, 0.016, j * (0.964 - k)], [2.74, 0.006, 0.024], 0.552, 0, 'fabric')
        block([j * (1.375 - k), 0.016, 0], [0.024, 0.006, 1.93], 0.552, 0, 'fabric')
      }
      for (let i = 0; i < 47; i++) {
        const z = -0.974 + i * 0.042
        rod(
          [1.43 * j, 0.012, z],
          [j * (1.503 + 0.042 * rand()), 0.009, z + 0.017 * rand()],
          0.006,
          0.648,
          'fabric',
        )
      }
    }
    for (let k = -1; k <= 1; k++) {
      for (const s of [1])
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            rod(
              [0.834 * k + i * s * 0.419, 0.018, 0],
              [0.834 * k, 0.018, 0.817 * j * s],
              0.01,
              0.641,
              'fabric',
            )
          }
    }
  })
  // Овальный стол с тремя ножками. Сверху чашка и раскрытая книга.
  group([1.35, 0, 0.19], -0.241, () => {
    for (let j = 0; j < 3; j++) {
      const t = (tau * j) / 3 + 0.41
      rod([sin(t) * 0.483, 0.03, cos(t) * 0.318], [sin(t) * 0.342, 0.433, cos(t) * 0.22], 0.034, 0.773)
    }
    disc([0, 0.436, 0], 0.63, 0.062, 0.594, 0.609, '', 52).scale.z = 0.681
    const rim = torus([0, 0.455, 0], 0.623, 0.013, 0.923)
    rim.rotation.x = PI / 2
    rim.scale.y = 0.681
    cup(0.308, 0.467, -0.047)
    group([-0.099, 0.48, 0.016], -0.219, () => {
      for (const j of [-1, 1]) {
        block([j * 0.111, 0.018, 0], [0.221, 0.028, 0.307], 0.826).rotation.z = j * -0.115
        for (let k = 0; k < 7; k++)
          block([j * 0.109, 0.032, -0.108 + 0.026 * k], [0.155, 0.006, 0.008], 0.277).rotation.z = j * -0.115
      }
    })
  })

  // Напольный светильник. Плиссировка абажура и шнур, свёрнутый у плинтуса.
  disc([2.818, 0.036, 1.659], 0.218, 0.064, 0.733, 0.247)
  rod([2.818, 0.059, 1.659], [2.818, 1.501, 1.659], 0.026, 0.802)
  const shade: Surface = (u, v) => {
    const r = 0.203 + 0.144 * v + 0.011 * cos(u * tau * 29)
    return [2.818 + r * cos(u * tau), 1.709 - 0.42 * v, 1.659 + r * sin(u * tau)]
  }
  sheet(116, 4, shade, 0.772)
  for (const [r, y] of [
    [0.205, 1.709],
    [0.348, 1.289],
  ])
    torus([2.818, y, 1.659], r, 0.014, 0.96).rotation.x = PI / 2
  ball([2.818, 1.471, 1.659], [0.09, 0.118, 0.09], 0.891)
  bend(
    [
      [2.818, 0.026, 1.659],
      [3.101, 0.02, 1.754],
      [3.293, 0.021, 1.579],
      [3.331, 0.152, 1.375],
      [3.362, 0.269, 1.343],
    ],
    0.009,
    0.656,
  )

  // Отдельные изогнутые листовые пластинки с жилками.
  function plant(p: XYZ, size: number, leaves: number) {
    group(p, 0, () => {
      parent.scale.setScalar(size)
      disc([0, 0.185, 0], 0.219, 0.349, 0.562, 0.155)
      torus([0, 0.358, 0], 0.219, 0.017, 0.844).rotation.x = PI / 2
      disc([0, 0.367, 0], 0.204, 0.012, 0.112)
      for (let j = 0; j < leaves; j++) {
        const angle = j * 2.4 + rand() * 0.325
        const reach = 0.164 + rand() * 0.163 - (j / leaves) * 0.083
        const lift = 0.537 + (0.629 * j) / leaves + rand() * 0.085
        const l = 0.276 + rand() * 0.119
        const w = 0.083 + rand() * 0.052
        const droop = (0.313 * j) / leaves - 0.173
        const leaf: Surface = (u, v) => {
          const width = w * pow(Math.max(0, sin(PI * v)), 0.66) * (2 * u - 1) * (1 - 0.155 * v)
          const r = reach + l * v
          return [
            r * cos(angle) - width * sin(angle),
            lift + sin(v * PI) * 0.129 + v * droop - 0.449 * Math.abs(width),
            r * sin(angle) + width * cos(angle),
          ]
        }
        rod([cos(angle) * 0.07, 0.35, sin(angle) * 0.07], leaf(0.5, 0), 0.009, 0.617)
        sheet(6, 9, leaf, 0.281 + 0.551 * rand(), '')
        bend(
          Array.from({ length: 5 }, (_, i) => leaf(0.5, i / 4)),
          0.005,
          0.946,
        )
      }
    })
  }
  plant([-2.791, 0, 1.267], 0.974, 24)
  plant([-2.918, 0.879, -1.975], 0.291, 11)
  plant([3.184, 2.172, 0.928], 0.428, 15)

  // Глубина за окном сжата до узкой кулисы, чтобы не выйти за пределы среза.
  for (const [left, columns, rows, z] of [
    [-2.962, 4, 6, -2.37],
    [-2.309, 3, 4, -2.41],
    [-1.731, 4, 7, -2.346],
  ]) {
    const w = columns * 0.159,
      h = rows * 0.147
    mesh(new T.PlaneGeometry(w, h), [left + w / 2, 0.869 + h / 2, z], 0.091, 'glass')
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        if (rand() > 0.28) continue
        mesh(
          new T.PlaneGeometry(i % 3 ? 0.065 : 0.089, 0.051),
          [left + 0.078 + i * 0.159, 0.934 + j * 0.147, z + 0.009],
          0.25 + rand() * 0.38,
        )
      }
  }
  room.updateMatrixWorld(true)
  return room
}
