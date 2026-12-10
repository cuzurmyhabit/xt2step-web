import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Job } from '../../converter'

/** 00:01:36 */
export function formatClock(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const rootStyle = () => getComputedStyle(document.documentElement)
export const motion = (name: '--dur-fast' | '--dur-base' | '--dur-slow') => parseFloat(rootStyle().getPropertyValue(name)) || 0
export const easing = (name: '--ease-out' | '--ease-in-out') => rootStyle().getPropertyValue(name).trim() || 'ease-out'

/**
 * 변환 시작 시각. 엔진이 주지 않아서 화면에서 처음 'converting'을 본 시각을 기록한다.
 * 시계는 1초마다 이 값을 읽는다(렌더 중에 Date.now()를 부르지 않으려고 ref + effect).
 */
export function useStartTimes(jobs: Job[], initial?: ReadonlyMap<string, number>) {
  const starts = useRef(new Map(initial ?? []))
  useEffect(() => {
    const ids = new Set(jobs.map((j) => j.id))
    for (const id of starts.current.keys()) if (!ids.has(id)) starts.current.delete(id)
    for (const j of jobs) if (j.status === 'converting' && !starts.current.has(j.id)) starts.current.set(j.id, Date.now())
  }, [jobs])
  return useCallback((id: string) => starts.current.get(id), [])
}

/** 1초마다 갱신되는 경과 초. */
export function useElapsed(id: string, getStart: (id: string) => number | undefined) {
  const read = useCallback(() => {
    const t = getStart(id)
    return t === undefined ? 0 : (Date.now() - t) / 1000
  }, [id, getStart])
  const [sec, setSec] = useState(read)
  useEffect(() => {
    const t = setInterval(() => setSec(read()), 1000)
    return () => clearInterval(t)
  }, [read])
  return sec
}

/**
 * 목록 번호와 시트에 띄울 파일 고르기.
 * - 번호는 넣은 순서로 한 번 정하면 바뀌지 않는다(지워도 다시 쓰지 않음).
 * - 파일을 넣으면 새로 들어온 첫 파일을 고른다.
 * - 사용자가 직접 고르기 전까지는 변환을 시작한 파일을 따라간다. 직접 고르면 고정.
 *   단, 지금 보고 있는 파일이 끝난 결과(완료/실패)면 넘어가지 않는다(저장 버튼을 누르려는 순간 화면이 바뀌지 않게).
 * - 고른 파일이 지워지면 그 자리의 다음(없으면 앞) 파일.
 * jobs가 바뀐 렌더에서 바로 맞춘다(effect 없이).
 */
export function useRegister(jobs: Job[]) {
  const [s, setS] = useState(() => ({
    prev: [] as Job[],
    numbers: new Map<string, number>(),
    next: 1,
    selected: null as string | null,
    pinned: false,
  }))
  let cur = s
  if (s.prev !== jobs) {
    const before = new Map(s.prev.map((j, i) => [j.id, { j, i }]))
    const numbers = new Map(s.numbers)
    let next = s.next
    const added: Job[] = []
    for (const j of jobs) {
      if (!numbers.has(j.id)) numbers.set(j.id, next++)
      if (!before.has(j.id)) added.push(j)
    }
    for (const id of numbers.keys()) if (!jobs.some((j) => j.id === id)) numbers.delete(id)
    let { selected, pinned } = s
    const started = jobs.find((j) => j.status === 'converting' && before.get(j.id)?.j.status !== 'converting' && before.has(j.id))
    if (added.length > 0) {
      selected = added[0].id
      pinned = false
    } else if (!pinned && started && !isResult(jobs.find((j) => j.id === selected))) {
      selected = started.id
    } else if (selected && !jobs.some((j) => j.id === selected)) {
      const i = before.get(selected)?.i ?? 0
      selected = jobs[Math.min(i, jobs.length - 1)]?.id ?? null
    }
    if (jobs.length === 0) {
      selected = null
      pinned = false
    }
    cur = { prev: jobs, numbers, next, selected, pinned }
    setS(cur)
  }
  const select = useCallback((id: string) => setS((x) => ({ ...x, selected: id, pinned: true })), [])
  return { selectedId: cur.selected, numbers: cur.numbers, select }
}

const isResult = (j: Job | undefined) => j?.status === 'done' || j?.status === 'failed'

/** 한 번만 재생할 움직임(도장, 표 행 등장, 빨간 펜). 같은 결과를 다시 그려도 재생하지 않는다. */
export function usePlayOnce(registry: WeakSet<object>, key: object | undefined) {
  const [fresh] = useState(() => key !== undefined && !registry.has(key))
  useEffect(() => {
    if (key) registry.add(key)
  }, [registry, key])
  return fresh
}

/**
 * FLIP: 렌더마다 행의 offsetTop(레이아웃 위치, transform 영향 없음)을 재서
 * 자리가 바뀐 행은 원래 자리에서 미끄러지게, 새 행은 위에서 미끄러져 들어오게 한다.
 */
export function useFlip(onEnter?: (el: HTMLElement) => void) {
  const els = useRef(new Map<string, HTMLElement>())
  const tops = useRef(new Map<string, number>())
  const mounted = useRef(false)
  useLayoutEffect(() => {
    const animate = !reducedMotion()
    const next = new Map<string, number>()
    for (const [id, el] of els.current) {
      const top = el.offsetTop
      const prev = tops.current.get(id)
      next.set(id, top)
      if (!animate) continue
      if (prev === undefined) {
        if (mounted.current) {
          el.animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], {
            duration: motion('--dur-base'),
            easing: easing('--ease-out'),
          })
          onEnter?.(el)
        }
      } else if (prev !== top) {
        el.animate([{ transform: `translateY(${prev - top}px)` }, { transform: 'none' }], {
          duration: motion('--dur-base'),
          easing: easing('--ease-in-out'),
        })
      }
    }
    tops.current = next
    mounted.current = true
  })
  return useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (!el) return
      els.current.set(id, el)
      return () => {
        els.current.delete(id)
      }
    },
    [],
  )
}

/** 첫 방문 등장 연출을 할지. 한 번 보면 localStorage에 남기고, 움직임 줄이기 설정이면 하지 않는다. */
export const INTRO_KEY = 'xt2step.intro.seen'
export function useIntro() {
  const [play] = useState(() => {
    try {
      return !reducedMotion() && localStorage.getItem(INTRO_KEY) === null
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(INTRO_KEY, '1')
    } catch {
      /* 저장 못 해도 연출만 다시 나올 뿐 */
    }
  }, [])
  return play
}
