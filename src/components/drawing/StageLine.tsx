import type { CSSProperties } from 'react'
import type { ConvertStage } from '../../converter'
import { STAGE_SHORT } from '../../messages'

const ORDER: ConvertStage[] = ['reading', 'building', 'writing']

/**
 * 치수선 위 점 3개: 읽기 → 만들기·검사 → 쓰기. 지나온 구간만 선이 그어진다(진행률이 아니라 단계).
 * at: 'waiting' 은 모두 앞으로, 'done' 은 모두 지나옴.
 */
export function StageLine({ at }: { at: ConvertStage | 'waiting' | 'done' }) {
  const n = at === 'waiting' ? -1 : at === 'done' ? 3 : ORDER.indexOf(at)
  return (
    <div className="stage-line" style={{ '--n': Math.max(0, Math.min(n, 2)) } as CSSProperties}>
      <span className="sl-track" aria-hidden="true" />
      <span className="sl-fill" aria-hidden="true" data-done={n >= 3} />
      <ol>
        {ORDER.map((s, i) => (
          <li key={s} data-at={i < n ? 'past' : i === n ? 'now' : 'next'} aria-current={i === n ? 'step' : undefined}>
            <i aria-hidden="true" />
            <span>{STAGE_SHORT[s]}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
