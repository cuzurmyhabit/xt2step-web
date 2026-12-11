// 예시 부품(유성기어) 치수와 맞물림 계산. 3D와 정지 SVG가 같은 값을 쓴다. 모델 파일 없음, 코드로만 만든다.
// 각도는 모두 위(+Y)에서 본 평면 기준, 반시계가 +. 평면 (x, y) → 3D (x, 높이, -y).

const TAU = Math.PI * 2
const SUN = 18
const PLANET = 15
const RING = SUN + 2 * PLANET // 48. 이 관계라야 안쪽·바깥쪽이 동시에 맞물린다
const MODULE = 2 / RING // 링기어 피치 반지름 = 1

export const GEARS = {
  sun: SUN,
  planet: PLANET,
  ring: RING,
  planets: 3,
  orbit: ((SUN + PLANET) * MODULE) / 2, // 태양기어 중심 ↔ 유성기어 중심
  thick: 0.22,
  rim: 1.24, // 링기어 바깥 반지름
  base: 0.08, // 받침판 두께
  shaftR: 0.15,
  shaftH: 0.62,
  pinR: 0.1,
  boltR: 1.145, // 볼트가 놓이는 반지름
  bolts: 8,
} as const

const inv = (a: number) => Math.tan(a) - a
const PRESSURE = (20 * Math.PI) / 180

/** 인벌류트 톱니 윤곽(반시계). 각도 0에 톱니 하나의 가운데가 온다. internal이면 링기어 안쪽 구멍. */
export function gearOutline(teeth: number, internal = false): [number, number][] {
  const pitch = (MODULE * teeth) / 2
  const base = pitch * Math.cos(PRESSURE)
  const tip = pitch + MODULE * (internal ? 1.2 : 0.95)
  const root = pitch - MODULE * (internal ? 0.9 : 1.2)
  const slack = internal ? 1.03 : 0.95 // 톱니끼리 파고들지 않게 조금 틈을 둔다
  const half = (r: number) => (Math.PI / (2 * teeth)) * slack + inv(PRESSURE) - inv(Math.acos(Math.min(1, base / r)))
  const flank = [0, 0.3, 0.6, 1].map((k) => root + (tip - root) * k).map((r) => [r, half(Math.max(r, base))] as const)
  const pts: [number, number][] = []
  for (let k = 0; k < teeth; k++) {
    const c = (k / teeth) * TAU
    for (const [r, h] of flank) pts.push([Math.cos(c - h) * r, Math.sin(c - h) * r])
    for (const [r, h] of [...flank].reverse()) pts.push([Math.cos(c + h) * r, Math.sin(c + h) * r])
  }
  return pts
}

/** 캐리어(유성기어 묶음)가 turn만큼 돌았을 때 각 기어의 회전. 링기어는 고정이다. */
export function mesh(turn: number) {
  const planets = Array.from({ length: GEARS.planets }, (_, k) => {
    const at = turn + (k / GEARS.planets) * TAU
    return { at, spin: at * (1 - RING / PLANET) }
  })
  return { planets, sun: (turn * (SUN + RING) + Math.PI * (PLANET - 1)) / SUN }
}

// 정지 그림(비스듬히 내려다본 선 그림)의 좌표 변환. viewBox 0 0 600 400.
export const STILL_SCALE = 170
const S = STILL_SCALE
const CX = 300
const CY = 220
export const STILL_TILT = 0.55
/** 3D(x, y위, z앞) → 그림 좌표 */
export const still = ([x, y, z]: readonly [number, number, number]): [number, number] => [CX + x * S, CY - y * S * 0.83 + z * S * STILL_TILT]
