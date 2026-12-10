// WebGL을 못 쓰거나 3D를 불러오기 전에 보이는 정지 그림. 3D와 같은 치수(flange.ts)를 비스듬히 내려다본 선 그림.
import { forwardRef } from 'react'
import type { ViewerPhase } from './viewer-types'
import { BOLTS, FLANGE, STILL_SCALE as S, still, teethOutline } from './flange'

const poly = (pts: [number, number][], y: number) =>
  pts.map(([x, z], i) => `${i ? 'L' : 'M'}${still([x, y, z]).map((v) => v.toFixed(1)).join(' ')}`).join(' ') + ' Z'

const ellipse = (r: number, y: number) => {
  const [cx, cy] = still([0, y, 0])
  const rx = r * S
  const ry = r * S * 0.42
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}`
}

const T = teethOutline()
const { thick, bossR, bossH, holeR } = FLANGE
const top = thick + bossH
const [bl] = still([-bossR, thick, 0])
const [br] = still([bossR, thick, 0])
const PATHS = [
  poly(T, 0),
  poly(T, thick),
  ellipse(bossR, thick),
  `M${bl} ${still([0, thick, 0])[1]} V${still([0, top, 0])[1]} M${br} ${still([0, thick, 0])[1]} V${still([0, top, 0])[1]}`,
  ellipse(bossR, top),
  ellipse(holeR, top),
  ...BOLTS.at.map(([x, z]) => {
    const [cx, cy] = still([x, thick + BOLTS.headH, z])
    const rx = BOLTS.headR * S
    return `M${cx - rx} ${cy} A${rx} ${rx * 0.42} 0 1 0 ${cx + rx} ${cy} A${rx} ${rx * 0.42} 0 1 0 ${cx - rx} ${cy}`
  }),
]

export const FlangeStill = forwardRef<SVGSVGElement, { phase: ViewerPhase; invalid: boolean }>(function FlangeStill(
  { phase, invalid },
  ref,
) {
  return (
    <svg ref={ref} className="still" data-phase={phase} data-invalid={invalid} viewBox="0 0 600 400" aria-hidden="true" focusable="false">
      {PATHS.map((d) => (
        <path key={d} d={d} pathLength={1} />
      ))}
    </svg>
  )
})
