import { useCallback, useEffect, useRef, useState } from 'react'
import { createConverter, type Converter } from './client'
import { ConvertError, type ConvertResult, type ConvertStage, type Preview } from './types'

export type EngineStatus = 'loading' | 'ready' | 'error'

export type JobState =
  | { status: 'waiting' }
  | { status: 'converting'; stage: ConvertStage }
  | { status: 'done'; result: ConvertResult; preview?: Preview }
  | { status: 'failed'; error: ConvertError }

export type Job = { id: string; file: File } & JobState

/** 파일 여러 개를 변환하는 훅. 화면은 이 훅만 쓰면 됩니다. */
export function useConverter() {
  const [engine, setEngine] = useState<EngineStatus>('loading')
  const [jobs, setJobs] = useState<Job[]>([])
  const converter = useRef<Converter | null>(null)
  const aborts = useRef(new Map<string, AbortController>())

  useEffect(() => {
    const c = createConverter()
    const running = aborts.current
    let alive = true
    converter.current = c
    c.preload().then(
      () => alive && setEngine('ready'),
      () => alive && setEngine('error'),
    )
    return () => {
      alive = false
      for (const a of running.values()) a.abort()
      c.dispose()
      converter.current = null
    }
  }, [])

  const addFiles = useCallback((files: Iterable<File>) => {
    for (const file of files) {
      const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
      const abort = new AbortController()
      const update = (state: JobState) =>
        setJobs((list) => list.map((job) => (job.id === id ? { id, file, ...state } : job)))
      aborts.current.set(id, abort)
      setJobs((list) => [...list, { id, file, status: 'waiting' }])
      converter.current
        ?.convert(file, {
          signal: abort.signal,
          onStage: (stage) => update({ status: 'converting', stage }),
          onPreview: (preview) => {
            if (preview.status !== 'loading') aborts.current.delete(id)
            setJobs((list) => list.map((job) => (job.id === id && job.status === 'done' ? { ...job, preview } : job)))
          },
        })
        .then(
          (result) => update({ status: 'done', result, preview: { status: 'loading' } }),
          (e) => {
            aborts.current.delete(id)
            update({ status: 'failed', error: e instanceof ConvertError ? e : new ConvertError('CRASHED', String(e)) })
          },
        )
    }
  }, [])

  /** 목록에서 지웁니다. 변환이나 미리 보기를 만드는 중이면 멈춥니다. */
  const removeJob = useCallback((id: string) => {
    aborts.current.get(id)?.abort()
    setJobs((list) => list.filter((job) => job.id !== id))
  }, [])

  return { engine, jobs, addFiles, removeJob }
}
