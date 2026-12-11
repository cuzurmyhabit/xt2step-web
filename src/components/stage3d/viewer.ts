// 3D 뷰어(three). Stage3D가 첫 페인트 후 idle 때 lazy import 한다. 실패하면 정지 SVG가 남는다.
//
// 장면: 유성기어가 x_t 쪽(왼쪽)에서 흘러든 점으로 만들어지고, 다 되면 STEP 쪽(오른쪽)으로 흘러 나간다.
// 스캔 높이(scan) 아래는 금속, 위는 선과 점. building 동안 스캔이 오르내리며 조립과 분해를 되풀이한다.
//
// 끊기지 않게 하는 규칙
//  - 단계는 "목표값"만 바꾼다. 실제 값(look)은 매 프레임 목표를 따라가므로 단계가 언제 바뀌어도 이어진다.
//  - 점은 모두 셰이더에서 움직인다. 매 프레임 CPU에서 버퍼를 고치지 않는다.
//  - 셰이더는 시작할 때 한 번만 만든다(실행 중 needsUpdate 금지).
//  - 프레임이 밀리면 해상도를 스스로 낮춘다. 화면 밖·탭 숨김이면 멈춘다.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  Scene,
  ShaderMaterial,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import { GEARS, gearOutline, mesh as meshing } from './gears'
import type { Viewer, ViewerPhase, ViewerState } from './viewer-types'

const PAL = {
  light: { ink: '#0d0e10', orange: '#f2600f', red: '#b3261e', floor: [0, 0, 0, 0.2], env: 1.25, key: 2.0 },
  dark: { ink: '#eceef1', orange: '#ff7a2f', red: '#ff8a80', floor: [255, 122, 47, 0.1], env: 1.45, key: 1.9 },
} as const

const CYCLE = 8 // building: 스캔이 한 번 올라갔다 내려오는 시간(초)
const REST_AFTER = 45 // 완료·대기 화면은 이만큼 움직인 뒤 천천히 멈춘다(전기 절약)
const SCAN_LOW = -0.15
const SCAN_HIGH = 2.6 // 다 펼친 높이보다 위 = 전부 금속
const RADIUS = 6.4
const DPR_STEPS = [2, 1.5, 1.25, 1]

