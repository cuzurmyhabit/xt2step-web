// "3D 무박스" 개발 페이지. `/?dev=option-3d`. 기준: local/design-brief.md 8번.
// 엔진을 부르지 않고 가짜 데이터로 Stage3D를 띄운다. 3D(three)는 첫 페인트 후 idle 때 따로 불러온다.
import { useState, type CSSProperties } from 'react'
import { Stage3D } from '../components/stage3d/Stage3D'
import { DevBar } from './DevBar'
import { OPTION_JOBS } from './fake'
import { useDevControls, useFakeJobs } from './hooks'

export default function Option3D() {
  const controls = useDevControls()
  const fake = useFakeJobs(OPTION_JOBS)
  const [pin, setPin] = useState(false)
  return (
    <div style={{ '--dev-offset': '56px' } as CSSProperties}>
      <DevBar title="3D 무박스" {...controls}>
        <button type="button" onClick={() => fake.add()}>파일 추가</button>
        <button type="button" onClick={fake.advance}>한 단계 진행</button>
        <button type="button" onClick={fake.reset}>처음으로</button>
        <button type="button" onClick={fake.clear}>비우기</button>
        <button type="button" aria-pressed={pin} onClick={() => setPin(!pin)}>
          드래그 표시
        </button>
      </DevBar>
      <Stage3D
        engine={controls.engine}
        jobs={fake.jobs}
        onFiles={(files) => fake.add(Math.max(1, files.length))}
        onRemove={fake.remove}
        theme={controls.theme}
        onTheme={controls.setTheme}
        initialStarts={fake.since}
        pinDrag={pin}
      />
    </div>
  )
}
