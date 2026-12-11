// WebGL을 못 쓰거나 3D를 불러오기 전에 보이는 정지 그림. 3D와 같은 치수(gears.ts)를 비스듬히 내려다본 선 그림.
import type { ViewerPhase } from './viewer-types'
import { GEARS, gearOutline, mesh, STILL_SCALE as S, STILL_TILT, still } from './gears'

const { thick, rim, orbit, shaftR, shaftH, pinR } = GEARS

/** 평면 윤곽을 돌리고 옮겨서 높이 h에 그린다. */
const outline = (pts: [number, number][], h: number, spin = 0, cx = 0, cy = 0) =>
  pts
    .map(([x, y], i) => {
      const px = cx + x * Math.cos(spin) - y * Math.sin(spin)
      const py = cy + x * Math.sin(spin) + y * Math.cos(spin)
      return `${i ? 'L' : 'M'}${still([px, h, -py]).map((v) => v.toFixed(1)).join(' ')}`
    })
    .join(' ') + ' Z'

const circle = (r: number, h: number, x = 0, z = 0) => {
  const [cx, cy] = still([x, h, z])
  const rx = r * S
  const ry = rx * STILL_TILT
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}`
}

const { planets, sun } = mesh(0.35)
const side = (x: number) => `M${still([x, thick, 0]).join(' ')} L${still([x, 0, 0]).join(' ')}`
const PATHS = [
  circle(rim, thick),
  circle(rim, 0),
  side(-rim),
  side(rim),
  outline(gearOutline(GEARS.ring, true), thick),
  outline(gearOutline(GEARS.sun), thick, sun),
  ...planets.flatMap(({ at, spin }) => {
    const x = Math.cos(at) * orbit
    const y = Math.sin(at) * orbit
    return [outline(gearOutline(GEARS.planet), thick, spin, x, y), circle(pinR, thick, x, -y)]
  }),
  circle(shaftR, shaftH),
]

export function GearStill({ phase, invalid }: { phase: ViewerPhase; invalid: boolean }) {
  return (
    <svg className="still" data-phase={phase} data-invalid={invalid} viewBox="0 0 600 400" aria-hidden="true" focusable="false">
      {PATHS.map((d) => (
        <path key={d} d={d} pathLength={1} />
      ))}
    </svg>
  )
}
