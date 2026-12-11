// samples/sample-assembly 의 BLOCK(40×30×10, 가운데 Ø10 구멍) + PIN(Ø8, 길이 25)을 등각으로 그린 선 그림.
// 1mm = 4px. 좌표는 손으로 계산해 고정했다(정수 = 2px 외형선, .5 = 1px 가는 선). 색은 모두 currentColor.
// 장식용 그림이다. 실제 파일의 모양이 아니다.
import { useId, type CSSProperties } from 'react'
import type { EngineStatus } from '../../converter'
import { DRAFT_TEXT } from '../../messages'

/** 보이는 외형선. 펜 자국·첫 방문 연출도 이 선을 따라간다. */
const OUTLINE = [
  'M263 70 L401 150 L297 210 L159 130 Z', // 블록 윗면
  'M401 150 V190 L297 250 L159 170 V130', // 오른쪽·앞 모서리와 바닥
  'M297 210 V250',
  'M304.5 140 A24.5 14 0 1 1 255.5 140 A24.5 14 0 1 1 304.5 140', // 구멍 입구
  'M299.6 100 A19.6 11.3 0 1 1 260.4 100 A19.6 11.3 0 1 1 299.6 100', // 핀 윗면
  'M260.4 100 V140 A19.6 11.3 0 0 0 299.6 140 V100', // 핀 옆면
]
/** 숨은선(점선) */
const HIDDEN = [
  'M263 70 V110 L401 190',
  'M263 110 L159 170',
  'M304.5 180 A24.5 14 0 1 1 255.5 180 A24.5 14 0 1 1 304.5 180',
  'M260.4 140 V200 A19.6 11.3 0 0 0 299.6 200 V140',
]
/** 중심선(일점쇄선) */
const CENTER = ['M280.5 56 V214', 'M245 120 L315 160', 'M315 120 L245 160', 'M500.5 160 V232']

export function AssemblyDrawing({ engine }: { engine: EngineStatus }) {
  const id = useId().replace(/:/g, '')
  const arrow = `arrow-${id}`
  const hatch = `hatch-${id}`
  const T = DRAFT_TEXT.drawing
  return (
    <svg className="drawing" data-engine={engine} viewBox="0 0 560 320" aria-hidden="true" focusable="false">
      <defs>
        <marker id={arrow} viewBox="0 0 8 6" refX="8" refY="3" markerWidth="8" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
          <path d="M0 0 L8 3 L0 6 Z" fill="currentColor" />
        </marker>
        <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 V6" stroke="currentColor" strokeWidth="1" />
        </pattern>
      </defs>

      <g className="d-center">
        {CENTER.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g className="d-hidden">
        {HIDDEN.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g className="d-outline">
        {OUTLINE.map((d, k) => (
          <path key={d} d={d} pathLength={1} style={{ '--k': k } as CSSProperties} />
        ))}
      </g>
      <g className="d-pen">
        {OUTLINE.map((d, k) => (
          <path key={d} d={d} pathLength={1} style={{ '--k': k } as CSSProperties} />
        ))}
      </g>

      {/* 단면 A–A: 블록은 빗금, 핀은 관례대로 자르지 않는다 */}
      <g className="d-section">
        <path d="M460 190 H490 V210 H460 Z M510 190 H540 V210 H510 Z" fill={`url(#${hatch})`} />
        <path d="M492 170 H508 V220 H492 Z" fill="none" />
        <text x="500" y="252" textAnchor="middle" className="d-label">{T.section}</text>
      </g>

      {/* 치수 */}
      <g className="d-dim">
        <path d="M159 172 L127.8 188 M297 252 L265.8 268" />
        <path d="M131.3 186 L269.3 266" markerStart={`url(#${arrow})`} markerEnd={`url(#${arrow})`} />
        <text transform="translate(192 218) rotate(30)" className="d-num">40</text>
        <path d="M299 252 L328 268 M403 192 L432 208" />
        <path d="M324.7 266 L428.7 206" markerStart={`url(#${arrow})`} markerEnd={`url(#${arrow})`} />
        <text transform="translate(380 254) rotate(-30)" className="d-num">30</text>
        <path d="M405 150.5 H432 M405 190.5 H432" />
        <path d="M426.5 150.5 V190.5" markerStart={`url(#${arrow})`} markerEnd={`url(#${arrow})`} />
        <text x="434" y="176" className="d-num">10</text>
      </g>

      {/* 부품 지시선 */}
      <g className="d-leader">
        <circle cx="292" cy="92" r="2" />
        <path d="M292 92 L330 52.5 H370" />
        <text x="374" y="57" className="d-label">PIN</text>
        <text x="408" y="57" className="d-num">Ø8</text>
        <circle cx="205" cy="125" r="2" />
        <path d="M205 125 L150 84.5 H110" />
        <text x="106" y="89" textAnchor="end" className="d-label">BLOCK</text>
      </g>

      {/* 축척 막대: 0–20mm (1mm = 4px) */}
      <g className="d-scale">
        <path d="M24 292 H64 V298 H24 Z" fill="currentColor" />
        <path d="M64.5 292.5 H103.5 V297.5 H64.5 Z" fill="none" />
        <text x="24" y="314" textAnchor="middle" className="d-num">0</text>
        <text x="64" y="314" textAnchor="middle" className="d-num">10</text>
        <text x="104" y="314" textAnchor="middle" className="d-num">20</text>
        <text x="116" y="314" className="d-unit">mm</text>
      </g>
    </svg>
  )
}

/** 제3각법 기호(원뿔대의 정면도 + 우측면도) */
export function ThirdAngleSymbol() {
  return (
    <svg className="third-angle" viewBox="0 0 48 24" width="48" height="24" aria-hidden="true" focusable="false">
      <path d="M2.5 6.5 L18.5 9.5 V14.5 L2.5 17.5 Z" />
      <circle cx="36" cy="12" r="5.5" />
      <circle cx="36" cy="12" r="2.5" />
      <path d="M0 12 H48" className="d-centerline" />
    </svg>
  )
}

/** 개정 삼각형 */
export function RevisionMark({ rev }: { rev: string }) {
  return (
    <svg className="rev" viewBox="0 0 24 22" width="24" height="22" aria-hidden="true" focusable="false">
      <path d="M12 1.5 L22.5 20.5 H1.5 Z" />
      <text x="12" y="17" textAnchor="middle">{rev}</text>
    </svg>
  )
}

/** 완료 체크(선으로 그려짐) */
export function CheckMark({ play }: { play: boolean }) {
  return (
    <svg className="check" data-play={play} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <path d="M4 12.5 L9.5 18 L20 6.5" pathLength={1} />
    </svg>
  )
}

/** 실패 부품에 손으로 두른 듯한 빨간 타원(한 번 그려짐). 칸 크기에 맞춰 늘어난다. */
export function PenEllipse({ play }: { play: boolean }) {
  return (
    <svg className="pen-ellipse" data-play={play} viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M8 22 C6 9 40 3 66 5 C90 7 98 15 95 24 C92 34 60 38 36 36 C14 34 4 28 9 17 C12 11 22 8 30 7" pathLength={1} />
    </svg>
  )
}