const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)')
const easeInOut = (t: number) => {
  const x = MathUtils.clamp(t, 0, 1)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** 화면에 보이는 모든 연속 값. 단계는 이 값의 목표만 정한다. */
type Look = {
  explode: number // 0 조립 ~ 1 분해
  scan: number // 이 높이 아래가 금속
  points: number // 점의 진하기
  loose: number // 0 점이 모양에 붙음 ~ 1 흩어짐
  lines: number // 스캔 위쪽 선의 진하기
  glow: number // 스캔 빛
  speed: number // 기어가 도는 속도
  yaw: number // 전체가 도는 속도
  inflow: number // x_t → 부품
  outflow: number // 부품 → STEP
  grey: number // 실패: 색이 빠짐
  alert: number // 모양 확인 필요: 빨간 외곽선
}

const REST: Look = { explode: 0, scan: SCAN_HIGH, points: 0, loose: 0, lines: 0, glow: 0, speed: 0, yaw: 0, inflow: 0, outflow: 0, grey: 0, alert: 0 }

/** 단계별 목표. t = 단계가 시작된 뒤 흐른 초 */
function goalOf(phase: ViewerPhase, invalid: boolean, t: number): Look {
  switch (phase) {
    case 'loading': {
      const breath = 0.5 - 0.5 * Math.cos((t / 7) * Math.PI * 2)
      return { ...REST, explode: 0.25 + 0.45 * breath, scan: SCAN_LOW, points: 1, loose: 0.1 + 0.3 * (1 - breath), lines: 0.8, speed: 0.25, yaw: 0.16 }
    }
    case 'idle': {
      const breath = 0.5 - 0.5 * Math.cos((t / 9) * Math.PI * 2)
      return { ...REST, explode: 0.85 * breath * breath, speed: 0.3, yaw: 0.12 }
    }
    case 'reading':
      return { ...REST, explode: 0.9, scan: SCAN_LOW, points: 1, loose: 0.45, lines: 0.5, glow: 1, speed: 0.15, yaw: 0.3, inflow: 1 }
    case 'building': {
      // 아래에서 위로 쌓이며 조립되고, 잠시 돌다가, 다시 펼쳐진다
      const p = (t % CYCLE) / CYCLE
      const up = easeInOut(p / 0.45) * (1 - easeInOut((p - 0.65) / 0.35))
      return {
        ...REST,
        explode: 0.95 * (1 - up),
        scan: MathUtils.lerp(SCAN_LOW, 1.05, up),
        points: 1,
        loose: 0.22 * (1 - up),
        lines: 1,
        glow: 1,
        speed: 0.25 + 0.75 * up,
        yaw: 0.2,
        inflow: 1 - 0.65 * up,
      }
    }
    case 'writing':
      return { ...REST, points: 0.2, glow: 0.4, speed: 1.4, yaw: 0.35, outflow: 1 }
    case 'done':
      return { ...REST, speed: 0.22, alert: invalid ? 1 : 0 }
    case 'failed':
      return { ...REST, explode: 0.5, grey: 1 }
  }
}

/** 값마다 따라가는 빠르기(클수록 빠름) */
const RATE: Look = { explode: 3, scan: 3.6, points: 3, loose: 2, lines: 3, glow: 4, speed: 1.8, yaw: 2, inflow: 2, outflow: 2.4, grey: 4, alert: 3 }
const KEYS = Object.keys(REST) as (keyof Look)[]

export function createViewer(canvas: HTMLCanvasElement, initial: ViewerState): Viewer {
  // WebGL이 없으면 여기서 throw → Stage3D가 정지 그림을 유지한다.
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  const maxDpr = Math.min(window.devicePixelRatio || 1, 2)
  let dpr = maxDpr
  renderer.setPixelRatio(dpr)
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = SRGBColorSpace

  const scene = new Scene()
  const env = studio(renderer)
  scene.environment = env.texture

  const camera = new PerspectiveCamera(28, 1, 0.1, 50)
  const keyLight = new DirectionalLight(0xffffff, 1.4)
  keyLight.position.set(3, 6, 3)
  const rimLight = new DirectionalLight('#ff8a45', 1.3) // 뒤에서 주황으로 윤곽을 살린다
  rimLight.position.set(-4, 2, -5)
  scene.add(keyLight, rimLight)

  // ── 재질: 스캔 높이를 아는 금속. 위쪽은 버리고, 잘린 단면(뒷면)과 경계는 주황으로 빛난다.
  const uniforms = {
    uScan: { value: SCAN_HIGH },
    uGlow: { value: 0 },
    uToModel: { value: new Matrix4() },
    uHot: { value: new Color() },
    uInk: { value: new Color() },
    uRed: { value: new Color() },
    uLines: { value: 0 },
    uSolidLines: { value: 0.3 },
    uAlert: { value: 0 },
    uPoints: { value: 0 },
    uLoose: { value: 0 },
    uTime: { value: 0 },
    uSize: { value: 1 },
    uIn: { value: 0 },
    uOut: { value: 0 },
  }
  const metals: { mat: MeshStandardMaterial; color: Color }[] = []
  const metal = (color: string, metalness: number, roughness: number) => {
    const mat = new MeshStandardMaterial({ color, metalness, roughness, side: DoubleSide })
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uToModel;\nvarying float vH;\nvarying vec3 vTurned;')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vH = (uToModel * modelMatrix * vec4(transformed, 1.0)).y;
          vTurned = vec3((mat3(modelMatrix) * vec3(position.x, 0.0, position.z)).xz, abs(normal.y));`,
        )
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uScan;\nuniform float uGlow;\nuniform vec3 uHot;\nvarying float vH;\nvarying vec3 vTurned;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vH > uScan) discard;')
        .replace(
          '#include <opaque_fragment>',
          `// 선반으로 깎은 윗면: 보는 방향에 따라 부채꼴로 번지는 빛
          float face = smoothstep(0.9, 0.99, vTurned.z);
          vec2 toEye = normalize(cameraPosition.xz);
          float lit = abs(dot(normalize(vTurned.xy + 1e-5), vec2(toEye.x * 0.6 - toEye.y * 0.8, toEye.x * 0.8 + toEye.y * 0.6)));
          outgoingLight *= 1.0 + face * (pow(lit, 10.0) * 1.5 + pow(1.0 - lit, 8.0) * 0.5 - 0.25);
          float band = exp(-max(uScan - vH, 0.0) * 16.0) * uGlow;
          outgoingLight = mix(outgoingLight, uHot * 1.25, clamp(band, 0.0, 1.0));
          if (!gl_FrontFacing) outgoingLight = mix(outgoingLight * 0.35, uHot, 0.75 * uGlow);
          #include <opaque_fragment>`,
        )
    }
    metals.push({ mat, color: new Color(color) })
    return mat
  }
  const steel = metal('#c3c8d0', 1, 0.24)
  const dark = metal('#3a3f48', 0.9, 0.38)
  const brass = metal('#d9a650', 1, 0.2)
  const orange = metal('#f2600f', 0.35, 0.36)

  const heightVertex = `
    uniform mat4 uToModel; varying float vH;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vH = (uToModel * w).y;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`
  const lineMat = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: heightVertex,
    fragmentShader: `
      uniform float uScan, uLines, uSolidLines, uAlert; uniform vec3 uHot, uInk, uRed; varying float vH;
      void main() {
        float above = smoothstep(-0.01, 0.01, vH - uScan);
        float a = mix(mix(uSolidLines, 1.0, uAlert), uLines * 0.85, above);
        if (a < 0.004) discard;
        gl_FragColor = vec4(mix(mix(uInk, uRed, uAlert), uHot, above), a);
        #include <colorspace_fragment>
      }`,
  })
  const pointMat = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform mat4 uToModel; uniform float uTime, uLoose, uSize, uScan; attribute vec3 seed; varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (0.35 + seed.x * 0.5) + seed.y * 6.2831;
        // 제자리 둘레를 천천히 맴돌다가 loose가 0이 되면 모양에 붙는다
        vec3 drift = vec3(cos(t), (seed.z - 0.35) * 1.6 + sin(t * 1.3) * 0.25, sin(t));
        p += drift * uLoose * (0.25 + seed.x * 1.1);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vec4 view = viewMatrix * w;
        float h = (uToModel * w).y;
        vA = smoothstep(-0.02, 0.06, h - uScan) * (0.45 + 0.55 * sin(uTime * 2.0 + seed.y * 40.0) * sin(uTime * 2.0 + seed.y * 40.0));
        gl_Position = projectionMatrix * view;
        gl_PointSize = uSize * (0.6 + seed.x * 0.9) / -view.z;
      }`,
    fragmentShader: `
      uniform float uPoints; uniform vec3 uHot; varying float vA;
      void main() {
        float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * uPoints * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uHot, a);
        #include <colorspace_fragment>
      }`,
  })

  // ── 부품
  const { thick, rim, base, orbit, shaftR, shaftH, pinR } = GEARS
  const model = new Group()
  scene.add(model)
  const pointGeos: BufferGeometry[] = []

  /** 평면 윤곽을 세워 높이 [y, y+h]의 입체로 만든다. 모서리는 빛을 받게 살짝 깎는다. */
  const extrude = (outline: [number, number][], holes: Path[], h: number, y: number, bevel = 0.012) => {
    const shape = new Shape(outline.map(([a, b]) => new Vector2(a, b)))
    shape.holes.push(...holes)
    const make = (b: number) => {
      const g = new ExtrudeGeometry(shape, {
        depth: h - 2 * b,
        bevelEnabled: b > 0,
        bevelThickness: b,
        bevelSize: b,
        bevelOffset: -b,
        bevelSegments: 2,
        curveSegments: 48,
      })
      g.translate(0, 0, b)
      g.rotateX(-Math.PI / 2)
      g.translate(0, y, 0)
      return g
    }
    return { solid: make(bevel), edges: make(0) }
  }
  const round = (r: number, n = 96): [number, number][] =>
    Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r])
  const hole = (r: number, x = 0, y = 0) => {
    const p = new Path()
    p.absarc(x, y, r, 0, Math.PI * 2, true)
    return p
  }
  const lathe = (pts: [number, number][], n = 64) => {
    const g = new LatheGeometry(
      pts.map(([r, y]) => new Vector2(r, y)),
      n,
    )
    return { solid: g, edges: g }
  }
  const cyl = (r: number, h: number, y: number, c = 0.015): [number, number][] => [
    [0, y],
    [r, y],
    [r, y + h - c],
    [r - c, y + h],
    [0, y + h],
  ]

  type Geo = { solid: BufferGeometry; edges: BufferGeometry }
  const edgeCache = new Map<BufferGeometry, EdgesGeometry>()
  const add = (group: Group, geo: Geo, mat: MeshStandardMaterial, count: number, dense = 28) => {
    const m = new Mesh(geo.solid, mat)
    if (!edgeCache.has(geo.edges)) edgeCache.set(geo.edges, new EdgesGeometry(geo.edges, dense))
    const e = new LineSegments(edgeCache.get(geo.edges)!, lineMat)
    e.renderOrder = 2
    group.add(m, e)
    if (count > 0) {
      const pts = new Points(sample(m, count), pointMat)
      pts.renderOrder = 3
      pts.frustumCulled = false // 셰이더에서 멀리 움직이므로 원래 위치로 걸러내면 안 된다
      pointGeos.push(pts.geometry)
      group.add(pts)
    }
    return m
  }
  const layer = (lift: number) => {
    const group = new Group()
    model.add(group)
    return { group, lift }
  }

  // 아래에서 위로: 받침판 → 링기어 → 유성기어 → 태양기어와 축 → 볼트. lift는 펼쳤을 때 올라가는 높이.
  const boltAt = Array.from({ length: GEARS.bolts }, (_, i) => ((i + 0.5) / GEARS.bolts) * Math.PI * 2).map(
    (a) => [Math.cos(a) * GEARS.boltR, Math.sin(a) * GEARS.boltR] as const,
  )
  const plate = layer(-0.35)
  add(plate.group, extrude(round(rim), [hole(0.24), ...boltAt.map(([x, y]) => hole(0.036, x, y))], base, -base - 0.01), dark, 1500)

  const ring = layer(0.1)
  const teethHole = new Path(gearOutline(GEARS.ring, true).map(([x, y]) => new Vector2(x, y)))
  add(ring.group, extrude(round(rim), [teethHole, ...boltAt.map(([x, y]) => hole(0.036, x, y))], thick, 0, 0.009), steel, 2600)

  const planets = layer(0.6)
  const planetGeo = extrude(gearOutline(GEARS.planet), [hole(pinR), ...[0, 1, 2, 3, 4].map((i) => hole(0.042, Math.cos((i / 5) * Math.PI * 2) * 0.18, Math.sin((i / 5) * Math.PI * 2) * 0.18))], thick, 0)
  const pinGeo = lathe(cyl(pinR * 0.94, thick + 0.1, -0.005, 0.02), 40)
  const planetGroups = Array.from({ length: GEARS.planets }, () => {
    const g = new Group()
    add(g, planetGeo, brass, 900)
    add(g, pinGeo, orange, 160)
    planets.group.add(g)
    return g
  })

  const sun = layer(1.15)
  add(sun.group, extrude(gearOutline(GEARS.sun), [hole(shaftR * 0.5)], thick, 0), steel, 1100)
  add(
    sun.group,
    lathe([
      [0.23, thick],
      [0.23, thick + 0.05],
      [0.215, thick + 0.065],
      [shaftR, thick + 0.065],
      [shaftR, shaftH - 0.02],
      [shaftR - 0.02, shaftH],
      [0.07, shaftH],
      [0.07, shaftH - 0.2],
      [0, shaftH - 0.2],
    ]),
    dark,
    500,
  )
  add(sun.group, lathe([[shaftR + 0.002, shaftH - 0.14], [shaftR + 0.012, shaftH - 0.13], [shaftR + 0.012, shaftH - 0.1], [shaftR + 0.002, shaftH - 0.09]]), orange, 0)

  const bolts = layer(1.0)
  const headGeo = new CylinderGeometry(0.058, 0.058, 0.055, 6)
  headGeo.translate(0, thick + 0.03, 0)
  const shankGeo = new CylinderGeometry(0.032, 0.032, thick + base, 14)
  shankGeo.translate(0, (thick - base) / 2, 0)
  const boltGroups = boltAt.map(([x, y]) => {
    const g = new Group()
    g.position.set(x, 0, -y)
    add(g, { solid: headGeo, edges: headGeo }, steel, 60)
    add(g, { solid: shankGeo, edges: shankGeo }, steel, 60)
    bolts.group.add(g)
    return g
  })
  const layers = [plate, ring, planets, sun, bolts]

  // ── 흐름: 왼쪽(x_t) → 부품 → 오른쪽(STEP). 카메라를 돌려도 화면의 왼쪽·오른쪽을 유지한다.
  const FLOW = 2200
  const flowGeo = new BufferGeometry()
  const flowSeed = new Float32Array(FLOW * 3).map(() => Math.random())
  flowGeo.setAttribute('position', new BufferAttribute(new Float32Array(FLOW * 3), 3))
  flowGeo.setAttribute('seed', new BufferAttribute(flowSeed, 3))
  const flowMat = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime, uSize, uIn, uOut; attribute vec3 seed; varying float vA;
      void main() {
        bool goingOut = seed.z > 0.5;
        float amount = goingOut ? uOut : uIn;
        float k = fract(uTime * (0.1 + seed.x * 0.09) + seed.y);
        float far = goingOut ? k : 1.0 - k; // 1 = 글자 쪽, 0 = 부품 쪽
        float a = seed.y * 251.0;
        float spread = mix(0.12, 0.55, far) * sqrt(fract(seed.x * 37.0));
        vec3 p;
        p.x = (goingOut ? 1.0 : -1.0) * mix(0.75, 3.7, far * far * 0.4 + far * 0.6);
        p.y = 0.35 + sin(a) * spread + sin(far * 3.1416) * (goingOut ? 0.35 : 0.22) + sin(far * 7.0 + uTime * 0.8) * 0.06;
        p.z = cos(a) * spread;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vA = amount * smoothstep(0.0, 0.18, far) * smoothstep(1.0, 0.55, far) * (0.35 + 0.65 * seed.x);
        gl_Position = projectionMatrix * view;
        gl_PointSize = uSize * (0.5 + seed.x) / -view.z;
      }`,
    fragmentShader: `
      uniform vec3 uHot; varying float vA;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vA;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uHot, a);
        #include <colorspace_fragment>
      }`,
  })
  const flow = new Points(flowGeo, flowMat)
  flow.frustumCulled = false
  flow.renderOrder = 4
  scene.add(flow)

  // ── 스캔 빛: 가운데가 빈 원판 하나. 안쪽으로 갈수록 옅다.
  const beamMat = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uGlow, uTime; uniform vec3 uHot; varying vec2 vP;
      void main() {
        float r = length(vP);
        float line = smoothstep(0.018, 0.0, abs(r - 1.42));
        float haze = smoothstep(1.0, 1.42, r) * step(r, 1.42) * 0.16;
        float turn = fract((atan(vP.y, vP.x) / 6.2831) + uTime * 0.22);
        float sweep = pow(turn, 5.0) * smoothstep(1.0, 0.93, turn) * 1.4; // 도는 밝은 머리. 앞뒤 모두 부드럽게
        float a = (line * (0.35 + 0.65 * sweep) + haze * (0.3 + sweep)) * uGlow;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uHot, a);
        #include <colorspace_fragment>
      }`,
  })
  const beam = new Mesh(new PlaneGeometry(3, 3), beamMat)
  beam.geometry.rotateX(-Math.PI / 2)
  beam.renderOrder = 5
  model.add(beam)

  // 바닥: radial 그라디언트 텍스처 한 장(그림자 대신)
  const floorCanvas = document.createElement('canvas')
  floorCanvas.width = floorCanvas.height = 256
  const floorTex = new CanvasTexture(floorCanvas)
  const floorMat = new MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false })
  const floor = new Mesh(new PlaneGeometry(5, 5), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.62
  floor.renderOrder = -1
  scene.add(floor)

  // ── 상태
  let state = initial
  let clock = 0 // 멈춘 동안(탭 숨김)은 흐르지 않는 시계(초)
  let phaseAt = 0
  let gearTurn = 0.35
  let yaw = 0
  let spinFrom = 0 // 완료: 한 바퀴 돌고 정면에서 멈춘다
  let spinTo = 0
  let spinAt = -Infinity
  const look: Look = { ...goalOf(initial.phase, initial.invalid, 0) }
  const played = new Set<string>()
  let visible = true
  let disposed = false
  let compiled = false
  let raf = 0
  let last = 0
  let width = 1
  let height = 1

  // 카메라: 끌면 관성이 남고, 마우스를 올리면 살짝 따라온다.
  let azimuth = MathUtils.degToRad(-24)
  let polar = MathUtils.degToRad(57)
  let azimuthTo = azimuth
  let polarTo = polar
  let leanX = 0
  let leanY = 0
  let leanXTo = 0
  let leanYTo = 0
  const target = new Vector3(0, 0.22, 0)
  const placeCamera = () => {
    const a = azimuth + leanX * 0.16
    const p = polar + leanY * 0.09
    camera.position.set(target.x + RADIUS * Math.sin(p) * Math.sin(a), target.y + RADIUS * Math.cos(p), target.z + RADIUS * Math.sin(p) * Math.cos(a))
    camera.lookAt(target)
    flow.rotation.y = a
  }

  const greyed = new Color('#7d828b')
  const applyTheme = () => {
    const pal = state.dark ? PAL.dark : PAL.light
    uniforms.uHot.value.set(pal.orange)
    uniforms.uInk.value.set(pal.ink)
    uniforms.uRed.value.set(pal.red)
    uniforms.uSolidLines.value = state.dark ? 0.12 : 0.32
    scene.environmentIntensity = pal.env
    keyLight.intensity = pal.key
    const g = floorCanvas.getContext('2d')!
    const [r, gg, b, a] = pal.floor
    g.clearRect(0, 0, 256, 256)
    const grad = g.createRadialGradient(128, 128, 8, 128, 128, 128)
    for (const [at, k] of [
      [0, 1],
      [0.35, 0.62],
      [0.7, 0.16],
      [1, 0],
    ])
      grad.addColorStop(at, `rgba(${r},${gg},${b},${a * k})`)
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
    floorTex.needsUpdate = true
  }

  /** 시간을 dt초 흘린다. 아직 움직일 것이 있으면 true. still이면 바로 목표로 간다(움직임 줄이기). */
  const advance = (dt: number, still: boolean): boolean => {
    clock += dt
    const t = clock - phaseAt
    // 움직임 줄이기: building의 도중 모습 대신 다 만들어진 모습을 보여 준다
    const goal = still ? { ...goalOf(state.phase === 'loading' ? 'loading' : state.phase === 'failed' ? 'failed' : 'done', state.invalid, 0) } : goalOf(state.phase, state.invalid, t)
    const resting = state.phase === 'done' || state.phase === 'failed' || state.phase === 'idle'
    if (resting && t > REST_AFTER) goal.speed = goal.yaw = goal.explode = 0
    let moving = !resting
    for (const k of KEYS) {
      const d = goal[k] - look[k]
      look[k] = still || Math.abs(d) < 1e-4 ? goal[k] : look[k] + d * (1 - Math.exp(-RATE[k] * dt))
      if (Math.abs(goal[k] - look[k]) > 1e-3) moving = true
    }
    if (look.speed > 0.002 || look.yaw > 0.002) moving = true
    if (!still) gearTurn += look.speed * dt

    const spin = clock - spinAt
    if (state.phase === 'done') {
      const k = still ? 1 : easeInOut(spin / 2.6)
      yaw = spinFrom + (spinTo - spinFrom) * k
      if (k < 1) moving = true
    } else if (!still) yaw += look.yaw * dt

    const follow = still ? 1 : 1 - Math.exp(-9 * dt)
    azimuth += (azimuthTo - azimuth) * follow
    polar += (polarTo - polar) * follow
    const lean = still ? 0 : 1 - Math.exp(-4 * dt)
    leanX += (leanXTo - leanX) * lean
    leanY += (leanYTo - leanY) * lean
    if (Math.abs(azimuthTo - azimuth) + Math.abs(polarTo - polar) + Math.abs(leanXTo - leanX) + Math.abs(leanYTo - leanY) > 1e-3) moving = true
    return moving && !still
  }

  const tint = new Color()
  const draw = () => {
    for (const l of layers) l.group.position.y = l.lift * look.explode
    model.position.y = -0.42 * look.explode
    model.rotation.y = yaw
    const m = meshing(gearTurn)
    planetGroups.forEach((g, k) => {
      const { at, spin } = m.planets[k]
      g.position.set(Math.cos(at) * orbit, 0, -Math.sin(at) * orbit)
      g.rotation.y = spin
    })
    sun.group.rotation.y = m.sun
    for (const g of boltGroups) g.rotation.y = look.explode * Math.PI * 3 // 풀리며 올라간다
    beam.position.y = look.scan
    beam.visible = look.glow > 0.01 && look.scan < 2.2
    flow.visible = look.inflow > 0.01 || look.outflow > 0.01
    model.updateMatrixWorld()
    uniforms.uToModel.value.copy(model.matrixWorld).invert()
    uniforms.uScan.value = look.scan
    uniforms.uGlow.value = look.glow * MathUtils.smoothstep(2.3 - look.scan, 0, 0.8)
    uniforms.uLines.value = look.lines
    uniforms.uPoints.value = look.points
    uniforms.uLoose.value = look.loose
    uniforms.uIn.value = look.inflow
    uniforms.uOut.value = look.outflow
    uniforms.uAlert.value = look.alert
    uniforms.uTime.value = clock
    for (const { mat, color } of metals) mat.color.copy(tint.copy(color).lerp(greyed, look.grey * 0.85))
    placeCamera()
    renderer.render(scene, camera)
  }

  // 프레임이 계속 밀리면 해상도를 한 단계 낮춘다(모양과 움직임은 그대로).
  let slow = 0
  let counted = 0
  const watchSpeed = (ms: number) => {
    if (ms > 200) return // 탭 전환 등 한 번 튄 값
    counted++
    if (ms > 24) slow++
    if (counted < 60) return
    const next = DPR_STEPS.find((d) => d < dpr)
    if (slow > 30 && next) {
      dpr = next
      renderer.setPixelRatio(dpr)
      resize()
    }
    slow = counted = 0
  }

  const loop = (now: number) => {
    raf = 0
    if (disposed || !compiled || !visible || document.hidden) {
      last = 0
      return
    }
    const ms = last ? now - last : 16
    if (last) watchSpeed(ms)
    const moving = advance(Math.min(ms, 50) / 1000, reducedQuery.matches)
    draw()
    last = moving ? now : 0
    if (moving) raf = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (!raf && compiled && !disposed && visible && !document.hidden) raf = requestAnimationFrame(loop)
  }

  const resize = () => {
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.fov = width < 700 ? 40 : 28
    camera.updateProjectionMatrix()
    uniforms.uSize.value = (0.02 * height * dpr) / Math.tan(MathUtils.degToRad(camera.fov / 2)) / 2
    // 크기를 바꾸면 캔버스가 비므로 같은 프레임에 다시 그린다(깜빡임 방지)
    if (compiled) draw()
    kick()
  }
  const ro = new ResizeObserver(resize)
  const io = new IntersectionObserver((entries) => {
    // 숨김→보임이 한 번에 묶여 올 수 있다. 마지막 값이 지금 상태다.
    visible = entries[entries.length - 1].isIntersecting
    kick()
  })
  const onVis = () => kick()

  let held: number | null = null
  let lastX = 0
  let lastY = 0
  const down = (e: PointerEvent) => {
    held = e.pointerId
    lastX = e.clientX
    lastY = e.clientY
    canvas.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (held === e.pointerId) {
      azimuthTo -= (e.clientX - lastX) * 0.008
      polarTo = MathUtils.clamp(polarTo - (e.clientY - lastY) * 0.006, MathUtils.degToRad(30), MathUtils.degToRad(80))
      lastX = e.clientX
      lastY = e.clientY
    } else if (e.pointerType === 'mouse') {
      const box = canvas.getBoundingClientRect()
      leanXTo = ((e.clientX - box.left) / box.width) * 2 - 1
      leanYTo = ((e.clientY - box.top) / box.height) * 2 - 1
    }
    kick()
  }
  const up = (e: PointerEvent) => {
    if (held !== e.pointerId) return
    held = null
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
  }
  const out = () => {
    leanXTo = leanYTo = 0
    kick()
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', out)
  document.addEventListener('visibilitychange', onVis)

  const enterDone = (key: string) => {
    const full = Math.PI * 2
    spinFrom = yaw
    if (played.has(key)) {
      // 이미 본 완료 장면: 가까운 정면으로만 조용히 돌아간다
      spinTo = Math.round(yaw / full) * full
    } else spinTo = (Math.ceil(yaw / full) + 1) * full
    spinAt = clock
    played.add(key)
  }

  const setState = (s: ViewerState) => {
    const changed = s.phase !== state.phase || s.jobKey !== state.jobKey
    const themed = s.dark !== state.dark
    const invalidChanged = s.invalid !== state.invalid
    if (!changed && !themed && !invalidChanged) return
    if (changed) {
      phaseAt = clock
      if (s.phase === 'done') enterDone(s.jobKey)
    }
    state = s
    if (themed) applyTheme()
    kick()
  }

  applyTheme()
  if (initial.phase === 'done') played.add(initial.jobKey)
  resize()

  const ready = renderer.compileAsync(scene, camera).then(() => {
    if (disposed) return
    compiled = true
    ro.observe(canvas)
    io.observe(canvas)
    resize()
  })

  return {
    ready,
    setState,
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', out)
      scene.traverse((obj) => (obj as Mesh).geometry?.dispose())
      for (const g of pointGeos) g.dispose()
      for (const m of [...metals.map((x) => x.mat), lineMat, pointMat, flowMat, beamMat, floorMat]) m.dispose()
      floorTex.dispose()
      env.dispose()
      renderer.dispose()
    },
  }
}

/** 부품 표면에서 점을 뽑는다. seed는 점마다 다른 움직임에 쓴다. */
function sample(mesh: Mesh, count: number) {
  const sampler = new MeshSurfaceSampler(mesh).build()
  const pos = new Float32Array(count * 3)
  const v = new Vector3()
  for (let i = 0; i < count; i++) {
    sampler.sample(v)
    pos.set([v.x, v.y, v.z], i * 3)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('seed', new BufferAttribute(new Float32Array(count * 3).map(() => Math.random()), 3))
  return g
}

/** 금속에 비칠 조명 스튜디오: 어두운 방에 긴 조명판 몇 개. 금속 모서리에 길고 또렷한 빛줄기가 생긴다. */
function studio(renderer: WebGLRenderer) {
  const room = new Scene()
  const box = new BoxGeometry()
  const mats: MeshBasicMaterial[] = []
  const panel = (color: string, power: number, pos: [number, number, number], size: [number, number, number]) => {
    const mat = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide })
    const m = new Mesh(box, mat)
    m.position.set(...pos)
    m.scale.set(...size)
    m.lookAt(0, 0, 0)
    mats.push(mat)
    room.add(m)
  }
  panel('#98a2b3', 0.34, [0, 0, 0], [30, 30, 30]) // 방
  panel('#ffffff', 9, [0, 9, 0.5], [9, 2.2, 0.1]) // 천장 긴 조명
  panel('#ffffff', 6, [-8, 5, 4], [1.6, 8, 0.1])
  panel('#dfe8ff', 5, [8, 4, 3], [1.4, 8, 0.1])
  panel('#ff8a45', 5, [2, 2, -9], [10, 1.4, 0.1]) // 뒤쪽 주황
  panel('#e8eefc', 1.5, [3.5, 5.2, -7.5], [13, 3.4, 0.1]) // 윗면에 비치는 넓은 조명
  panel('#ffffff', 2, [0, 3, 10], [8, 2, 0.1])
  const pmrem = new PMREMGenerator(renderer)
  const target = pmrem.fromScene(room, 0.02)
  pmrem.dispose()
  box.dispose()
  for (const m of mats) m.dispose()
  return target
}
