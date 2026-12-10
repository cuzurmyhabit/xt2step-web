// 개발용 상태 확인 페이지. `yarn dev` 후 `/?dev=states`. 기준 문서: local/design-brief.md
// 엔진을 부르지 않고 가짜 Job으로 도면 화면의 모든 상태를 한 화면에 띄운다. 운영 빌드에는 들어가지 않는다.
// 이 페이지의 제목·설명은 개발자용이라 messages.ts에 넣지 않는다.
import { useState, type CSSProperties } from 'react'
import type { EngineStatus, Job } from '../converter'
import { Register } from '../components/workspace/Register'
import { Sheet } from '../components/workspace/Sheet'
import { DraftingDefs } from '../components/workspace/Workspace'
import '../components/workspace/workspace.css'
import { DevBar } from './DevBar'
import { EXTREME, FILE_STATES, makeSince, THIRTY } from './fake'
import { useDevControls } from './hooks'

const ENGINES: EngineStatus[] = ['loading', 'ready', 'error']
const numbersOf = (jobs: Job[]) => new Map(jobs.map((j, i) => [j.id, i + 1]))
const noop = () => {}

export default function States() {
  const controls = useDevControls()
  const [since] = useState(makeSince)
  const [removed, setRemoved] = useState<Set<string>>(new Set())
  const getStart = (id: string) => since.get(id)
  const hide = (id: string) => setRemoved((s) => new Set(s).add(id))
  const keep = (jobs: Job[]) => jobs.filter((j) => !removed.has(j.id))
  const sheets = keep([...FILE_STATES, ...EXTREME])
  const allNumbers = numbersOf([...FILE_STATES, ...EXTREME])

  return (
    <div style={{ '--dev-offset': '56px' } as CSSProperties}>
      <DevBar title="상태 확인" {...controls}>
        <button type="button" onClick={() => setRemoved(new Set())}>
          지운 것 다시 보이기
        </button>
      </DevBar>
      <div className="drafting states-page">
        <DraftingDefs />
        <h1>상태 확인 (개발용, 가짜 데이터)</h1>
        <p className="sub">시트는 하나씩 그리고, 목록표는 실제 높이로 그린다. 위 막대의 "엔진"은 시트 그림과 위쪽 줄에 반영된다.</p>

        <h2>빈 시트 × 엔진 상태</h2>
        <div className="states-grid">
          {ENGINES.map((engine) => (
            <div key={engine}>
              <h3>engine: {engine}</h3>
              <Sheet job={null} n={0} engine={engine} fileCount={0} doneCount={0} getStart={getStart} onPick={noop} onRemove={noop} onRetry={noop} />
            </div>
          ))}
        </div>

        <h2>시트 × 파일 상태 (완료 1개 기준 / 2개 이상이면 주 버튼이 목록의 "모두 저장"으로)</h2>
        <div className="states-grid">
          {sheets.map((job) => (
            <div key={job.id}>
              <h3>
                {job.status}
                {job.status === 'converting' && ` / ${job.stage}`}
                {job.status === 'failed' && ` / ${job.error.code}`}
                {job.status === 'done' && !job.result.valid && ' / 모양 확인 필요'}
              </h3>
              <Sheet
                job={job}
                n={allNumbers.get(job.id) ?? 0}
                engine={controls.engine}
                fileCount={sheets.length}
                doneCount={1}
                getStart={getStart}
                onPick={noop}
                onRemove={hide}
                onRetry={noop}
              />
            </div>
          ))}
        </div>

        <h2>목록표</h2>
        <div className="states-grid">
          {[
            ['모든 상태', FILE_STATES],
            ['극단 데이터', EXTREME],
            ['파일 30개', THIRTY],
            ['비어 있음', []],
          ].map(([title, jobs]) => {
            const list = keep(jobs as Job[])
            return (
              <div key={title as string} className="states-register">
                <h3>{title as string}</h3>
                <Register
                  jobs={list}
                  numbers={numbersOf(jobs as Job[])}
                  selectedId={list[1]?.id ?? null}
                  getStart={getStart}
                  onSelect={noop}
                  onRemove={hide}
                  onPick={noop}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
