// 3D 뷰어(three). Stage3D가 첫 페인트 후 idle 때 lazy import 한다. 실패하면 정지 SVG가 남는다.
// 가벼움 규칙(local/design-brief.md 8번): 모델 파일 0, 점·부품 수 고정, shadowMap·후처리 없음, DPR ≤ 1.5, low-power,
// 화면 밖·탭 숨김이면 렌더 정지, 움직일 것이 없으면 그리지 않음, reduced-motion이면 연출 생략·완성 상태.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  LatheGeometry,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import { ANCHORS, BOLTS, FLANGE, teethOutline } from './flange'
import type { Anchor, Viewer, ViewerState } from './viewer-types'

const PAL = {
  light: { ink: '#0d0e10', orange: '#f2600f', red: '#b3261e', grey: '#9a9ea6', floor: [0, 0, 0, 0.16], env: 0.7, rim: 1.1, rough: 0.36 },
  dark: { ink: '#eceef1', orange: '#ff7a2f', red: '#ff8a80', grey: '#6b7078', floor: [255, 255, 255, 0.07], env: 1.35, rim: 2.6, rough: 0.28 },
} as const
const MATERIALS = {
  steel: { color: '#b9bdc5', metalness: 0.65 },
  aluminum: { color: '#d9dce1', metalness: 0.5 },
  brass: { color: '#c9a45a', metalness: 0.8 },
} as const

