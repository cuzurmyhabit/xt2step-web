// 실제 파일 미리 보기(three). 캔버스 하나를 반으로 나눠 왼쪽에 x_t, 오른쪽에 STEP을 그린다.
// 카메라와 크기 기준이 하나라 같이 돌아가고, 두 모양이 다르면 다른 그대로 보인다.
import {
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  type Object3D,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { studio } from './studio'

export type Side = 'before' | 'after'
export interface PreviewViewer {
  /** GLB를 읽어 그 칸에 놓는다. before를 먼저 넣어야 한다(크기 기준). */
  load(side: Side, glb: ArrayBuffer): Promise<void>
  setDark(dark: boolean): void
  dispose(): void
}

const RADIUS = 100 // 모든 파일을 이 반지름에 맞춰 놓는다. 1로 줄이면 모서리 계산이 뭉개진다
const FOV = 28
const GAP = 24 // 두 칸 사이(px)
const TURN = 0.25 // 손대기 전까지 천천히 도는 속도(rad/초)
const TURN_FOR = 40 // 초. 그 뒤로는 멈춰 전기를 아낀다
const MAX_EDGE_TRIANGLES = 400_000 // 이보다 크면 모서리 선을 빼서 화면이 멈추지 않게 한다

/** 가운데에서 가장 먼 점까지의 거리. 상자 모서리로 재면 둥근 부품이 실제보다 작게 놓인다. */
function reach(root: Object3D, center: Vector3) {
  const v = new Vector3()
  let far = 0
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const pos = o.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) far = Math.max(far, v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).distanceToSquared(center))
  })
  return Math.sqrt(far)
}

