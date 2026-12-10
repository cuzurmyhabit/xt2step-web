import {
  ConvertError,
  type ConvertResult,
  type ConvertStage,
  type WorkerRequest,
  type WorkerResponse,
} from './types'

export interface ConvertOptions {
  onStage?: (stage: ConvertStage) => void
  signal?: AbortSignal
}

export interface Converter {
  /** 엔진을 미리 불러옵니다. 부르지 않아도 convert()가 알아서 불러옵니다. */
  preload(): Promise<void>
  /** 파일 하나를 변환합니다. 여러 번 부르면 한 개씩 차례로 처리합니다. 실패하면 ConvertError를 던집니다. */
  convert(file: File, options?: ConvertOptions): Promise<ConvertResult>
  dispose(): void
}

interface Engine {
  worker: Worker
  ready: Promise<void>
}

function startEngine(): Engine {
  const worker = new Worker(new URL('./converter.worker.ts', import.meta.url), { type: 'module' })
  const ready = new Promise<void>((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'ready') resolve()
      if (data.type === 'loadError') reject(new ConvertError('ENGINE_LOAD', data.detail))
    })
    worker.addEventListener('error', (e) => reject(new ConvertError('ENGINE_LOAD', e.message)))
  })
  ready.catch(() => {}) // 아무도 기다리지 않을 때 콘솔에 '처리되지 않은 오류'가 뜨지 않게 합니다.
  const engineUrl = new URL(import.meta.env.BASE_URL + 'engine/', document.baseURI).href
  worker.postMessage({ type: 'init', engineUrl } satisfies WorkerRequest)
  return { worker, ready }
}

const stepName = (name: string) => name.normalize('NFC').replace(/\.[^.]+$/, '') + '.step'

export function createConverter(): Converter {
  let engine: Engine | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let disposed = false

  const getEngine = () => (engine ??= startEngine())
  // 변환이 끝날 때마다 워커를 새로 띄웁니다. 웹어셈블리 메모리는 한 번 늘면 줄지 않기 때문입니다.
  const recycle = () => {
    engine?.worker.terminate()
    engine = null
  }

  async function run(file: File, { onStage, signal }: ConvertOptions): Promise<ConvertResult> {
    const stopIfAborted = () => {
      if (disposed || signal?.aborted) throw new ConvertError('CANCELLED')
    }
    stopIfAborted()
    if (/\.x_b$/i.test(file.name)) throw new ConvertError('BINARY')
    if (!/\.(x_t|xmt_txt)$/i.test(file.name)) throw new ConvertError('NOT_X_T')

    const bytes = await file.arrayBuffer().catch((e) => {
      throw new ConvertError('DAMAGED', String(e))
    })
    const current = getEngine()
    try {
      return await new Promise<ConvertResult>((resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new ConvertError('CANCELLED')), { once: true })
        current.ready.then(() => {
          stopIfAborted()
          const startedAt = performance.now()
          current.worker.addEventListener('error', (e) => reject(new ConvertError('CRASHED', e.message)))
          current.worker.addEventListener('message', ({ data }: MessageEvent<WorkerResponse>) => {
            if (data.type === 'stage') onStage?.(data.stage)
            if (data.type === 'failed') reject(new ConvertError(data.code, data.detail))
            if (data.type === 'done') {
              resolve({
                fileName: stepName(file.name),
                step: new Blob([data.bytes], { type: 'model/step' }),
                valid: data.valid,
                parts: data.parts,
                elapsedMs: performance.now() - startedAt,
              })
            }
          })
          // 파일 이름은 STEP 안의 어셈블리 이름이 됩니다.
          const name = file.name.normalize('NFC').replace(/[/\\]/g, '_')
          current.worker.postMessage({ type: 'convert', name, bytes } satisfies WorkerRequest, [bytes])
        }).catch(reject)
      })
    } finally {
      recycle()
      if (!disposed) getEngine() // 다음 파일을 위해 미리 준비
    }
  }

  return {
    preload: () => getEngine().ready,
    convert(file, options = {}) {
      const result = queue.then(() => run(file, options))
      queue = result.catch(() => {})
      return result
    },
    dispose() {
      disposed = true
      recycle()
    },
  }
}
