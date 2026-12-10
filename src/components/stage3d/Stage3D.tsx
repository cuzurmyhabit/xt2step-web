// "3D 무박스" 화면: 무대(3D 또는 정지 그림 + 겹친 글) + 대기열 + 가는 선 목록 + 맨 아래 한 줄.
// 기준: local/design-brief.md 8번. useConverter()는 부르지 않는다. App(또는 개발 페이지)이 jobs/engine과 동작을 넘긴다.
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { downloadStep, type ConvertedPart, type ConvertStage, type EngineStatus, type Job } from '../../converter'
import { formatVolume } from '../../format'
import { ERROR_TEXT, FAIL_NEXT, STAGE_SHORT, STAGE3D_TEXT as T } from '../../messages'
import { formatClock, reducedMotion, useElapsed, useFlip, usePlayOnce, useRegister, useStartTimes } from '../workspace/hooks'
import { STILL_ANCHORS } from './flange'
import { FlangeStill } from './FlangeStill'
import { useResolvedTheme, useTabStatus, type Theme } from './tab'
import type { Anchor, MaterialName, Tinker, Viewer, ViewerPhase, ViewerState } from './viewer-types'
import './stage3d.css'

export type ViewerModule = { createViewer(canvas: HTMLCanvasElement, initial: ViewerState): Viewer }

type Props = {
  engine: EngineStatus
  jobs: Job[]
  onFiles: (files: File[]) => void
  onRemove: (id: string) => void
  /** 화면 테마 하나. 개발 막대·무대 토글·system이 같은 값을 쓴다. */
  theme: Theme
  onTheme: (t: Theme) => void
  /** 3D 모듈을 불러오는 함수. 기본은 three 뷰어. 실패하면 정지 그림. */
  loadViewer?: () => Promise<ViewerModule>
  /** 개발 페이지용 */
  initialStarts?: ReadonlyMap<string, number>
  pinDrag?: boolean
}

// 3D는 별도 묶음으로, 첫 페인트 후 idle 때 불러온다(three는 첫 화면 번들에 들어가지 않는다).
const loadThreeViewer = () => import('./viewer')
/** 이보다 크면 무대가 붙박이(sticky)고 목록만 스크롤. 작으면 행을 누를 때 무대로 올라간다. */
const WIDE = '(min-width: 1366px) and (min-height: 600px)'

