import { downloadStep, type EngineStatus, type Job } from '../../converter'
import { DRAFT_TEXT, ERROR_TEXT, FAIL_NEXT, STAGE_TEXT } from '../../messages'
import { AssemblyDrawing, CheckMark, RevisionMark, ThirdAngleSymbol } from '../drawing/AssemblyDrawing'
import { StageLine } from '../drawing/StageLine'
import { Notice } from '../Notice'
import { Bom } from './Bom'
import { usePlayOnce } from './hooks'
import { dwgNo } from '../../format'
import { Clock } from './Register'

const checkPlayed = new WeakSet<object>()
const ZONES_X = ['1', '2', '3', '4', '5', '6', '7', '8']
const ZONES_Y = ['A', 'B', 'C', 'D', 'E', 'F']

type Props = {
  job: Job | null
  n: number
  engine: EngineStatus
  fileCount: number
  doneCount: number
  getStart: (id: string) => number | undefined
  onPick: () => void
  onRemove: (id: string) => void
  onRetry: (job: Job) => void
}

/** 왼쪽 도면 시트. 파일이 없으면 시트 전체가 놓는 곳 안내가 된다. */
export function Sheet(props: Props) {
  const { job, n, engine, fileCount, onPick } = props
  return (
    <section className="sheet" aria-label={DRAFT_TEXT.sheetLabel}>
      <ZoneTicks />
      <div className="sheet-frame">
        <EngineLine engine={engine} />
        {job ? (
          // key: 다른 파일을 고르면 짧게 크로스페이드. 같은 파일이면 그대로.
          <div className="sheet-body" key={job.id}>
            <SheetHead job={job} n={n} onRemove={() => props.onRemove(job.id)} />
            <figure className="sheet-figure">
              <AssemblyDrawing engine={engine} />
              <figcaption>{DRAFT_TEXT.drawingNote}</figcaption>
            </figure>
            <SheetState {...props} job={job} />
          </div>
        ) : (
          <div className="sheet-body sheet-empty">
            <figure className="sheet-figure">
              <AssemblyDrawing engine={engine} />
            </figure>
            <h2 className="empty-title">{DRAFT_TEXT.emptyTitle}</h2>
            <ol className="steps">
              {DRAFT_TEXT.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <button type="button" className="btn primary big" onClick={onPick}>
              {DRAFT_TEXT.pickFiles}
            </button>
            <p className="sub">{DRAFT_TEXT.emptyHint}</p>
          </div>
        )}
        <TitleBlock job={job} n={n} fileCount={fileCount} />
      </div>
    </section>
  )
}

function EngineLine({ engine }: { engine: EngineStatus }) {
  return (
    <div className="engine-line" role="status">
      {engine === 'loading' && <p>{DRAFT_TEXT.engineLoading}</p>}
      {engine === 'error' && (
        <Notice
          action={
            <button type="button" className="btn" onClick={() => location.reload()}>
              {DRAFT_TEXT.reload}
            </button>
          }
        >
          {ERROR_TEXT.ENGINE_LOAD}
        </Notice>
      )}
    </div>
  )
}

function SheetHead({ job, n, onRemove }: { job: Job; n: number; onRemove: () => void }) {
  const busy = job.status === 'waiting' || job.status === 'converting'
  return (
    <header className="sheet-head">
      <div className="sh-id">
        <h2>
          {DRAFT_TEXT.fileNo(n)} <small className="dwg-no">{dwgNo(n)}</small>
        </h2>
        <p className="sh-name">{job.file.name}</p>
      </div>
      <button type="button" className="btn" onClick={onRemove}>
        {busy ? DRAFT_TEXT.cancel : DRAFT_TEXT.removeFromList}
      </button>
    </header>
  )
}

function SheetState({ job, doneCount, getStart, onPick, onRemove, onRetry }: Props & { job: Job }) {
  switch (job.status) {
    case 'waiting':
      return (
        <div className="sheet-state">
          <StageLine at="waiting" />
          <p className="sub">{DRAFT_TEXT.waiting}</p>
        </div>
      )
    case 'converting':
      return (
        <div className="sheet-state">
          <StageLine at={job.stage} />
          <p>
            <strong role="status">{STAGE_TEXT[job.stage]}</strong> {DRAFT_TEXT.converting}
          </p>
          <p className="elapsed">
            {DRAFT_TEXT.elapsed} <Clock id={job.id} getStart={getStart} />
          </p>
        </div>
      )
    case 'failed': {
      const code = job.error.code
      const next = FAIL_NEXT[code]
      return (
        <div className="sheet-state">
          <h3 className="bad-title">{code === 'CANCELLED' ? ERROR_TEXT.CANCELLED : DRAFT_TEXT.failedTitle}</h3>
          {code !== 'CANCELLED' && <p>{ERROR_TEXT[code]}</p>}
          {next && <p>{next}</p>}
          <div className="btn-row">
            {code === 'ENGINE_LOAD' ? (
              <button type="button" className="btn" onClick={() => location.reload()}>
                {DRAFT_TEXT.reload}
              </button>
            ) : code === 'CRASHED' || code === 'CANCELLED' ? (
              <button type="button" className="btn" onClick={() => onRetry(job)}>
                {DRAFT_TEXT.retry}
              </button>
            ) : code !== 'UNSUPPORTED' ? (
              <button type="button" className="btn" onClick={onPick}>
                {DRAFT_TEXT.pickOther}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={() => onRemove(job.id)}>
              {DRAFT_TEXT.removeFromList}
            </button>
          </div>
          {job.error.detail && (
            <details className="detail">
              <summary>{DRAFT_TEXT.details}</summary>
              <code>{job.error.detail}</code>
            </details>
          )}
        </div>
      )
    }
    case 'done':
      return <DoneState job={job} doneCount={doneCount} />
  }
}

function DoneState({ job, doneCount }: { job: Extract<Job, { status: 'done' }>; doneCount: number }) {
  const { result } = job
  const play = usePlayOnce(checkPlayed, result)
  const bad = result.parts.filter((p) => !p.valid).length
  // 주 버튼은 화면에 하나: 완료가 2개 이상이면 오른쪽 "모두 저장"이 주 버튼.
  const primary = doneCount < 2
  return (
    <div className="sheet-state">
      <StageLine at="done" />
      <h3 className="done-title">
        <CheckMark play={play} />
        {primary ? DRAFT_TEXT.doneTitle : DRAFT_TEXT.doneTitleMany}
      </h3>
      <div className="save-row">
        <button type="button" className={primary ? 'btn primary big' : 'btn'} onClick={() => downloadStep(result)}>
          {DRAFT_TEXT.save}
        </button>
        <p className="sub">
          {DRAFT_TEXT.savesAs(result.fileName)} · {DRAFT_TEXT.elapsed} {(result.elapsedMs / 1000).toFixed(1)}초
        </p>
      </div>
      {!result.valid && <Notice>{DRAFT_TEXT.shapeWarning(result.parts.length, bad)}</Notice>}
      <Bom result={result} />
      <p className="sub">{DRAFT_TEXT.checkInCad}</p>
    </div>
  )
}

/** 시트 가장자리 구역 눈금(장식). 위아래 1~8, 좌우 A~F. */
function ZoneTicks() {
  return (
    <div className="zones" aria-hidden="true">
      {(['top', 'bottom'] as const).map((side) => (
        <div key={side} className={`zone-row ${side}`}>
          {ZONES_X.map((z) => (
            <span key={z}>{z}</span>
          ))}
        </div>
      ))}
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className={`zone-col ${side}`}>
          {ZONES_Y.map((z) => (
            <span key={z}>{z}</span>
          ))}
        </div>
      ))}
    </div>
  )
}

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 오른쪽 아래 표제란. 서비스 이름과 "밖으로 나가지 않음"을 늘 보여 준다. */
function TitleBlock({ job, n, fileCount }: { job: Job | null; n: number; fileCount: number }) {
  return (
    <div className="title-block">
      <div className="tb-cell tb-wide tb-service">
        <strong>{DRAFT_TEXT.serviceName}</strong>
        <span>{DRAFT_TEXT.privacy}</span>
      </div>
      <div className="tb-cell tb-wide">
        <small>{DRAFT_TEXT.tbName}</small>
        <span className="tb-name">{job ? job.file.name : DRAFT_TEXT.tbEmptyName}</span>
      </div>
      <div className="tb-cell">
        <small>{DRAFT_TEXT.tbNo}</small>
        <span className="mono">{job ? dwgNo(n) : '—'}</span>
      </div>
      <div className="tb-cell">
        <small>{DRAFT_TEXT.tbScale}</small>
        <span className="mono">{DRAFT_TEXT.scaleValue}</span>
      </div>
      <div className="tb-cell">
        <small>{DRAFT_TEXT.tbDate}</small>
        <span className="mono">{today()}</span>
      </div>
      <div className="tb-cell">
        <small>{DRAFT_TEXT.tbFiles}</small>
        <span>{DRAFT_TEXT.tbFilesValue(fileCount)}</span>
      </div>
      <div className="tb-cell">
        <small>{DRAFT_TEXT.tbProjection}</small>
        <ThirdAngleSymbol />
      </div>
      <div className="tb-cell">
        <small>{DRAFT_TEXT.tbRevision}</small>
        <RevisionMark rev="A" />
      </div>
    </div>
  )
}
