// 도면 디자인을 실제 변환기에 연결한 확인 페이지. `/?dev=live-a`. 운영 빌드에는 들어가지 않는다.
// 3D 디자인은 서비스 화면(`/`)이 되었으므로 따로 두지 않는다.
import { useConverter } from '../converter'
import { Workspace } from '../components/workspace/Workspace'

export default function LiveA() {
  const { engine, jobs, addFiles, removeJob } = useConverter()
  return <Workspace engine={engine} jobs={jobs} onFiles={addFiles} onRemove={removeJob} />
}