export function Stage3D({ engine, jobs, onFiles, onRemove, theme, onTheme, loadViewer = loadThreeViewer, initialStarts, pinDrag }: Props) {
  const { selectedId, numbers, select } = useRegister(jobs)
  const getStart = useStartTimes(jobs, initialStarts)
  const dark = useResolvedTheme(theme) === 'dark'
  const { askOnce } = useTabStatus(jobs)
  const [over, setOver] = useState(false)
  const [mode, setMode] = useState<'still' | '3d'>('still')
  const [tinker, setTinker] = useState<Tinker>({ exploded: false, xray: false, material: 'steel', section: 0 })
  const input = useRef<HTMLInputElement>(null)
  const stage = useRef<HTMLElement>(null)
  const pick = () => input.current?.click()
  const job = jobs.find((j) => j.id === selectedId) ?? null
  const n = job ? (numbers.get(job.id) ?? 0) : 0
  const done = jobs.filter((j) => j.status === 'done')
  const manyDone = done.length >= 2
  const phase = phaseOf(engine, job)
  const invalid = job?.status === 'done' && !job.result.valid
  const waiting = jobs.filter((j) => j.status === 'waiting')
  const busy = job?.status === 'waiting' || job?.status === 'converting' || engine === 'loading'

  const addFiles = (files: File[]) => {
    if (files.length) askOnce()
    onFiles(files)
  }

  // 창 어디에 놓아도 받는다. 무대는 놓는 중임을 보여 준다.
  const latest = useRef(addFiles)
  useEffect(() => {
    latest.current = addFiles
  })
  useEffect(() => {
    const dragover = (e: DragEvent) => {
      e.preventDefault()
      setOver(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      if (e.dataTransfer) latest.current([...e.dataTransfer.files])
    }
    window.addEventListener('dragover', dragover)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', dragover)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  // 목록에서 고르면: 넓은 화면은 무대가 붙박이라 그대로, 좁으면 무대로 부드럽게 올라간다.
  const choose = (id: string) => {
    select(id)
    const el = stage.current
    if (el && !matchMedia(WIDE).matches && el.getBoundingClientRect().top < 0)
      el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <div className="s3d" data-scheme={dark ? 'dark' : 'light'}>
      <input
        ref={input}
        className="s3d-hidden"
        type="file"
        accept=".x_t,.xmt_txt"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          addFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <section ref={stage} className="stage" data-over={over || pinDrag} data-done={phase === 'done'} aria-label={T.stageLabel}>
        <span className="giant giant-xt" aria-hidden="true">
          x_t
        </span>
        <GiantStep result={job?.status === 'done' ? job.result : null} />

        <Model state={{ phase, invalid, dark, jobKey: job?.id ?? '', tinker }} loadViewer={loadViewer} job={job} onMode={setMode} />

        <span className="reg reg-l" aria-hidden="true" />
        <span className="reg reg-r" aria-hidden="true" />

        <header className="corner corner-tl">
          <Logo />
          <span>{T.brand}</span>
        </header>
        <div className="corner corner-tr">
          <div className="tr-row">
            <span className="offline">
              <i aria-hidden="true" />
              {T.offline}
            </span>
            {engine === 'loading' && (
              <span className="engine-short" role="status">
                {T.engineShort}
              </span>
            )}
            <button type="button" className="pill ghost" onClick={() => onTheme(dark ? 'light' : 'dark')}>
              {dark ? T.toLight : T.toDark}
            </button>
          </div>
          {engine === 'loading' && <p className="engine-note">{T.engineNote}</p>}
          {mode === '3d' && <TinkerControls value={tinker} onChange={setTinker} hint={busy} />}
        </div>

        <div className="corner corner-bl">
          <StageInfo engine={engine} job={job} n={n} getStart={getStart} onRemove={onRemove} onRetry={(j) => (onRemove(j.id), addFiles([j.file]))} />
        </div>
        <div className="corner corner-br">
          <PrimaryAction job={job} manyDone={manyDone} onPick={pick} />
        </div>

        <p className="drop-hint" aria-hidden="true">
          {T.dropOverlay}
        </p>
      </section>

      <div className="below">
        <Conveyor jobs={waiting} numbers={numbers} />
        <FileRows jobs={jobs} numbers={numbers} selectedId={selectedId} getStart={getStart} onSelect={choose} onRemove={onRemove} done={done} />
        <footer className="s3d-foot">
          <span>{T.checkInCad}</span>
          <span>{T.modelIsExample}</span>
        </footer>
      </div>
    </div>
  )
}

function phaseOf(engine: EngineStatus, job: Job | null): ViewerPhase {
  if (engine === 'loading' && (!job || job.status === 'waiting')) return 'loading'
  if (!job) return engine === 'error' ? 'failed' : 'idle'
  switch (job.status) {
    case 'waiting':
      return 'idle'
    case 'converting':
      return job.stage
    case 'done':
      return 'done'
    case 'failed':
      return 'failed'
  }
}

/** 거대 "STEP": 완료되면 한 번 찍히듯 등장(scale + 살짝 회전), 이후 0.25로 물러난다. 같은 결과는 다시 찍지 않는다. */
const stepPlayed = new WeakSet<object>()
function GiantStep({ result }: { result: object | null }) {
  return result ? <StampedStep key={resultId(result)} result={result} /> : <span className="giant giant-step" aria-hidden="true">STEP</span>
}
function StampedStep({ result }: { result: object }) {
  const play = usePlayOnce(stepPlayed, result)
  return (
    <span className="giant giant-step" data-stamp={play} aria-hidden="true">
      STEP
    </span>
  )
}
const ids = new WeakMap<object, number>()
let nextId = 1
const resultId = (o: object) => {
  if (!ids.has(o)) ids.set(o, nextId++)
  return ids.get(o)!
}

/** 3D 또는 정지 그림 + 완료 라벨. 라벨 위치는 매 프레임 DOM에 직접 쓴다(React 다시 그리기 없음). */
function Model({
  state,
  loadViewer,
  job,
  onMode,
}: {
  state: ViewerState
  loadViewer: () => Promise<ViewerModule>
  job: Job | null
  onMode: (m: 'still' | '3d') => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const labels = useRef<(HTMLDivElement | null)[]>([])
  const [mode, setMode] = useState<'still' | '3d'>('still')
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
    viewer.current?.setState(state)
  })
  useEffect(() => onMode(mode), [mode, onMode])

  // 라벨: 점은 부품 위치 그대로(무대 안으로 클램프), 글은 화면 안쪽으로 펼친다.
  const place = (anchors: Anchor[]) => {
    const w = host.current?.clientWidth ?? 0
    const h = host.current?.clientHeight ?? 0
    anchors.forEach((a, i) => {
      const el = labels.current[i]
      if (!el) return
      const x = Math.min(Math.max(a.x, 24), w - 24)
      const y = Math.min(Math.max(a.y, 96), h - 96)
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      el.dataset.visible = String(a.visible)
      el.dataset.side = x > w * 0.5 ? 'left' : 'right'
    })
  }

  // 첫 페인트가 끝난 뒤 3D를 불러온다. 실패(WebGL 없음 등)하면 정지 그림 그대로.
  useEffect(() => {
    if (!canvas.current) return
    let alive = true
    const start = () =>
      loadViewer()
        .then((m) => {
          if (!alive || !canvas.current) return
          const v = m.createViewer(canvas.current, stateRef.current)
          viewer.current = v
          v.onFrame(place)
          setMode('3d')
        })
        .catch(() => alive && setMode('still'))
    const idle = 'requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 300)
    return () => {
      alive = false
      if ('cancelIdleCallback' in window) cancelIdleCallback(idle as number)
      else clearTimeout(idle as ReturnType<typeof setTimeout>)
      viewer.current?.dispose()
      viewer.current = null
    }
  }, [loadViewer])

  // 정지 그림일 때 라벨 위치: 그림 좌표 → 무대 픽셀. 크기가 바뀌면 다시.
  useEffect(() => {
    if (mode !== 'still') return
    const el = svg.current
    if (!el) return
    const update = () => {
      const m = el.getScreenCTM()
      const box = host.current?.getBoundingClientRect()
      if (!m || !box) return
      place(
        STILL_ANCHORS.map(([x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(m)
          return { x: p.x - box.left, y: p.y - box.top, visible: true }
        }),
      )
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [mode, job])

  return (
    <div ref={host} className="model" data-mode={mode}>
      <canvas ref={canvas} className="model-canvas" aria-label={T.canvasLabel} />
      {mode === 'still' && <FlangeStill ref={svg} phase={state.phase} invalid={state.invalid} />}
      {job?.status === 'done' && <Labels key={job.id} result={job.result} parts={job.result.parts} refs={labels} />}
    </div>
  )
}

const labelsPlayed = new WeakSet<object>()
function Labels({ result, parts, refs }: { result: object; parts: ConvertedPart[]; refs: RefObject<(HTMLDivElement | null)[]> }) {
  const play = usePlayOnce(labelsPlayed, result)
  const { top, rest } = topParts(parts)
  return (
    <div className="labels" data-play={play}>
      {top.map(({ part, i }, k) => (
        <div
          key={i}
          ref={(el) => {
            refs.current[k] = el
          }}
          className="label"
          data-bad={!part.valid}
          style={{ '--k': k } as CSSProperties}
        >
          <i className="label-dot" />
          <span className="label-line" />
          <span className="label-text">
            <b>
              <span className="mono">[{String(i + 1).padStart(2, '0')}]</span> {part.name.trim() || T.noName}
            </b>
            <span>
              {T.faces} <span className="mono">{part.faceCount.toLocaleString('ko')}</span> · {T.volume}{' '}
              <span className="mono">{formatVolume(part.volumeMm3)}</span> <span className="unit">mm³</span>
            </span>
            {!part.valid && <span className="label-warn">{T.needsCheck}</span>}
            {k === top.length - 1 && rest > 0 && <span className="label-more">{T.more(rest)}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}

/** 라벨에 붙일 부품 3개: 모양 확인 필요를 먼저, 그다음 부피 큰 순. */
function topParts(parts: ConvertedPart[]) {
  const sorted = parts.map((part, i) => ({ part, i })).sort((a, b) => Number(a.part.valid) - Number(b.part.valid) || b.part.volumeMm3 - a.part.volumeMm3)
  return { top: sorted.slice(0, 3), rest: Math.max(0, parts.length - 3) }
}

/** 만지작거리기: 기다리는 동안 부품을 분해·투시·재질·단면으로 바꿔 볼 수 있다. 모두 글자 버튼이라 키보드로도 된다. */
function TinkerControls({ value, onChange, hint }: { value: Tinker; onChange: (t: Tinker) => void; hint: boolean }) {
  const set = (p: Partial<Tinker>) => onChange({ ...value, ...p })
  const mats: [MaterialName, string][] = [
    ['steel', T.steel],
    ['aluminum', T.aluminum],
    ['brass', T.brass],
  ]
  return (
    <div className="tinker" role="group" aria-label={T.tinkerLabel}>
      {hint && <p className="tinker-hint">{T.tinkerHint}</p>}
      <div className="tinker-row">
        <button type="button" className="pill ghost" aria-pressed={value.exploded} onClick={() => set({ exploded: !value.exploded })}>
          {value.exploded ? T.assemble : T.explode}
        </button>
        <button type="button" className="pill ghost" aria-pressed={value.xray} onClick={() => set({ xray: !value.xray })}>
          {T.xray}
        </button>
      </div>
      <div className="tinker-row" role="group" aria-label={T.materialLabel}>
        {mats.map(([m, label]) => (
          <button key={m} type="button" className="pill ghost" aria-pressed={value.material === m} onClick={() => set({ material: m })}>
            {label}
          </button>
        ))}
      </div>
      <label className="tinker-slider">
        <span>{T.section}</span>
        <input type="range" min={0} max={100} step={5} value={Math.round(value.section * 100)} onChange={(e) => set({ section: Number(e.target.value) / 100 })} />
      </label>
    </div>
  )
}

const ORDER: ConvertStage[] = ['reading', 'building', 'writing']

function Steps({ at }: { at: ConvertStage | 'waiting' | 'done' }) {
  const n = at === 'waiting' ? -1 : at === 'done' ? 3 : ORDER.indexOf(at)
  return (
    <ol className="steps3">
      {ORDER.map((s, i) => (
        <li key={s} data-at={i < n ? 'past' : i === n ? 'now' : 'next'} aria-current={i === n ? 'step' : undefined}>
          {STAGE_SHORT[s]}
          <span className="bar" aria-hidden="true" />
        </li>
      ))}
    </ol>
  )
}

function Timer({ job, getStart }: { job: Job; getStart: (id: string) => number | undefined }) {
  if (job.status === 'converting') return <LiveTimer id={job.id} getStart={getStart} />
  const sec = job.status === 'done' ? job.result.elapsedMs / 1000 : 0
  return (
    <p className="timer" data-live="false">
      {formatClock(sec)}
    </p>
  )
}

function LiveTimer({ id, getStart }: { id: string; getStart: (id: string) => number | undefined }) {
  const sec = useElapsed(id, getStart)
  return (
    <p className="timer" data-live="true">
      {formatClock(sec)}
    </p>
  )
}

/** 타이머 아래 한 줄 안내: 4.2초마다 위로 밀리며 바뀐다. 단계 맞춤 문구 → 안심·상식 문구 차례. */
function Guide({ at }: { at: ConvertStage | 'waiting' }) {
  const lines = [T.guideStage[at], ...T.guideCommon]
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((x) => x + 1), 4200)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="guide">
      <p key={i} className="guide-line" data-first={i === 0}>
        {lines[i % lines.length]}
      </p>
    </div>
  )
}

function StageInfo({
  engine,
  job,
  n,
  getStart,
  onRemove,
  onRetry,
}: {
  engine: EngineStatus
  job: Job | null
  n: number
  getStart: (id: string) => number | undefined
  onRemove: (id: string) => void
  onRetry: (job: Job) => void
}) {
  const engineError =
    engine === 'error' ? (
      <p className="warn-line">
        {ERROR_TEXT.ENGINE_LOAD}{' '}
        <button type="button" className="pill ghost" onClick={() => location.reload()}>
          {T.reload}
        </button>
      </p>
    ) : null

  if (!job)
    return (
      <div>
        {engineError}
        <h1 className="s-title">{T.emptyTitle}</h1>
        <ol className="how">
          {T.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
    )

  const at = job.status === 'converting' ? job.stage : 'waiting'
  return (
    <div>
      {engineError}
      <p className="meta" role="status">
        {T.fileNo(n)} · {statusWord(job)}
      </p>
      <h1 className="s-title s-file" title={job.file.name}>
        {job.file.name}
      </h1>
      {job.status === 'failed' ? (
        <Failed job={job} onRemove={onRemove} onRetry={onRetry} />
      ) : (
        <>
          <Timer job={job} getStart={getStart} />
          {(job.status === 'converting' || job.status === 'waiting') && <Guide key={`${job.id}:${at}`} at={at} />}
          <Steps at={job.status === 'waiting' ? 'waiting' : job.status === 'done' ? 'done' : job.stage} />
          {job.status === 'done' && !job.result.valid && (
            <p className="warn-line">{T.shapeWarning(job.result.parts.length, job.result.parts.filter((p) => !p.valid).length)}</p>
          )}
        </>
      )}
    </div>
  )
}

function Failed({ job, onRemove, onRetry }: { job: Extract<Job, { status: 'failed' }>; onRemove: (id: string) => void; onRetry: (job: Job) => void }) {
  const code = job.error.code
  return (
    <div className="failed">
      <p className="fail-why">{ERROR_TEXT[code]}</p>
      {FAIL_NEXT[code] && <p>{FAIL_NEXT[code]}</p>}
      <div className="fail-actions">
        {(code === 'CRASHED' || code === 'CANCELLED') && (
          <button type="button" className="pill ghost" onClick={() => onRetry(job)}>
            {T.retry}
          </button>
        )}
        <button type="button" className="pill ghost" onClick={() => onRemove(job.id)}>
          {T.removeFromList}
        </button>
      </div>
      {job.error.detail && (
        <details className="detail">
          <summary>{T.details}</summary>
          <code>{job.error.detail}</code>
        </details>
      )}
    </div>
  )
}

function statusWord(job: Job) {
  switch (job.status) {
    case 'waiting':
      return T.stWaiting
    case 'converting':
      return `${T.stConverting} · ${STAGE_SHORT[job.stage]}`
    case 'done':
      return job.result.valid ? T.stDone : T.stWarn
    case 'failed':
      return job.error.code === 'CANCELLED' ? T.stCancelled : T.stFailed
  }
}

/** 오른쪽 아래 알약 버튼 하나. 주 버튼은 화면에 하나: 완료가 2개 이상이면 목록의 "모두 저장"이 주 버튼. */
function PrimaryAction({ job, manyDone, onPick }: { job: Job | null; manyDone: boolean; onPick: () => void }) {
  if (job?.status === 'done') {
    return (
      <div className="br-done">
        <p className="br-hint">{manyDone ? T.doneHintMany : T.doneHint}</p>
        <button type="button" className={manyDone ? 'pill ghost big' : 'pill orange big'} onClick={() => downloadStep(job.result)}>
          {manyDone ? T.saveThis : T.save}
        </button>
        <p className="br-sub">{T.savesAs(job.result.fileName)}</p>
      </div>
    )
  }
  return (
    <button type="button" className="pill black big" onClick={onPick}>
      {T.pick}
    </button>
  )
}

/** 대기열 컨베이어: 대기 파일 이름표가 오른쪽→왼쪽으로 흐른다. 대기가 없으면 숨김. */
function Conveyor({ jobs, numbers }: { jobs: Job[]; numbers: ReadonlyMap<string, number> }) {
  if (jobs.length === 0) return null
  const tags = (copy: number) =>
    jobs.map((j) => (
      <span key={`${copy}:${j.id}`} className="tag">
        <span className="mono">{String(numbers.get(j.id) ?? 0).padStart(2, '0')}</span>
        <span className="tag-name">{j.file.name}</span>
      </span>
    ))
  return (
    <section className="conveyor" aria-label={T.queueLabel}>
      <p className="conveyor-count">{T.queueCount(jobs.length)}</p>
      <div className="conveyor-track" aria-hidden="true">
        <div className="conveyor-belt" style={{ '--dur': `${Math.max(18, jobs.length * 5)}s` } as CSSProperties}>
          <span className="conveyor-set">{tags(0)}</span>
          <span className="conveyor-set">{tags(1)}</span>
        </div>
      </div>
    </section>
  )
}

function FileRows({
  jobs,
  numbers,
  selectedId,
  getStart,
  onSelect,
  onRemove,
  done,
}: {
  jobs: Job[]
  numbers: ReadonlyMap<string, number>
  selectedId: string | null
  getStart: (id: string) => number | undefined
  onSelect: (id: string) => void
  onRemove: (id: string) => void
  done: Job[]
}) {
  const flip = useFlip()
  if (jobs.length === 0) return null
  return (
    <section className="rows" aria-label={T.listLabel}>
      <div className="rows-head">
        <p>
          {T.summary({
            total: jobs.length,
            done: done.length,
            converting: jobs.filter((j) => j.status === 'converting').length,
            waiting: jobs.filter((j) => j.status === 'waiting').length,
            failed: jobs.filter((j) => j.status === 'failed').length,
          })}
        </p>
        {done.length >= 2 && (
          <div className="save-all">
            <button
              type="button"
              className="pill orange big"
              onClick={() => done.forEach((j, i) => j.status === 'done' && setTimeout(() => downloadStep(j.result), i * 300))}
            >
              {T.saveAll(done.length)}
            </button>
            <p className="br-sub">{T.saveAllHint}</p>
          </div>
        )}
      </div>
      <ol className="rows-list">
        {jobs.map((job) => (
          <FileRow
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
    </section>
  )
}

function FileRow({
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
  const leave = () => {
    const el = li.current
    if (!el || reducedMotion()) return onRemove()
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).finished.then(onRemove, onRemove)
  }
  const busy = job.status === 'waiting' || job.status === 'converting'
  return (
    <li
      ref={(el) => {
        li.current = el
        return flipRef(el) ?? undefined
      }}
      className="row"
      data-selected={selected}
    >
      <button type="button" className="row-pick" aria-current={selected ? 'true' : undefined} onClick={onSelect}>
        <span className="mono row-no">{String(n).padStart(2, '0')}</span>
        <span className="row-name" title={job.file.name}>
          {job.file.name}
        </span>
        <span className="row-state">
          <RowState job={job} getStart={getStart} />
        </span>
      </button>
      <button type="button" className="pill ghost" onClick={leave}>
        {busy ? T.cancel : T.remove}
      </button>
    </li>
  )
}

function RowState({ job, getStart }: { job: Job; getStart: (id: string) => number | undefined }) {
  switch (job.status) {
    case 'waiting':
      return <span className="st-sub">{T.stWaiting}</span>
    case 'converting':
      return <RowClock id={job.id} getStart={getStart} />
    case 'done':
      return job.result.valid ? <span>{T.stDone}</span> : <span className="st-bad">{T.stWarn}</span>
    case 'failed':
      return job.error.code === 'CANCELLED' ? <span className="st-sub">{T.stCancelled}</span> : <span className="st-bad">{T.stFailed}</span>
  }
}

function RowClock({ id, getStart }: { id: string; getStart: (id: string) => number | undefined }) {
  const sec = useElapsed(id, getStart)
  return (
    <span className="st-live">
      <i aria-hidden="true" />
      <span className="mono">{formatClock(sec)}</span>
    </span>
  )
}

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <path d="M4 4 L12 12 M12 4 L4 12" />
      <path d="M13 13 H20 V20 H13 Z" />
      <path d="M12 12 L13 13" />
    </svg>
  )
}
