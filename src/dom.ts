export function find<T extends Element = HTMLElement>(selector: string) {
  const match = document.querySelector<T>(selector)
  if (!match) throw Error(selector)
  return match
}
export function context(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('canvas')
  return ctx
}
