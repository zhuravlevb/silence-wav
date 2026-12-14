// Fixed framing shared by the software projection and the WebGL perspective camera.
export const yaw = -0.307,
  pitch = 0.515,
  distance = 23
export function frame(angle = yaw) {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    b = Math.cos(pitch),
    a = Math.sin(pitch)
  const project = (x: number, y: number, z: number) => {
    y -= 1.4
    const t = s * x + c * z
    const depth = distance - (a * y + b * t)
    return [((x * c - z * s) * distance) / depth, ((y * b - a * t) * distance) / depth, depth]
  }
  const corners = [-3.4, 3.4].flatMap((x) =>
    [-2.1, 2.1].flatMap((z) => [0, ...(x > 0 || z < 0 ? [2.8] : [])].map((y) => project(x, y, z))),
  )
  const min = (i: number) => Math.min(...corners.map((p) => p[i]))
  const max = (i: number) => Math.max(...corners.map((p) => p[i]))
  const width = (max(0) - min(0)) * 1.035,
    height = (max(1) - min(1)) * 1.055
  const mx = (max(0) + min(0)) / 2,
    my = (max(1) + min(1)) / 2
  function screen(x: number, y: number, z: number) {
    const p = project(x, y, z)
    return [(p[0] - mx) / width + 0.5, 0.5 - (p[1] - my) / height, p[2]]
  }
  return {
    screen,
    mx,
    my,
    width,
    height,
    eye: [s * b * distance, 1.4 + a * distance, c * b * distance] as [number, number, number],
  }
}
