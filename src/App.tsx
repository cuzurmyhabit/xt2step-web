// 모든 상태를 보여 주는 기본 화면입니다. 디자인은 자유롭게 바꾸세요.
import { useEffect, useState } from 'react'
import { useConverter } from './converter'
import { DropZone } from './components/DropZone'
import { EngineStatus } from './components/EngineStatus'
import { JobList } from './components/JobList'
import { UI_TEXT } from './messages'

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
      <h1>{UI_TEXT.title}</h1>
      <p className="lead">{UI_TEXT.lead}</p>
      <DropZone over={over} onFiles={addFiles} />
      <EngineStatus engine={engine} />
      <JobList jobs={jobs} onRemove={removeJob} />
      <p className="note">{UI_TEXT.checkInCad}</p>
    </main>
  )
}
