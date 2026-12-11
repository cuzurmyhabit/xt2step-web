// 서비스 화면. 변환(useConverter)만 들고, 그리는 일은 Stage3D가 한다. 밝기는 컴퓨터 설정을 따른다.
import { Stage3D } from './components/stage3d/Stage3D'
import { useConverter } from './converter'

export default function App() {
  const { engine, jobs, addFiles, removeJob } = useConverter()

  return (
    <main className="full">
      <Stage3D engine={engine} jobs={jobs} onFiles={addFiles} onRemove={removeJob} />
    </main>
  )
}
