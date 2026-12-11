// 완료된 파일의 실제 모양: 왼쪽 x_t(바꾸기 전), 오른쪽 STEP(바꾼 뒤). 못 그리면 예시 기어가 그대로 남는다.
import { useEffect, useRef, useState } from 'react'
import type { Preview } from '../../converter'
import { STAGE3D_TEXT as T } from '../../messages'
import type { PreviewViewer } from './preview-viewer'

/** key로 파일마다 새로 만든다. onShown은 첫 그림이 나왔을 때, onBroken은 그리지 못했을 때 부른다. */
export function FilePreview({ preview, dark, onShown, onBroken }: { preview: Preview; dark: boolean; onShown: () => void; onBroken: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<PreviewViewer | null>(null)
  const [shown, setShown] = useState(false)
  const [afterShown, setAfterShown] = useState(false)
  const [afterFailed, setAfterFailed] = useState(false)
  const latest = useRef({ dark, onShown, onBroken })
  useEffect(() => {
    latest.current = { dark, onShown, onBroken }
    viewer.current?.setDark(dark)
  })

  const { before, after } = preview
  useEffect(() => {
    if (!before) return
    let alive = true
    import('./preview-viewer')
      .then(async (m) => {
        if (!alive || !canvas.current) return
        const v = m.createPreview(canvas.current, latest.current.dark)
        viewer.current = v
        await v.load('before', before)
        if (!alive) return
        setShown(true)
        latest.current.onShown()
      })
      .catch((e) => {
        console.warn('미리 보기를 그리지 못했습니다:', e)
        if (alive) latest.current.onBroken()
      })
    return () => {
      alive = false
      viewer.current?.dispose()
      viewer.current = null
      setShown(false)
      setAfterShown(false)
    }
  }, [before])

  useEffect(() => {
    if (!shown || !after) return
    viewer.current?.load('after', after).then(
      () => setAfterShown(true),
      () => setAfterFailed(true),
    )
  }, [shown, after])

  const failed = afterFailed || (preview.status === 'failed' && !after)
  return (
    <div className="pv" data-shown={shown}>
      <canvas ref={canvas} className="pv-canvas" role="img" tabIndex={shown ? 0 : -1} aria-label={T.previewLabel} />
      <p className="pv-cap pv-before">{T.previewBefore}</p>
      <p className="pv-cap pv-after">{T.previewAfter}</p>
      {!afterShown && (
        <p className="pv-wait" role="status">
          {failed ? T.previewAfterFailed : T.previewAfterWait}
        </p>
      )}
    </div>
  )
}
