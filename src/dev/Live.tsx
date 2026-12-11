// 실제 변환기에 연결한 디자인 확인 페이지. `/?dev=live-a`(도면 화면), `/?dev=live-3d`(3D 화면).
// option-a, option-3d는 가짜 데이터, 여기는 진짜 변환이다. 운영 빌드에는 들어가지 않는다.
import { useEffect, useState } from 'react'
import { useConverter } from '../converter'
import { Stage3D } from '../components/stage3d/Stage3D'
import { Workspace } from '../components/workspace/Workspace'
import type { Theme } from './hooks'

export function LiveA() {
  const { engine, jobs, addFiles, removeJob } = useConverter()
  return <Workspace engine={engine} jobs={jobs} onFiles={addFiles} onRemove={removeJob} />
}

export function Live3D() {
  const { engine, jobs, addFiles, removeJob } = useConverter()
  const [theme, setTheme] = useState<Theme>('system')
  useEffect(() => {
    document.documentElement.style.colorScheme = theme === 'system' ? '' : theme
  }, [theme])
  return <Stage3D engine={engine} jobs={jobs} onFiles={addFiles} onRemove={removeJob} theme={theme} onTheme={setTheme} />
}
