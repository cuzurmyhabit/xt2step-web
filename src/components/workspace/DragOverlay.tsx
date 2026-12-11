import { useEffect, useRef, useState } from 'react'
import { DRAFT_TEXT } from '../../messages'

/**
 * 창 전체 드래그 오버레이: 모눈 + 커서를 따라가는 주황 십자선.
 * 창 어디에 놓아도 받는다. 위치는 CSS 변수만 바꿔서 다시 그리지 않는다.
 */
export function DragOverlay({ onFiles, pinned = false }: { onFiles: (files: File[]) => void; pinned?: boolean }) {
  const [over, setOver] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef(onFiles)
  useEffect(() => {
    latest.current = onFiles
  }, [onFiles])
  useEffect(() => {
    const move = (e: DragEvent) => {
      e.preventDefault()
      setOver(true)
      ref.current?.style.setProperty('--x', `${e.clientX}px`)
      ref.current?.style.setProperty('--y', `${e.clientY}px`)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      if (e.dataTransfer) latest.current([...e.dataTransfer.files])
    }
    window.addEventListener('dragover', move)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', move)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])
  return (
    <div ref={ref} className="drag-overlay" data-show={over || pinned} aria-hidden="true">
      <span className="cross-x" />
      <span className="cross-y" />
      <span className="cross-ring" />
      <p className="drag-text">{DRAFT_TEXT.dropOverlay}</p>
    </div>
  )
}
