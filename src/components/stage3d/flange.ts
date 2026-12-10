// 예시 부품(톱니 플랜지 + 보스) 치수. 3D와 정지 SVG가 같은 값을 쓴다. 모델 파일 없음, 코드로만 만든다.
export const FLANGE = {
  teeth: 18,
  outer: 1.0, // 톱니 끝 반지름
  root: 0.88, // 톱니 뿌리 반지름
  thick: 0.18, // 플랜지 두께
  bossR: 0.42,
  bossH: 0.46,
  holeR: 0.2,
} as const

/** 볼트 4개(육각 머리 + 축). 보스와 톱니 사이 반지름 0.65에 45° 간격. */
export const BOLTS = {
  at: [45, 135, 225, 315].map((d) => [Math.cos((d * Math.PI) / 180) * 0.65, Math.sin((d * Math.PI) / 180) * 0.65] as [number, number]),
  headR: 0.075,
  headH: 0.06,
  shaftR: 0.04,
} as const

/** 톱니 윤곽(XZ 평면, 반시계). [x, z][] */
export function teethOutline(): [number, number][] {
  const { teeth, outer, root } = FLANGE
  const step = (Math.PI * 2) / teeth
  const pts: [number, number][] = []
  for (let k = 0; k < teeth; k++) {
    const a = k * step
    for (const [f, r] of [
      [0, root],
      [0.18, outer],
      [0.46, outer],
      [0.64, root],
    ] as const) {
      pts.push([Math.cos(a + f * step) * r, Math.sin(a + f * step) * r])
    }
  }
  return pts
}

/** 라벨을 붙일 3D 기준점(Y 위). 부품표 상위 3개에 차례로 붙는다. */
export const ANCHORS: [number, number, number][] = [
  [0, FLANGE.thick + FLANGE.bossH, -FLANGE.bossR * 0.3], // 보스 윗면
  [FLANGE.outer * 0.7, FLANGE.thick, FLANGE.outer * 0.7], // 앞쪽 톱니
  [-FLANGE.outer, FLANGE.thick * 0.5, 0], // 왼쪽 테두리
]

// 정지 그림(비스듬히 내려다본 선 그림)의 좌표 변환. viewBox 0 0 600 400.
export const STILL_SCALE = 150
const S = STILL_SCALE
const CX = 300
const CY = 230
/** 3D(x, y위, z앞) → 그림 좌표 */
export const still = ([x, y, z]: readonly [number, number, number]): [number, number] => [CX + x * S, CY - y * S + z * S * 0.42]

export const STILL_ANCHORS = ANCHORS.map(still)
