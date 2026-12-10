// 브라우저에서 돌아갈 변환 엔진을 public/engine에 준비합니다. yarn dev / yarn build가 자동으로 실행합니다.
//   Pyodide      : node_modules에서 복사
//   CAD 엔진(휠) : PyPI에서 한 번만 내려받고 해시를 확인
//   변환 코드    : converter/*.py를 매번 복사
import { createHash } from 'node:crypto'
import { access, copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public/engine')
const engine = JSON.parse(await readFile(join(root, 'src/converter/engine.json'), 'utf8'))
const sha256 = (b) => createHash('sha256').update(b).digest('hex')

await mkdir(out, { recursive: true })
for (const f of engine.pyodideFiles) await copyFile(join(root, 'node_modules/pyodide', f), join(out, f))
for (const f of engine.pythonFiles) await copyFile(join(root, 'converter', f), join(out, f))

const wheel = join(out, engine.wheel.file)
const cached = await access(wheel).then(() => readFile(wheel), () => null)
if (!cached || sha256(cached) !== engine.wheel.sha256) {
  console.log('CAD 엔진을 내려받습니다 (약 23MB, 처음 한 번만)...')
  const res = await fetch(engine.wheel.url)
  if (!res.ok) throw new Error(`내려받기 실패: HTTP ${res.status} ${engine.wheel.url}`)
  const body = Buffer.from(await res.arrayBuffer())
  if (sha256(body) !== engine.wheel.sha256) throw new Error('내려받은 파일의 해시가 다릅니다. 다시 실행해 보세요.')
  await writeFile(wheel + '.tmp', body)
  await rename(wheel + '.tmp', wheel)
}
console.log('변환 엔진 준비 완료')
