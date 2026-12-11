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
const preview = py.runPython('web_api.preview')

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

// 미리 보기: 쓰기 직전 모양과 다시 읽은 STEP이 같은 크기여야 합니다.
function previewBox(side) {
  assert.equal(preview(side, '/tmp/out.step', '/tmp/out.glb'), '')
  const glb = Buffer.from(py.FS.readFile('/tmp/out.glb'))
  assert.equal(glb.toString('latin1', 0, 4), 'glTF')
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  return json.accessors.filter((a) => a.type === 'VEC3' && a.min).map((a) => [...a.min, ...a.max].map((v) => +(v * 1000).toFixed(3) + 0))
}
const before = previewBox('before')
assert.ok(before.length >= 2)
assert.deepEqual(previewBox('after'), before)
assert.equal(py.FS.readFile('/tmp/out.step', { encoding: 'utf8' }), step, '미리 보기가 STEP을 바꾸면 안 됩니다')

// 구버전 형식 + 공을 굴려 둥글린 모서리
const rounded = await convert('sample-rounded.x_t')
assert.equal(rounded.ok, true, JSON.stringify(rounded))
assert.equal(rounded.valid, true)
const [part] = rounded.parts
const roundedVolume = (40 * 30 - (1 - Math.PI / 4) * 6 ** 2) * 10
assert.equal(part.faceCount, 7)
assert.ok(Math.abs(part.volumeMm3 - roundedVolume) < roundedVolume * 0.001, `${part.volumeMm3} != ${roundedVolume}`)

assert.equal((await convert('sample-unsupported.x_t')).code, 'UNSUPPORTED')
assert.equal((await convert('sample-damaged.x_t')).code, 'DAMAGED')
console.log('변환기 시험 통과: 정상 파일 2개(부품 3개), 오류 파일 2개')
