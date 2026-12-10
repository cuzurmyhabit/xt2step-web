// 브라우저와 같은 엔진으로 샘플을 변환해 정답과 비교합니다.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const engine = JSON.parse(await readFile(join(root, 'src/converter/engine.json'), 'utf8'))
const py = await loadPyodide()
await py.loadPackage(join(root, 'public/engine', engine.wheel.file), { messageCallback: () => {} })
for (const f of engine.pythonFiles) py.FS.writeFile(f, await readFile(join(root, 'converter', f)))
const run = py.runPython("import sys; sys.path.insert(0, '.'); import web_api; web_api.run")

async function convert(name) {
  py.FS.writeFile('/tmp/' + name, await readFile(join(root, 'samples', name)))
  const stages = []
  return { ...JSON.parse(run('/tmp/' + name, '/tmp/out.step', (s) => void stages.push(s))), stages }
}

const good = await convert('sample-assembly.x_t')
assert.equal(good.ok, true, JSON.stringify(good))
assert.equal(good.valid, true)
assert.deepEqual(good.stages, ['reading', 'building', 'writing'])
const expected = { BLOCK: [7, 40 * 30 * 10 - Math.PI * 25 * 10], PIN: [3, Math.PI * 16 * 25] }
assert.deepEqual(good.parts.map((p) => p.name), Object.keys(expected))
for (const p of good.parts) {
  const [faces, volume] = expected[p.name]
  assert.equal(p.faceCount, faces)
  assert.ok(Math.abs(p.volumeMm3 - volume) < volume * 0.001, `${p.name}: ${p.volumeMm3} != ${volume}`)
}
const step = py.FS.readFile('/tmp/out.step', { encoding: 'utf8' })
assert.ok(step.startsWith('ISO-10303-21;') && step.includes('AUTOMOTIVE_DESIGN'))

assert.equal((await convert('sample-unsupported.x_t')).code, 'UNSUPPORTED')
assert.equal((await convert('sample-damaged.x_t')).code, 'DAMAGED')
console.log('변환기 시험 통과: 정상 파일 1개(부품 2개), 오류 파일 2개')
