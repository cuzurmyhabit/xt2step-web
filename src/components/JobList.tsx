import { useEffect, useState, type CSSProperties } from 'react'
import { downloadStep, type ConvertedPart, type Job } from '../converter'
import { formatVolume } from '../format'
import { ERROR_TEXT, STAGE_TEXT, UI_TEXT } from '../messages'
import { Notice } from './Notice'

/** 변환 시작 시각을 바꿔 넣을 때만 쓴다(상태 확인 페이지). key는 job.id. */
export type ConvertingSince = ReadonlyMap<string, number>

export function JobList({
  jobs,
  since,
  onRemove,
}: {
  jobs: Job[]
  since?: ConvertingSince
  onRemove: (id: string) => void
}) {
  if (jobs.length === 0) return null
  const done = jobs.filter((j) => j.status === 'done')
  return (
    <>
      <div className="summary">
        <p>
          {UI_TEXT.summary({
            total: jobs.length,
            done: done.length,
            converting: jobs.filter((j) => j.status === 'converting').length,
            waiting: jobs.filter((j) => j.status === 'waiting').length,
            failed: jobs.filter((j) => j.status === 'failed').length,
          })}
        </p>
        {done.length >= 2 && (
          <button type="button" onClick={() => saveAll(done)}>
            {UI_TEXT.saveAll(done.length)}
          </button>
        )}
      </div>
      <ul>
        {jobs.map((job) => (
          <JobRow key={job.id} job={job} since={since?.get(job.id)} onRemove={() => onRemove(job.id)} />
        ))}
      </ul>
    </>
  )
}

// 한꺼번에 click()하면 브라우저가 일부를 버려서 조금씩 띄운다.
function saveAll(jobs: Job[]) {
  jobs.forEach((job, i) => {
    if (job.status === 'done') setTimeout(() => downloadStep(job.result), i * 300)
  })
}

export function JobRow({ job, since, onRemove }: { job: Job; since?: number; onRemove: () => void }) {
  return (
    <li>
      <div className="name">{job.file.name}</div>
      <JobStatus job={job} since={since} />
      <div className="actions">
        {job.status === 'done' && (
          <button type="button" className="primary" onClick={() => downloadStep(job.result)}>
            {UI_TEXT.save}
          </button>
        )}
        <button type="button" onClick={onRemove}>
          {job.status === 'waiting' || job.status === 'converting' ? UI_TEXT.cancel : UI_TEXT.remove}
        </button>
      </div>
      {job.status === 'done' && !job.result.valid && (
        <div className="row-full">
          <Notice>
            {UI_TEXT.invalidWarning(job.result.parts.length, job.result.parts.filter((p) => !p.valid).length)}
          </Notice>
        </div>
      )}
      {job.status === 'done' && <PartTable parts={job.result.parts} />}
    </li>
  )
}

const PAGE = 10

export function PartTable({ parts }: { parts: ConvertedPart[] }) {
  const [open, setOpen] = useState(false)
  // 실패 부품을 위로. 원래 순서는 유지하고, 중복될 수 있는 이름 대신 원래 번호를 key로 쓴다.
  const rows = parts.map((part, i) => ({ part, i })).sort((a, b) => Number(a.part.valid) - Number(b.part.valid))
  const shown = open ? rows : rows.slice(0, PAGE)
  const rest = rows.length - PAGE
  return (
    <div className="row-full">
      <table className="parts">
        <colgroup>
          <col />
          <col className="col-faces" />
          <col className="col-volume" />
        </colgroup>
        <thead>
          <tr>
            <th>{UI_TEXT.colPart}</th>
            <th className="num">{UI_TEXT.colFaces}</th>
            <th className="num">{UI_TEXT.colVolume}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(({ part, i }, k) => (
            // --i: 화면에 보이는 순서. 시안에서 차례로 나타나기에 쓴다.
            <tr key={i} style={{ '--i': k } as CSSProperties}>
              <td>
                {part.name.trim() ? part.name : <span className="muted">{UI_TEXT.partNoName}</span>}
                {!part.valid && <span className="bad">{UI_TEXT.partInvalid}</span>}
              </td>
              <td className="num">{part.faceCount.toLocaleString('ko')}</td>
              <td className="num">{formatVolume(part.volumeMm3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rest > 0 && (
        <button type="button" className="more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? UI_TEXT.showFewerParts : UI_TEXT.showMoreParts(rest)}
        </button>
      )}
    </div>
  )
}

function JobStatus({ job, since }: { job: Job; since?: number }) {
  switch (job.status) {
    case 'waiting':
      return <div className="state">{UI_TEXT.waiting}</div>
    case 'converting':
      return (
        <div className="state converting">
          <span role="status">{STAGE_TEXT[job.stage]}</span>
          {' · '}
          <Elapsed since={since} />
        </div>
      )
    case 'failed':
      return (
        <div className={job.error.code === 'CANCELLED' ? 'state' : 'state bad'}>
          {ERROR_TEXT[job.error.code]}
          {job.error.detail && <small>{job.error.detail}</small>}
        </div>
      )
    case 'done': {
      const sec = (job.result.elapsedMs / 1000).toFixed(1)
      return job.result.valid ? (
        <div className="state good">{UI_TEXT.doneValid(sec)}</div>
      ) : (
        <div className="state">{UI_TEXT.doneInvalid(sec)}</div>
      )
    }
  }
}

/**
 * 1초마다 갱신되는 경과 초. 엔진이 시작 시각을 주지 않아서, 처음 'converting'으로 그려질 때를 시작으로 본다.
 * 단계가 바뀌어도 같은 자리라 다시 마운트되지 않는다. 화면 읽기 프로그램이 매초 읽지 않도록 live 영역 밖에 둔다.
 */
export function Elapsed({ since }: { since?: number }) {
  const [start] = useState(() => since ?? Date.now())
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return <span className="elapsed">{UI_TEXT.elapsed(Math.max(0, Math.floor((now - start) / 1000)))}</span>
}
