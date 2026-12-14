import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from 'three'
import { center, sources } from './model'
import { distance, frame, yaw } from './projection'

const vertexShader = `
uniform float uTime, uRadius, uPower, uSize, uDevice, uTick, uMoving, uTraffic, uSteps, uFridge;
uniform vec2 uBounds;
uniform vec3 uAt, uClock;
attribute float strength, kind, stairs;
attribute vec4 weights;
varying vec3 vInk;
void main(){
  vec3 p=position;
  if((kind==1.0 && uDevice==2.0) || (kind==2.0 && uDevice==1.0)){
    gl_Position=vec4(3.,3.,3.,1.);
    gl_PointSize=1.;
    return;
  }
  if(kind==3.0){
    float angle=floor(uTime)*0.104719755;
    p.xy=uClock.xy+mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*(p.xy-uClock.xy);
  }
  float d=distance(p,uAt);
  float boundary=(1.-smoothstep(.012,.065,abs(d-uRadius)))*step(.01,uRadius);
  float outside=smoothstep(-.075,.075,d-uRadius);
  float sound=dot(weights,vec4(.45,uTick*(1.4+uPower*4.),uTraffic,uFridge*(.44+uPower)))+stairs*uSteps;
  float wave=sin(p.x*115.+p.y*43.+p.z*73.+uTime*32.);
  float vibration=outside*sound*uMoving;
  p+=.011*vibration*vec3(wave,cos(wave*5.),sin(wave*4.));
  vec4 eye=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*eye;
  gl_PointSize=uSize*(1.+.32*strength+.48*boundary+.2*vibration)*(23./-eye.z);
  float value=(strength*(.77+.23*outside)+.85*boundary+.44*vibration)*(.95+.05*wave*uMoving*outside);
  if(kind==1. || kind==2.)value*=1.22;
  vInk=vec3(.01,1.,.597)*value + vec3(.33,0.,.12)*boundary;
  float y=.5-.5*gl_Position.y/gl_Position.w;
  float edge=min(y-uBounds.x,1.-uBounds.y-y);
  if(uBounds.x>0.) vInk*=.045+.955*smoothstep(-.012,.045,edge);
}`
const fragmentShader = `
varying vec3 vInk;
void main(){
  float d=length(gl_PointCoord-.5);
  float amount=1.-smoothstep(.19,.5,d);
  if(amount<.01)discard;
  gl_FragColor=vec4(vInk*amount,1.);
}`