const POINTS = 2400
const LOADING_LOOP = 2400 // 외곽선 그렸다 지우기 한 번(유일한 무한 반복)
const GATHER_MS = 1300 // reading: 흩어진 점이 모양으로 모임
const EDGE_MS = 800 // 그다음 외곽선이 그려짐
const SEQ_MS = GATHER_MS + EDGE_MS
const SWEEP_MS = 2400 // building: 링이 아래→위로 한 번 훑음
const FADE_MS = 400
const TURN_MS = 2400 // done: 한 바퀴 돌고 멈춤
const RED_MS = 700 // valid:false: 빨간 외곽선이 한 번 그려짐(번쩍임 대신)
const EXPLODE_MS = 450

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3)
const easeInOut = (t: number) => {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

type Piece = { group: Group; meshes: Mesh[]; edges: LineSegments[]; explode: Vector3; spin: boolean }

export function createViewer(canvas: HTMLCanvasElement, initial: ViewerState): Viewer {
  // WebGL이 없으면 여기서 throw → Stage3D가 정지 그림을 유지한다.
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.localClippingEnabled = true

  const scene = new Scene()
  const pmrem = new PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  pmrem.dispose()

  const camera = new PerspectiveCamera(28, 1, 0.1, 50)
  const target = new Vector3(0, 0.25, 0)
  let azimuth = MathUtils.degToRad(-32)
  let polar = MathUtils.degToRad(58)
  const RADIUS = 6
  const placeCamera = () => {
    camera.position.set(
      target.x + RADIUS * Math.sin(polar) * Math.sin(azimuth),
      target.y + RADIUS * Math.cos(polar),
      target.z + RADIUS * Math.sin(polar) * Math.cos(azimuth),
    )
    camera.lookAt(target)
  }
  placeCamera()

  const hemi = new HemisphereLight(0xffffff, 0x6b6f76, 0.9)
  const keyLight = new DirectionalLight(0xffffff, 1.8)
  keyLight.position.set(3, 5, 2)
  const rim = new DirectionalLight(0xffffff, 1.1) // 림 라이트: 뒤에서 윤곽을 살린다
  rim.position.set(-3, 2.5, -4)
  scene.add(hemi, keyLight, rim)

  // ── 부품: 톱니 플랜지(Extrude) + 보스(Lathe) + 볼트 4개(Cylinder). 모델 파일 없음.
  const { thick, bossR, bossH, holeR } = FLANGE
  const shape = new Shape(teethOutline().map(([x, z]) => new Vector2(x, -z)))
  const hole = new Path()
  hole.absarc(0, 0, holeR, 0, Math.PI * 2, true)
  shape.holes.push(hole)
  for (const [bx, bz] of BOLTS.at) {
    const h = new Path()
    h.absarc(bx, -bz, BOLTS.shaftR, 0, Math.PI * 2, true)
    shape.holes.push(h)
  }
  const flangeGeo = new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 20 })
  flangeGeo.rotateX(-Math.PI / 2)
  const c = 0.03
  const bossGeo = new LatheGeometry(
    [
      new Vector2(holeR, thick),
      new Vector2(bossR, thick),
      new Vector2(bossR, thick + bossH - c),
      new Vector2(bossR - c, thick + bossH),
      new Vector2(holeR, thick + bossH),
      new Vector2(holeR, thick),
    ],
    64,
  )
  const headGeo = new CylinderGeometry(BOLTS.headR, BOLTS.headR, BOLTS.headH, 6)
  headGeo.translate(0, thick + BOLTS.headH / 2, 0)
  const shaftGeo = new CylinderGeometry(BOLTS.shaftR, BOLTS.shaftR, thick + 0.12, 16)
  shaftGeo.translate(0, thick / 2 - 0.06, 0)

  const clipY = new Plane(new Vector3(0, -1, 0), 10) // building: 이 높이 아래만 보인다
  const clipX = new Plane(new Vector3(-1, 0, 0), 10) // 단면 슬라이더
  const metal = new MeshStandardMaterial({ color: MATERIALS.steel.color, metalness: 0.65, roughness: 0.36, clippingPlanes: [clipY, clipX] })
  const lineMat = new LineBasicMaterial({ color: '#0d0e10', transparent: true, clippingPlanes: [clipX] })
  const dashMat = new LineDashedMaterial({ color: '#9a9ea6', dashSize: 0.05, gapSize: 0.035, clippingPlanes: [clipX] })

  const model = new Group()
  const piece = (geos: BufferGeometry[], explode: Vector3, spin = false, at: [number, number][] = [[0, 0]]): Piece => {
    const group = new Group()
    const meshes: Mesh[] = []
    const edges: LineSegments[] = []
    for (const [x, z] of at) {
      const holder = new Object3D()
      holder.position.set(x, 0, z)
      for (const g of geos) {
        const m = new Mesh(g, metal)
        const e = new LineSegments(new EdgesGeometry(g, 25), lineMat)
        e.computeLineDistances()
        e.renderOrder = 2
        meshes.push(m)
        edges.push(e)
        holder.add(m, e)
      }
      group.add(holder)
    }
    model.add(group)
    return { group, meshes, edges, explode, spin }
  }
  const flange = piece([flangeGeo], new Vector3(0, -0.25, 0))
  const boss = piece([bossGeo], new Vector3(0, 0.45, 0))
  const bolts = piece([headGeo, shaftGeo], new Vector3(0, 0.9, 0), true, BOLTS.at.map(([x, z]) => [x, z]))
  const pieces = [flange, boss, bolts]
  scene.add(model)

  // reading: 부품 표면에서 뽑은 점 2,400개(고정). 흩어진 자리 → 모양 자리.
  const sampleFrom = [
    [flange.meshes[0], 1500],
    [boss.meshes[0], 650],
    [bolts.meshes[0], 250],
  ] as const
  const goal = new Float32Array(POINTS * 3)
  const scatter = new Float32Array(POINTS * 3)
  const v = new Vector3()
  let o = 0
  for (const [mesh, n] of sampleFrom) {
    const s = new MeshSurfaceSampler(mesh).build()
    const off = mesh.parent!.position
    for (let i = 0; i < n; i++, o += 3) {
      s.sample(v)
      goal.set([v.x + off.x, v.y + off.y, v.z + off.z], o)
      const r = 2 + Math.random() * 1.5
      const a = Math.random() * Math.PI * 2
      scatter.set([Math.cos(a) * r, (Math.random() - 0.3) * 2, Math.sin(a) * r], o)
    }
  }
  const pointGeo = new BufferGeometry()
  const pointPos = new BufferAttribute(new Float32Array(scatter), 3)
  pointGeo.setAttribute('position', pointPos)
  const pointMat = new PointsMaterial({ color: '#f2600f', size: 0.028, transparent: true, depthWrite: false })
  const points = new Points(pointGeo, pointMat)
  points.visible = false
  model.add(points)

  // building: 얇은 주황 링(큰 원판 금지)
  const ringMat = new MeshBasicMaterial({ color: '#f2600f', side: DoubleSide, transparent: true })
  const ring = new Mesh(new RingGeometry(1.9, 2.0, 96), ringMat)
  ring.geometry.rotateX(-Math.PI / 2)
  ring.visible = false
  model.add(ring)

  // 바닥: radial 그라디언트 텍스처 한 장(그림자 대신)
  const floorCanvas = document.createElement('canvas')
  floorCanvas.width = floorCanvas.height = 128
  const floorTex = new CanvasTexture(floorCanvas)
  const floorMat = new MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false })
  const floor = new Mesh(new PlaneGeometry(4.2, 4.2), floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.3
  scene.add(floor)
  const paintFloor = (rgba: readonly number[]) => {
    const g = floorCanvas.getContext('2d')!
    g.clearRect(0, 0, 128, 128)
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64)
    grad.addColorStop(0, `rgba(${rgba[0]},${rgba[1]},${rgba[2]},${rgba[3]})`)
    grad.addColorStop(1, `rgba(${rgba[0]},${rgba[1]},${rgba[2]},0)`)
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    floorTex.needsUpdate = true
  }

  // ── 상태
  let state = initial
  let phaseAt = performance.now()
  let seqAt = -Infinity // reading 연출(점 → 외곽선) 시작 시각
  let redAt = -Infinity
  const played = new Set<string>() // "파일:단계" — 같은 파일을 다시 골라도 연출을 다시 하지 않는다
  let explodeT = 0
  let explodeFrom = 0
  let explodeAt = 0
  let frameCb: ((a: Anchor[]) => void) | null = null
  let dragging = false
  let visible = true
  let raf = 0
  let width = 1
  let height = 1

  const applyLook = () => {
    const pal = state.dark ? PAL.dark : PAL.light
    const mat = MATERIALS[state.tinker.material]
    paintFloor(pal.floor)
    scene.environmentIntensity = pal.env
    rim.intensity = pal.rim
    ringMat.color.set(pal.orange)
    pointMat.color.set(pal.orange)
    dashMat.color.set(pal.grey)
    const failed = state.phase === 'failed'
    metal.color.set(failed ? pal.grey : mat.color)
    metal.metalness = failed ? 0 : mat.metalness
    metal.roughness = failed ? 0.8 : pal.rough
    metal.transparent = state.tinker.xray
    metal.opacity = state.tinker.xray ? 0.25 : 1
    metal.depthWrite = !state.tinker.xray
    metal.needsUpdate = true
    // 단면: 0 = 자르지 않음, 1 = 거의 다 자름(X축)
    clipX.constant = state.tinker.section <= 0 ? 10 : 1.05 - state.tinker.section * 2.1
  }

  const setEdges = (from: number, to: number) => {
    for (const p of pieces)
      for (const e of p.edges) {
        const n = (e.geometry.getAttribute('position') as BufferAttribute).count
        let a = Math.floor(n * from)
        let b = Math.floor(n * to)
        a -= a % 2
        b -= b % 2
        e.geometry.setDrawRange(a, Math.max(0, b - a))
      }
  }
  const setMeshes = (on: boolean) => {
    for (const p of pieces) for (const m of p.meshes) m.visible = on
  }

  /** 한 프레임 그리기. 아직 움직일 것이 있으면 true. */
  const draw = (now: number): boolean => {
    const pal = state.dark ? PAL.dark : PAL.light
    const instant = reduced()
    const t = instant ? Infinity : now - phaseAt
    let moving = false
    let edgeColor: string = pal.ink
    let edgeOpacity = 1
    let from = 0
    let to = 1
    let showMesh = true
    let clipH = 10
    points.visible = false
    ring.visible = false
    model.rotation.y = 0
    for (const p of pieces) for (const e of p.edges) e.material = lineMat

    // reading 연출(점이 모이고 → 외곽선). building이 일찍 와도 끝까지 이어 간다.
    const seq = instant ? Infinity : now - seqAt
    const inSeq = (state.phase === 'reading' || state.phase === 'building') && seq < SEQ_MS
    if (inSeq) {
      const k = easeOut(seq / GATHER_MS)
      const arr = pointPos.array as Float32Array
      for (let i = 0; i < arr.length; i++) arr[i] = scatter[i] + (goal[i] - scatter[i]) * k
      pointPos.needsUpdate = true
      points.visible = true
      pointMat.opacity = 1 - clamp01((seq - GATHER_MS * 0.8) / (EDGE_MS + GATHER_MS * 0.2))
      showMesh = false
      to = easeOut((seq - GATHER_MS) / EDGE_MS)
      moving = true
    }

    switch (state.phase) {
      case 'loading': {
        showMesh = false
        edgeColor = pal.orange
        if (!instant) {
          const p = (now % LOADING_LOOP) / LOADING_LOOP // 무한 반복이라 단계 시작 시각과 무관
          const k = easeInOut(p < 0.5 ? p * 2 : (p - 0.5) * 2)
          if (p < 0.5) to = k
          else from = k
          moving = true
        }
        break
      }
      case 'idle':
        edgeColor = pal.grey
        break
      case 'reading':
        break
      case 'building': {
        if (inSeq) break
        const top = thick + bossH + 0.02
        const sweep = now - Math.max(phaseAt, seqAt + SEQ_MS)
        const k = instant ? 1 : easeInOut(sweep / SWEEP_MS)
        clipH = k >= 1 ? 10 : -0.02 + top * k
        if (k < 1) {
          ring.visible = true
          ring.position.y = clipH
          ringMat.opacity = 1
          moving = true
        } else if (!instant && sweep < SWEEP_MS + FADE_MS) {
          ring.visible = true
          ring.position.y = top
          ringMat.opacity = 1 - (sweep - SWEEP_MS) / FADE_MS
          moving = true
        }
        break
      }
      case 'writing': {
        const k = easeOut(t / FADE_MS)
        edgeOpacity = 1 - 0.7 * k
        moving = k < 1
        break
      }
      case 'done': {
        const k = clamp01(t / TURN_MS)
        model.rotation.y = easeInOut(k) * Math.PI * 2
        moving = k < 1
        if (state.invalid) {
          const r = instant ? 1 : easeOut((now - redAt) / RED_MS)
          edgeColor = pal.red
          to = r
          moving = moving || r < 1
        }
        break
      }
      case 'failed':
        for (const p of pieces) for (const e of p.edges) e.material = dashMat
        break
    }

    // 분해/조립(만지작거리기)
    const target = state.tinker.exploded ? 1 : 0
    if (explodeT !== target) {
      const k = instant ? 1 : easeInOut((now - explodeAt) / EXPLODE_MS)
      explodeT = explodeFrom + (target - explodeFrom) * k
      if (k >= 1) explodeT = target
      else moving = true
    }
    for (const p of pieces) {
      p.group.position.copy(p.explode).multiplyScalar(explodeT)
      if (p.spin) for (const h of p.group.children) h.rotation.y = explodeT * Math.PI * 2
    }

    lineMat.color.set(edgeColor)
    lineMat.opacity = edgeOpacity
    setEdges(from, to)
    setMeshes(showMesh)
    clipY.constant = clipH

    renderer.render(scene, camera)
    if (frameCb) frameCb(project())
    return moving || dragging
  }

  const tmp = new Vector3()
  const project = (): Anchor[] =>
    ANCHORS.map(([x, y, z]) => {
      tmp.set(x, y, z).applyMatrix4(model.matrixWorld).project(camera)
      return { x: ((tmp.x + 1) / 2) * width, y: ((1 - tmp.y) / 2) * height, visible: tmp.z < 1 }
    })

  const loop = (now: number) => {
    raf = 0
    if (!visible || document.hidden) return
    if (draw(now)) raf = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop)
  }

  const resize = () => {
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.fov = width < 700 ? 38 : 28
    camera.updateProjectionMatrix()
    kick()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting
    kick()
  })
  io.observe(canvas)
  const onVis = () => kick()
  document.addEventListener('visibilitychange', onVis)

  // 드래그 회전: 줌·이동 없음, 위아래 각도 제한
  let lastX = 0
  let lastY = 0
  const down = (e: PointerEvent) => {
    dragging = true
    lastX = e.clientX
    lastY = e.clientY
    canvas.setPointerCapture(e.pointerId)
    kick()
  }
  const move = (e: PointerEvent) => {
    if (!dragging) return
    azimuth -= (e.clientX - lastX) * 0.008
    polar = MathUtils.clamp(polar - (e.clientY - lastY) * 0.006, MathUtils.degToRad(35), MathUtils.degToRad(78))
    lastX = e.clientX
    lastY = e.clientY
    placeCamera()
  }
  const up = (e: PointerEvent) => {
    dragging = false
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    kick()
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  const setState = (s: ViewerState) => {
    const now = performance.now()
    const key = `${s.jobKey}:${s.phase}`
    const changed = s.phase !== state.phase || s.jobKey !== state.jobKey
    const seen = played.has(key)
    if (changed) {
      // 이미 본 장면이면 끝난 상태로 바로(같은 파일 다시 선택 시 재생 안 함)
      phaseAt = seen || s.phase === 'loading' ? -Infinity : now
      const sameJob = s.jobKey === state.jobKey
      if (s.phase === 'reading') seqAt = seen ? -Infinity : now
      else if (s.phase === 'building' && sameJob && state.phase === 'reading') {
        // reading 연출을 끝까지 이어 간다(seqAt 유지)
      } else if (s.phase === 'building' && !seen && !played.has(`${s.jobKey}:reading`)) seqAt = now
      else seqAt = -Infinity
      if (s.phase === 'done') redAt = seen ? -Infinity : now
      played.add(key)
    }
    if (s.tinker.exploded !== state.tinker.exploded) {
      explodeFrom = explodeT
      explodeAt = now
    }
    state = s
    applyLook()
    kick()
  }

  resize()
  state = { ...initial, phase: initial.phase === 'idle' ? 'loading' : 'idle', jobKey: '' }
  setState(initial)

  return {
    setState,
    onFrame(cb) {
      frameCb = cb
      kick()
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      scene.traverse((obj) => {
        const m = obj as Mesh
        m.geometry?.dispose()
      })
      for (const m of [metal, lineMat, dashMat, ringMat, pointMat, floorMat]) m.dispose()
      floorTex.dispose()
      envTex.dispose()
      renderer.dispose()
    },
  }
}

