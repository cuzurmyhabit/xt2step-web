// 도면 화면 개발 페이지. `/?dev=option-a`. 엔진을 부르지 않고 가짜 데이터로 Workspace를 띄운다.
// 기준 문서: local/design-brief.md
import { useState, type CSSProperties } from 'react'
import { Workspace } from '../components/workspace/Workspace'
import { INTRO_KEY } from '../components/workspace/hooks'
import { DevBar } from './DevBar'
import { OPTION_JOBS } from './fake'
import { useDevControls, useFakeJobs } from './hooks'

export default function OptionA() {
  const controls = useDevControls()
  const fake = useFakeJobs(OPTION_JOBS)
  const [pin, setPin] = useState(false)
  const [run, setRun] = useState(0)

  return (
    <div style={{ '--dev-offset': '56px' } as CSSProperties}>
      <DevBar title="도면 화면" {...controls}>
        <button type="button" onClick={() => fake.add()}>파일 추가</button>
        <button type="button" onClick={fake.advance}>한 단계 진행</button>
        <button type="button" onClick={fake.reset}>처음으로</button>
        <button type="button" onClick={fake.clear}>비우기</button>
        <button type="button" aria-pressed={pin} onClick={() => setPin(!pin)}>
          드래그 오버레이
        </button>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem(INTRO_KEY)
            setRun(run + 1)
          }}
        >
          첫 방문 연출 다시
        </button>
      </DevBar>
      <Workspace
        key={run}
        engine={controls.engine}
        jobs={fake.jobs}
        onFiles={(files) => fake.add(Math.max(1, files.length))}
        onRemove={fake.remove}
        initialStarts={fake.since}
        pinOverlay={pin}
      />
    </div>
  )
}