export function makeCloud(canvas: HTMLCanvasElement, data: Uint8Array) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })
  if (!gl) throw Error('webgl')
  const renderer = new WebGLRenderer({ canvas, context: gl, alpha: false })
  renderer.setClearColor(0x020302)
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const points = data.byteLength / 8
  const positions = new Float32Array(3 * points)
  const brightness = new Float32Array(points)
  const kinds = new Uint8Array(points)
  const weights = new Float32Array(points * 4)
  const stairs = new Float32Array(points)
  const bytes = new DataView(data.buffer, data.byteOffset, data.byteLength)
  for (let i = 0; i < points; i++) {
    for (let j = 0; j < 3; j++) positions[i * 3 + j] = bytes.getInt16(i * 8 + 2 * j, true) / 6000
    brightness[i] = data[i * 8 + 6] / 255
    kinds[i] = data[i * 8 + 7]
    for (let s = 0; s < 4; s++) {
      const [x, y, z] = sources[s].at
      const d =
        (x - positions[i * 3]) ** 2 + (y - positions[i * 3 + 1]) ** 2 + (z - positions[i * 3 + 2]) ** 2
      weights[4 * i + s] = Math.exp(-d / [0.1, 0.089, 0.42, 0.8][s])
    }
    const p = 3 * i
    stairs[i] = Math.exp(
      -((positions[p] - 2.91) ** 2 + (positions[p + 1] - 2.77) ** 2 + (positions[p + 2] - 1.63) ** 2) / 0.26,
    )
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.setAttribute('strength', new BufferAttribute(brightness, 1))
  geo.setAttribute('kind', new BufferAttribute(kinds, 1))
  geo.setAttribute('stairs', new BufferAttribute(stairs, 1))
  geo.setAttribute('weights', new BufferAttribute(weights, 4))
  const uniforms = {
    uAt: { value: new Vector3(...center) },
    uClock: { value: new Vector3(...sources[1].at) },
    uTime: { value: 0 },
    uPower: { value: 0 },
    uSize: { value: 1 },
    uRadius: { value: 0 },
    uDevice: { value: 2 },
    uMoving: { value: 0 },
    uBounds: { value: [0, 1] },
    uTick: { value: 0 },
    uTraffic: { value: 0 },
    uSteps: { value: 0 },
    uFridge: { value: 0 },
  }
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  })
  scene.add(new Points(geo, material))
  let prev = '',
    quality = 1,
    slow = 0
  return {
    render(
      width: number,
      height: number,
      angle: number,
      zoom: number,
      r: number,
      dev: number,
      t: number,
      power: number,
      moving: boolean,
      delta: number,
    ) {
      if (moving && delta > 85 && delta < 500 && quality > 0.63) {
        if (++slow > 12) {
          quality *= 0.78
          slow = 0
        }
      } else slow = Math.max(0, slow - 0.2)
      const full = document.documentElement.classList.contains('immersive')
      const key = [width, height, angle, zoom, quality, full].join('/')
      if (key !== prev) {
        const { mx, my, eye, width: w, height: h } = frame(angle)
        const portrait = width <= 720
        const safe = full || portrait ? 0 : 0.003,
          bottom = safe
        const scale = full
          ? Math.max(h, (w * height) / width)
          : portrait
            ? Math.max(h * 0.97, ((w * height) / width) * 0.88)
            : Math.max(h * 0.815, ((w * height) / width) * 0.94)
        const span = scale / zoom
        const offset = full || portrait ? 0 : 0.015
        const lift = my + span * offset
        const pan = mx + (portrait && !full ? -0.1 : 0)
        const half = (span * 0.5) / distance,
          aspect = width / height
        camera.position.set(...eye)
        camera.lookAt(0, 1.4, 0)
        camera.projectionMatrix.makePerspective(
          pan / distance - half * aspect,
          pan / distance + half * aspect,
          lift / distance + half,
          lift / distance - half,
          1,
          80,
        )
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
        uniforms.uBounds.value = [safe, bottom]
        const dpr = Math.min(2, Math.max(1.4, devicePixelRatio), 1720 / width) * Math.sqrt(quality)
        renderer.setSize(Math.round(width * dpr), Math.round(height * dpr), false)
        const count = Math.floor(Math.min(points, width < 560 ? 104000 : points) * quality)
        geo.setDrawRange(0, count)
        uniforms.uSize.value = Math.max(1.35, (canvas.height * h) / span / (width < 560 ? 340 : 501))
        prev = key
      }
      uniforms.uTime.value = t
      uniforms.uRadius.value = r
      uniforms.uDevice.value = dev
      uniforms.uMoving.value = moving ? 1 : 0
      uniforms.uTick.value = Math.exp(-(t % 1) * 9)
      uniforms.uTraffic.value = [1.85, 9.72, 11.45, 17.91].reduce(
        (level, at) => level + 0.85 / (1 + ((t % 21.29) - at) ** 2),
        0.12,
      )
      uniforms.uFridge.value = t % 14.78 > 3.47 && t % 14.78 < 6.71 ? 0 : 1
      uniforms.uSteps.value = [2.91, 3.48, 3.83, 4.08, 10.49, 11.35, 12.05, 12.17, 12.98, 13.69].reduce(
        (sum, at) => sum + 1.4 * Math.exp(-Math.abs((t % 16.83) - at) * 8),
        0,
      )
      uniforms.uPower.value = power
      renderer.render(scene, camera)
    },
    home: yaw,
  }
}
