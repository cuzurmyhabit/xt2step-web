import { useState, type CSSProperties } from 'react'
import type { ConvertResult } from '../../converter'
import { formatVolume } from '../../format'
import { DRAFT_TEXT, UI_TEXT } from '../../messages'
import { PenEllipse } from '../drawing/AssemblyDrawing'
import { usePlayOnce } from './hooks'

const PAGE = 10
const played = new WeakSet<object>()

/** 부품표. 모양 확인이 필요한 부품을 위로, 처음 10개만, 숫자는 고정폭·오른쪽 정렬. */
export function Bom({ result }: { result: ConvertResult }) {
  const [open, setOpen] = useState(false)
  const play = usePlayOnce(played, result)
  const rows = result.parts.map((part, i) => ({ part, i })).sort((a, b) => Number(a.part.valid) - Number(b.part.valid))
  const shown = open ? rows : rows.slice(0, PAGE)
  const rest = rows.length - PAGE
  return (
    <div className="bom" data-play={play}>
      <table>
        <colgroup>
          <col />
          <col className="bom-faces" />
          <col className="bom-volume" />
        </colgroup>
        <thead>
          <tr>
            <th>{UI_TEXT.colPart}</th>
            <th className="num">{UI_TEXT.colFaces}</th>
            <th className="num">
              부피 <span className="unit">mm³</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ part, i }, k) => (
            // 부품 이름은 중복될 수 있어 원래 순번을 key로 쓴다.
            <tr key={i} style={{ '--i': k } as CSSProperties} data-bad={!part.valid}>
              <td>
                <span className="bom-name">
                  {part.name.trim() ? part.name : <span className="muted">{UI_TEXT.partNoName}</span>}
                  {!part.valid && <PenEllipse play={play} />}
                </span>
                {!part.valid && <span className="bom-flag">{DRAFT_TEXT.partNeedsCheck}</span>}
              </td>
              <td className="num">{part.faceCount.toLocaleString('ko')}</td>
              <td className="num">{formatVolume(part.volumeMm3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rest > 0 && (
        <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? UI_TEXT.showFewerParts : UI_TEXT.showMoreParts(rest)}
        </button>
      )}
    </div>
  )
}
