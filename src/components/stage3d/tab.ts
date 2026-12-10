// 딴 일 해도 되게: 탭 제목·파비콘에 진행 상황, 탭이 숨겨진 채 끝나면 알림(권한은 첫 파일 넣을 때 한 번만 묻는다).
// 외부 요청 없음: 파비콘은 data: SVG, 알림은 브라우저 로컬 알림.
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import type { Job } from '../../converter'
import { TAB_TEXT } from '../../messages'

export type Theme = 'system' | 'light' | 'dark'

const darkQuery = () => matchMedia('(prefers-color-scheme: dark)')
const subscribeDark = (cb: () => void) => {
  const q = darkQuery()
  q.addEventListener('change', cb)
  return () => q.removeEventListener('change', cb)
}

/** 테마 하나(system/light/dark)를 실제 밝은/어두운 값으로. system이면 OS 설정을 따라간다. */
export function useResolvedTheme(theme: Theme): 'light' | 'dark' {
  const systemDark = useSyncExternalStore(subscribeDark, () => darkQuery().matches, () => false)
  return theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
}

const DOT_ICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0d0e10"/><path d="M7 8l9 9M16 8l-9 9" stroke="#f3f3f1" stroke-width="3"/><circle cx="23" cy="23" r="7" fill="#f2600f"/></svg>',
  )

let asked = false

export function useTabStatus(jobs: Job[]) {
  const original = useRef<{ title: string; icon: string | null } | null>(null)
  const prev = useRef(new Map<string, Job['status']>())

  useEffect(() => {
    const link = iconLink()
    if (!original.current) original.current = { title: document.title, icon: link.getAttribute('href') }
    const total = jobs.length
    const finished = jobs.filter((j) => j.status === 'done' || j.status === 'failed').length
    const active = jobs.some((j) => j.status === 'converting' || j.status === 'waiting')
    if (active) {
      document.title = TAB_TEXT.converting(Math.min(finished + 1, total), total)
      link.setAttribute('href', DOT_ICON)
    } else if (finished > 0) {
      document.title = TAB_TEXT.done
      link.setAttribute('href', original.current.icon ?? 'data:,')
    } else {
      document.title = original.current.title
      link.setAttribute('href', original.current.icon ?? 'data:,')
    }

    // 탭이 숨겨진 채 파일이 끝나면 알림 한 번
    const ended = jobs.filter((j) => (j.status === 'done' || j.status === 'failed') && prev.current.get(j.id) === 'converting')
    if (ended.length && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(TAB_TEXT.notifyTitle, { body: TAB_TEXT.notifyBody(finished, total, !active), tag: 'xt2step' })
      } catch {
        // 알림을 못 띄워도 변환은 그대로 정상
      }
    }
    prev.current = new Map(jobs.map((j) => [j.id, j.status]))
  }, [jobs])

  useEffect(
    () => () => {
      if (!original.current) return
      document.title = original.current.title
      iconLink().setAttribute('href', original.current.icon ?? 'data:,')
    },
    [],
  )

  /** 첫 파일을 넣을 때 한 번만 알림 권한을 묻는다. 거절해도 아무 일 없다. */
  const askOnce = useCallback(() => {
    if (asked || !('Notification' in window) || Notification.permission !== 'default') return
    asked = true
    Notification.requestPermission().catch(() => {})
  }, [])
  return { askOnce }
}

function iconLink() {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.append(link)
  }
  return link
}
