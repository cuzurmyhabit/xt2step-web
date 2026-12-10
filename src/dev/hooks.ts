// 시안 페이지용 개발 훅.
import { useEffect, useState } from 'react'
import type { EngineStatus, Job } from '../converter'
import { done, makeSince, newWaitingJob, part } from './fake'

export type Theme = 'system' | 'light' | 'dark'

export function useDevControls() {
  const [engine, setEngine] = useState<EngineStatus>('loading')
  const [theme, setTheme] = useState<Theme>('system')
  useEffect(() => {
    document.documentElement.style.colorScheme = theme === 'system' ? '' : theme
  }, [theme])
  return { engine, setEngine, theme, setTheme }
}

/** 시안용 가짜 목록. 추가/지우기/한 단계 진행으로 움직임을 확인한다. */
export function useFakeJobs(initial: Job[]) {
  const [jobs, setJobs] = useState(initial)
  const [since] = useState(makeSince)
  const add = (n = 1) => setJobs((list) => [...list, ...Array.from({ length: n }, newWaitingJob)])
  const remove = (id: string) => setJobs((list) => list.filter((j) => j.id !== id))
  const reset = () => setJobs(initial)
  const clear = () => setJobs([])
  const advance = () =>
    setJobs((list) => {
      const i = list.findIndex((j) => j.status === 'converting')
      const k = i >= 0 ? i : list.findIndex((j) => j.status === 'waiting')
      if (k < 0) return list
      const j = list[k]
      const next: Job =
        j.status === 'waiting'
          ? { ...j, status: 'converting', stage: 'reading' }
          : j.status === 'converting' && j.stage !== 'writing'
            ? { ...j, status: 'converting', stage: j.stage === 'reading' ? 'building' : 'writing' }
            : { ...done(j.file.name, SAMPLE_PARTS, 6300), id: j.id }
      return list.map((x, n) => (n === k ? next : x))
    })
  return { jobs, since, add, remove, reset, clear, advance }
}

const SAMPLE_PARTS = [part('Body 1', 6, 1000), part('Body 2', 14, 2513.27), part('Body 3', 22, 640.5), part('Body 4', 9, 88.2)]
