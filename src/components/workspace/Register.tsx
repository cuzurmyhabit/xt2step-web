import { useRef, type KeyboardEvent } from 'react'
import { downloadStep, type Job } from '../../converter'
import { DRAFT_TEXT, UI_TEXT } from '../../messages'
import { dwgNo } from '../../format'
import { easing, formatClock, motion, reducedMotion, useElapsed, useFlip, usePlayOnce } from './hooks'

const stampPlayed = new WeakSet<object>()

type Props = {
  jobs: Job[]
  numbers: ReadonlyMap<string, number>
  selectedId: string | null
  getStart: (id: string) => number | undefined
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  onPick: () => void
}

/**
 * 오른쪽 파일 목록. 행 전체가 큰 버튼(누르면 왼쪽 시트가 그 파일로), 끝에 글자 버튼(취소/지우기).
 * 키보드 ↑↓는 보조(버튼 사이 이동 + 선택). 목록만 스크롤된다.
 */
export function Register({ jobs, numbers, selectedId, getStart, onSelect, onRemove, onPick }: Props) {
  const done = jobs.filter((j) => j.status === 'done')
  const list = useRef<HTMLOListElement>(null)
  const flip = useFlip((el) => {
    // 새 행: 번호가 도장처럼 찍힌다
    el.querySelector('.reg-no b')?.animate(
      [
        { opacity: 0, transform: 'scale(1.6)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: motion('--dur-base'), delay: motion('--dur-fast'), easing: easing('--ease-out'), fill: 'backwards' },
    )
  })

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const i = jobs.findIndex((j) => j.id === selectedId)
    const next = jobs[Math.max(0, Math.min(jobs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (!next) return
    onSelect(next.id)
    list.current?.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus()
  }

  return (
    <aside className="register" aria-label={DRAFT_TEXT.registerLabel}>
      <div className="reg-top">
        <button type="button" className="btn reg-add" onClick={onPick}>
          {DRAFT_TEXT.addFiles}
        </button>
        {jobs.length > 0 && (
          <p className="reg-summary">
            {UI_TEXT.summary({
              total: jobs.length,
              done: done.length,
              converting: jobs.filter((j) => j.status === 'converting').length,
              waiting: jobs.filter((j) => j.status === 'waiting').length,
              failed: jobs.filter((j) => j.status === 'failed').length,
            })}
          </p>
        )}
        {done.length >= 2 && (
          <button
            type="button"
            className="btn primary big"
            onClick={() => done.forEach((j, i) => j.status === 'done' && setTimeout(() => downloadStep(j.result), i * 300))}
          >
            {DRAFT_TEXT.saveAll(done.length)}
          </button>
        )}
        {done.length >= 2 && <p className="reg-summary">{DRAFT_TEXT.saveAllHint}</p>}
      </div>
      {jobs.length === 0 ? (
        <p className="reg-empty">{DRAFT_TEXT.emptyRegister}</p>
      ) : (
        <ol className="reg-list" ref={list} onKeyDown={onKey}>
          {jobs.map((job) => (
            <Row
              key={job.id}
              job={job}
              n={numbers.get(job.id) ?? 0}
              selected={job.id === selectedId}
              getStart={getStart}
              flipRef={flip(job.id)}
              onSelect={() => onSelect(job.id)}
              onRemove={() => onRemove(job.id)}
            />
          ))}
        </ol>
      )}
    </aside>
  )
}

function Row({
  job,
  n,
  selected,
  getStart,
  flipRef,
  onSelect,
  onRemove,
}: {
  job: Job
  n: number
  selected: boolean
  getStart: (id: string) => number | undefined
  flipRef: (el: HTMLElement | null) => void | (() => void)
  onSelect: () => void
  onRemove: () => void
}) {
  const li = useRef<HTMLLIElement | null>(null)
  // 지울 때: 짧게 흐려진 뒤 빠지고, 아래 행들이 당겨진다(FLIP).
  const leave = () => {
    const el = li.current
    if (!el || reducedMotion()) return onRemove()
    el.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(16px)' }], {
      duration: motion('--dur-fast'),
      easing: easing('--ease-out'),
      fill: 'forwards',
    }).finished.then(onRemove, onRemove)
  }
  const busy = job.status === 'waiting' || job.status === 'converting'
  return (
    <li
      ref={(el) => {
        li.current = el
        return flipRef(el) ?? undefined
      }}
      className="reg-row"
      data-selected={selected}
    >
      <button type="button" className="reg-pick" data-id={job.id} aria-current={selected ? 'true' : undefined} onClick={onSelect}>
        <span className="reg-no">
          <b>{n}</b>
          <small>{dwgNo(n)}</small>
        </span>
        <span className="reg-name" title={job.file.name}>
          {job.file.name}
        </span>
        <span className="reg-state">
          <RowState job={job} getStart={getStart} />
        </span>
      </button>
      <button type="button" className="btn reg-act" onClick={leave}>
        {busy ? DRAFT_TEXT.cancel : DRAFT_TEXT.remove}
      </button>
    </li>
  )
}

function RowState({ job, getStart }: { job: Job; getStart: (id: string) => number | undefined }) {
  switch (job.status) {
    case 'waiting':
      return <span className="rs-wait">{DRAFT_TEXT.regWaiting}</span>
    case 'converting':
      return <Clock id={job.id} getStart={getStart} />
    case 'failed':
      return job.error.code === 'CANCELLED' ? (
        <span className="rs-wait">{DRAFT_TEXT.regCancelled}</span>
      ) : (
        <span className="rs-bad">{DRAFT_TEXT.regFailed}</span>
      )
    case 'done':
      return job.result.valid ? <Stamp result={job.result} /> : <span className="rs-bad">{DRAFT_TEXT.regWarn}</span>
  }
}

function Stamp({ result }: { result: object }) {
  const play = usePlayOnce(stampPlayed, result)
  return (
    <span className="stamp" data-play={play}>
      {DRAFT_TEXT.regDone}
    </span>
  )
}

export function Clock({ id, getStart }: { id: string; getStart: (id: string) => number | undefined }) {
  const sec = useElapsed(id, getStart)
  return <span className="clock">{formatClock(sec)}</span>
}