export function createPreview(canvas: HTMLCanvasElement, dark: boolean): PreviewViewer {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setClearColor(0x000000, 0)
  renderer.setScissorTest(true)
  const env = studio(renderer)
  const key = new DirectionalLight(0xffffff, 1.1)
  const scene = new Scene()
  scene.environment = env.texture
  const camera = new PerspectiveCamera(FOV, 1, 1, RADIUS * 40)
  camera.add(key) // 어느 쪽으로 돌려도 앞이 밝다
  key.position.set(-60, 120, 80)
  scene.add(camera)
  const sides: Record<Side, Group> = { before: new Group(), after: new Group() }
  scene.add(sides.before, sides.after)
  const line = new LineBasicMaterial({ transparent: true })
  const mats = new Map<string, MeshStandardMaterial>()
  let fit: Matrix4 | null = null

  let disposed = false
  let raf = 0
  let last = 0
  let width = 1
  let height = 1
  let azimuth = MathUtils.degToRad(35)
  let polar = MathUtils.degToRad(62)
  let zoom = 1
  let turning = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : TURN_FOR

  const draw = () => {
    const w = Math.max(1, (width - GAP) / 2)
    camera.aspect = w / height
    // 좁은 쪽에 맞춰 공 모양 범위가 다 들어오는 거리
    const half = Math.atan(Math.tan(MathUtils.degToRad(FOV / 2)) * Math.min(1, camera.aspect))
    const d = (RADIUS * 1.04) / Math.sin(half) / zoom
    camera.near = Math.max(1, d - RADIUS * 2)
    camera.far = d + RADIUS * 2
    camera.position.setFromSphericalCoords(d, polar, azimuth)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    ;(['before', 'after'] as const).forEach((side, i) => {
      sides.before.visible = side === 'before'
      sides.after.visible = side === 'after'
      renderer.setViewport(i * (w + GAP), 0, w, height)
      renderer.setScissor(i * (w + GAP), 0, w, height)
      renderer.render(scene, camera)
    })
  }
  const loop = (now: number) => {
    raf = 0
    if (disposed) return
    const dt = last ? Math.min(now - last, 50) / 1000 : 0
    const move = turning > 0 && fit !== null && !document.hidden
    if (move) {
      azimuth += TURN * dt * Math.min(1, turning / 2) // 끝날 때 부드럽게 멈춘다
      turning -= dt
    }
    last = move ? now : 0
    draw()
    if (move) raf = requestAnimationFrame(loop)
  }
  const kick = () => {
    if (!raf && !disposed) raf = requestAnimationFrame(loop)
  }
  const ro = new ResizeObserver(() => {
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false)
    draw() // 크기를 바꾸면 캔버스가 비므로 바로 다시 그린다
  })

  // 끌어서 돌리기, 휠·두 손가락으로 확대
  const held = new Map<number, { x: number; y: number }>()
  const gap = () => {
    const [a, b] = [...held.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const setZoom = (z: number) => {
    zoom = MathUtils.clamp(z, 0.6, 12)
  }
  const down = (e: PointerEvent) => {
    turning = 0
    held.set(e.pointerId, { x: e.clientX, y: e.clientY })
    canvas.setPointerCapture(e.pointerId)
  }
  const rotate = (dx: number, dy: number) => {
    turning = 0
    azimuth -= dx
    polar = MathUtils.clamp(polar - dy, 0.05, Math.PI - 0.05)
    kick()
  }
  const move = (e: PointerEvent) => {
    const p = held.get(e.pointerId)
    if (!p) return
    const before = held.size === 2 ? gap() : 0
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    if (before) {
      setZoom((zoom * gap()) / before)
      kick()
    } else rotate((dx * 0.008) / Math.sqrt(zoom), (dy * 0.008) / Math.sqrt(zoom))
  }
  const up = (e: PointerEvent) => void held.delete(e.pointerId)
  const wheel = (e: WheelEvent) => {
    // 페이지를 굴려야 하는 작은 창에서는 휠을 뺏지 않는다(Ctrl+휠, 트랙패드 벌리기는 확대)
    if (!e.ctrlKey && document.documentElement.scrollHeight > innerHeight + 1) return
    e.preventDefault()
    turning = 0
    setZoom(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)))
    kick()
  }
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key]
    if (step) rotate(step[0], step[1])
    else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.2)
    else if (e.key === '-') setZoom(zoom / 1.2)
    else return
    e.preventDefault()
    kick()
  }
  const reset = () => {
    zoom = 1
    kick()
  }
  const lost = new AbortController()
  const on = { signal: lost.signal }
  canvas.addEventListener('pointerdown', down, on)
  canvas.addEventListener('pointermove', move, on)
  canvas.addEventListener('pointerup', up, on)
  canvas.addEventListener('pointercancel', up, on)
  canvas.addEventListener('wheel', wheel, { passive: false, signal: lost.signal })
  canvas.addEventListener('dblclick', reset, on)
  canvas.addEventListener('keydown', keys, on)
  document.addEventListener('visibilitychange', kick, on)
  ro.observe(canvas)

  /** 파일에 적힌 색 그대로, 반쯤 무광인 금속으로. 같은 색은 재질을 나눠 쓴다. */
  const material = (color: Color) => {
    const k = color.getHexString()
    let m = mats.get(k)
    if (!m) mats.set(k, (m = new MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.42, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })))
    return m
  }

  const setDark = (d: boolean) => {
    line.color.set(d ? '#05060a' : '#0d0e10')
    line.opacity = d ? 0.55 : 0.45
    scene.environmentIntensity = d ? 0.8 : 0.9
    kick()
  }
  setDark(dark)

  return {
    async load(side, glb) {
      const { scene: root } = await new GLTFLoader().parseAsync(glb, '')
      if (disposed) return
      root.updateMatrixWorld(true)
      if (!fit) {
        const c = new Box3().setFromObject(root, true).getCenter(new Vector3())
        const radius = reach(root, c)
        if (!(radius > 0)) throw new Error('empty preview')
        const k = RADIUS / radius
        fit = new Matrix4().makeScale(k, k, k).multiply(new Matrix4().makeTranslation(new Vector3(-c.x, -c.y, -c.z)))
      }
      const place = fit
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return
        // 여러 번 쓰인 부품은 모양 데이터를 함께 쓴다. 복사하지 않으면 이동이 겹쳐 엉뚱한 곳으로 간다.
        const g = o.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(place, o.matrixWorld))
        const old = o.material as MeshStandardMaterial
        sides[side].add(new Mesh(g, material(old.color)))
        old.dispose()
        if ((g.index?.count ?? 0) / 3 < MAX_EDGE_TRIANGLES) sides[side].add(new LineSegments(new EdgesGeometry(g, 24), line))
      })
      kick()
    },
    setDark,
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      lost.abort()
      scene.traverse((o) => (o as Mesh).geometry?.dispose())
      for (const m of mats.values()) m.dispose()
      line.dispose()
      env.dispose()
      renderer.dispose()
    },
  }
}
