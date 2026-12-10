// 변환은 모두 이 워커(사용자 브라우저) 안에서 실행됩니다. 도면을 서버로 보내지 않습니다.
import type { PyodideInterface } from 'pyodide'
import engine from './engine.json'
import type { ConvertedPart, ConvertErrorCode, ConvertStage, WorkerRequest, WorkerResponse } from './types'

type Run = (src: string, dst: string, onStage: (stage: ConvertStage) => void) => string
type RunOutput =
  | { ok: true; valid: boolean; parts: ConvertedPart[] }
  | { ok: false; code: ConvertErrorCode; detail: string }

const post = (message: WorkerResponse, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer })
const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).trim()

let loaded: Promise<{ py: PyodideInterface; run: Run }> | undefined

async function load(engineUrl: string) {
  // 문자열로 감춘 import: Vite가 public 폴더의 파일을 변환하려 들지 않게 합니다.
  const importRaw = new Function('url', 'return import(url)') as (
    url: string,
  ) => Promise<typeof import('pyodide')>
  const { loadPyodide } = await importRaw(engineUrl + 'pyodide.mjs')
  const py = await loadPyodide({ indexURL: engineUrl })
  await py.loadPackage(engineUrl + engine.wheel.file, { messageCallback: () => {} })
  for (const file of engine.pythonFiles) {
    const res = await fetch(engineUrl + file)
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
    py.FS.writeFile(file, await res.text())
  }
  const run = py.runPython("import sys; sys.path.insert(0, '.'); import web_api; web_api.run") as Run
  // 도면을 실수로 전송하는 코드가 들어와도 동작하지 않도록, 준비가 끝나면 네트워크 기능을 끕니다.
  for (const key of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport']) {
    Object.defineProperty(self, key, { value: undefined })
  }
  return { py, run }
}

async function convert(name: string, bytes: ArrayBuffer) {
  if (!loaded) throw new Error('엔진이 준비되지 않았습니다')
  const { py, run } = await loaded
  const src = '/tmp/' + name
  const dst = '/tmp/result.step'
  py.FS.writeFile(src, new Uint8Array(bytes))
  const result = JSON.parse(run(src, dst, (stage) => post({ type: 'stage', stage }))) as RunOutput
  if (!result.ok) {
    post({ type: 'failed', code: result.code, detail: result.detail })
    return
  }
  const step = py.FS.readFile(dst) as Uint8Array<ArrayBuffer>
  post({ type: 'done', valid: result.valid, parts: result.parts, bytes: step.buffer }, [step.buffer])
}

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'init') {
    loaded = load(data.engineUrl)
    loaded.then(
      () => post({ type: 'ready' }),
      (e) => post({ type: 'loadError', detail: textOf(e) }),
    )
  } else {
    convert(data.name, data.bytes).catch((e) => post({ type: 'failed', code: 'CRASHED', detail: textOf(e) }))
  }
}
