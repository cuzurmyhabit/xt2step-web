// 모든 상태를 보여 주는 기본 화면입니다. 디자인은 자유롭게 바꾸세요.
import { useEffect, useState } from 'react'
import { downloadStep, useConverter, type Job } from './converter'
import { ERROR_TEXT, STAGE_TEXT } from './messages'

const ENGINE_TEXT = {
  loading: '변환 엔진을 불러오는 중입니다. 처음에는 시간이 조금 걸립니다.',
  ready: '준비됐습니다.',
  error: ERROR_TEXT.ENGINE_LOAD,
}

export default function App() {
  const { engine, jobs, addFiles, removeJob } = useConverter()
  const [over, setOver] = useState(false)

  // 창 어디에 놓아도 받습니다. 빗나가도 브라우저가 파일을 열어 버리지 않습니다.
  useEffect(() => {
    const onOver = (e: DragEvent) => {
      e.preventDefault()
      setOver(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false)
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      if (e.dataTransfer) addFiles([...e.dataTransfer.files])
    }
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [addFiles])

  return (
    <main>
      <h1>x_t 파일을 STEP으로 변환</h1>
      <p className="lead">도면은 이 컴퓨터 안에서만 변환되고, 서버로 전송되지 않습니다.</p>

      <label className={over ? 'drop over' : 'drop'}>
        <input
          type="file"
          accept=".x_t,.xmt_txt"
          multiple
          onChange={(e) => {
            addFiles([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <strong>x_t 파일을 여기에 놓으세요</strong>
        <span>클릭해서 골라도 됩니다. 여러 개도 됩니다.</span>
      </label>
      <p className="engine" role="status">
        {ENGINE_TEXT[engine]}
      </p>

      <ul>
        {jobs.map((job) => (
          <JobItem key={job.id} job={job} onRemove={() => removeJob(job.id)} />
        ))}
      </ul>

      <p className="note">
        받은 STEP은 CAD에서 한 번 열어 솔리드로 들어오는지 확인하세요. 부피는 CAD의 질량 특성과 비교할 수 있습니다.
      </p>
    </main>
  )
}

function JobItem({ job, onRemove }: { job: Job; onRemove: () => void }) {
  return (
    <li>
      <div className="name">{job.file.name}</div>
      <JobStatus job={job} />
      <div className="actions">
        {job.status === 'done' && (
          <button type="button" className="primary" onClick={() => downloadStep(job.result)}>
            STEP 저장
          </button>
        )}
        <button type="button" onClick={onRemove}>
          {job.status === 'waiting' || job.status === 'converting' ? '취소' : '지우기'}
        </button>
      </div>
      {job.status === 'done' && (
        <table>
          <thead>
            <tr>
              <th>부품</th>
              <th className="num">면</th>
              <th className="num">부피(mm³)</th>
            </tr>
          </thead>
          <tbody>
            {job.result.parts.map((part, i) => (
              <tr key={i}>
                <td>
                  {part.name}
                  {!part.valid && <span className="bad"> (형상 검사 실패)</span>}
                </td>
                <td className="num">{part.faceCount.toLocaleString('ko')}</td>
                <td className="num">{part.volumeMm3.toLocaleString('ko', { maximumFractionDigits: 1 })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </li>
  )
}

function JobStatus({ job }: { job: Job }) {
  switch (job.status) {
    case 'waiting':
      return <div className="state">차례를 기다리는 중</div>
    case 'converting':
      return <div className="state">{STAGE_TEXT[job.stage]}</div>
    case 'failed':
      return (
        <div className="state bad">
          {ERROR_TEXT[job.error.code]}
          {job.error.detail && <small>{job.error.detail}</small>}
        </div>
      )
    case 'done':
      return job.result.valid ? (
        <div className="state good">변환 완료, 형상 검사 통과 ({(job.result.elapsedMs / 1000).toFixed(1)}초)</div>
      ) : (
        <div className="state bad">변환했지만 형상 검사를 통과하지 못했습니다. CAD에서 꼭 확인하세요.</div>
      )
  }
}
