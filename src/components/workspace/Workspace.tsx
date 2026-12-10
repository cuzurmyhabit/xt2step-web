// 도면 화면: 왼쪽 도면 시트 + 오른쪽 파일 목록. 기준 문서: local/design-brief.md
// useConverter()는 부르지 않는다. App(또는 개발 페이지)이 jobs/engine과 동작을 넘긴다.
import { useRef } from 'react'
import type { EngineStatus, Job } from '../../converter'
import { DRAFT_TEXT } from '../../messages'
import { DragOverlay } from './DragOverlay'
import { useIntro, useRegister, useStartTimes } from './hooks'
import { Register } from './Register'
import { Sheet } from './Sheet'
import './workspace.css'

type Props = {
  engine: EngineStatus
  jobs: Job[]
  onFiles: (files: File[]) => void
  onRemove: (id: string) => void
  /** 개발 페이지용: 변환 시작 시각을 미리 넣어 둔다 */
  initialStarts?: ReadonlyMap<string, number>
  /** 개발 페이지용: 드래그 오버레이를 고정해서 보여 준다 */
  pinOverlay?: boolean
}

export function Workspace({ engine, jobs, onFiles, onRemove, initialStarts, pinOverlay }: Props) {
  const { selectedId, numbers, select } = useRegister(jobs)
  const getStart = useStartTimes(jobs, initialStarts)
  const intro = useIntro()
  const input = useRef<HTMLInputElement>(null)
  const pick = () => input.current?.click()
  const job = jobs.find((j) => j.id === selectedId) ?? null
  const doneCount = jobs.filter((j) => j.status === 'done').length

  return (
    <div className="drafting" data-intro={intro}>
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        accept=".x_t,.xmt_txt"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <header className="ws-head">
        <h1>{DRAFT_TEXT.title}</h1>
      </header>
      <div className="ws">
        <Sheet
          job={job}
          n={job ? (numbers.get(job.id) ?? 0) : 0}
          engine={engine}
          fileCount={jobs.length}
          doneCount={doneCount}
          getStart={getStart}
          onPick={pick}
          onRemove={onRemove}
          onRetry={(j) => {
            onRemove(j.id)
            onFiles([j.file])
          }}
        />
        <Register
          jobs={jobs}
          numbers={numbers}
          selectedId={selectedId}
          getStart={getStart}
          onSelect={select}
          onRemove={onRemove}
          onPick={pick}
        />
      </div>
      <DragOverlay onFiles={onFiles} pinned={pinOverlay} />
      <DraftingDefs />
    </div>
  )
}

/** 종이 결(밝은 화면만, 아주 옅게). 외부 파일 없이 SVG 필터로. 도장 가장자리 번짐 필터도 여기 둔다. */
export function DraftingDefs() {
  return (
    <svg className="paper-defs" aria-hidden="true" focusable="false" width="0" height="0">
      <filter id="stamp-rough" x="-10%" y="-20%" width="120%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale="1.6" />
      </filter>
    </svg>
  )
}
