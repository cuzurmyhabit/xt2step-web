// 개발 페이지(상태 확인, 시안 A/B)가 같이 쓰는 가짜 데이터. 엔진을 부르지 않는다. 부품 이름은 모두 지어낸 것이다.
import { ConvertError, type ConvertedPart, type ConvertErrorCode, type Job } from '../converter'

const fakeStep = () => new Blob(['ISO-10303-21;\n/* fake */\nEND-ISO-10303-21;\n'], { type: 'application/step' })
export const file = (name: string) => new File(['fake'], name)
export const part = (name: string, faceCount: number, volumeMm3: number, valid = true): ConvertedPart => ({
  name,
  faceCount,
  volumeMm3,
  valid,
})

let seq = 0
export const done = (name: string, parts: ConvertedPart[], elapsedMs = 4200): Job => ({
  id: `job-${++seq}`,
  file: file(name),
  status: 'done',
  result: {
    fileName: name.replace(/\.[^.]+$/, '') + '.step',
    step: fakeStep(),
    valid: parts.every((p) => p.valid),
    parts,
    elapsedMs,
  },
})
const failed = (code: ConvertErrorCode, detail = ''): Job => ({
  id: `job-${++seq}`,
  file: file(`sample-${code.toLowerCase()}.x_t`),
  status: 'failed',
  error: new ConvertError(code, detail),
})

const ERROR_CASES: [ConvertErrorCode, string][] = [
  ['NOT_X_T', 'no PARASOLID header found'],
  ['BINARY', 'file starts with PS binary marker'],
  ['DAMAGED', 'unexpected end of section at line 812'],
  ['UNSUPPORTED', 'unsupported surface type: SWEPT_SURF (node 1204)'],
  ['CRASHED', 'worker terminated: out of memory'],
  ['ENGINE_LOAD', 'failed to fetch engine/pyodide.asm.wasm'],
  ['CANCELLED', ''],
]

export const FILE_STATES: Job[] = [
  { id: 'w', file: file('sample-assembly.x_t'), status: 'waiting' },
  { id: 'c1', file: file('sample-assembly.x_t'), status: 'converting', stage: 'reading' },
  { id: 'c2', file: file('sample-assembly.x_t'), status: 'converting', stage: 'building' },
  { id: 'c3', file: file('sample-assembly.x_t'), status: 'converting', stage: 'writing' },
  done('sample-assembly.x_t', [part('Body 1', 6, 1000), part('Body 2', 14, 2513.27)]),
  done('sample-invalid.x_t', [part('Body 1', 6, 1000), part('Body 2', 9, 312.5, false), part('Body 3', 12, 87.1)]),
  ...ERROR_CASES.map(([code, detail]) => failed(code, detail)),
  failed('DAMAGED'), // detail 없는 실패
]

const manyParts = Array.from({ length: 200 }, (_, i) =>
  part(i % 10 === 0 ? 'Body' : `Body ${i + 1}`, (i * 37) % 900, ((i * 7919) % 100000) / 3, i % 45 !== 7),
)

export const EXTREME: Job[] = [
  done(
    '아주아주긴한글파일이름이계속이어지는경우에는줄바꿈이어떻게되는지확인하기위한시험용도면파일이름_최종_진짜최종_수정본_2026년12월10일.x_t',
    [part('한글로 된 아주 긴 부품 이름이 표 칸을 넘치지 않고 잘 줄바꿈되는지 확인하는 이름', 42, 1234.5)],
  ),
  done(
    'Very_Long_English_File_Name_Without_Any_Spaces_That_Should_Wrap_Somewhere_Instead_Of_Overflowing_The_Card_v12_FINAL_FINAL.x_t',
    [part('AnUnbreakableEnglishPartNameWithoutSpacesThatGoesOnAndOnAndOnForeverAndEver', 8, 64)],
  ),
  done('sample-200-parts.x_t', manyParts, 187_400),
  done('sample-duplicate-names.x_t', [part('Body', 6, 1000), part('Body', 6, 1000), part('Body', 6, 1000, false)]),
  done('sample-extreme-values.x_t', [
    part('huge', 123456, 1e9),
    part('tiny', 1, 0.001),
    part('no faces', 0, 0, false),
    part('   ', 6, 1000),
    part('', 6, 1000),
  ]),
  { id: 'long-wait', file: file('M'.repeat(80) + '.x_t'), status: 'waiting' },
  failed('UNSUPPORTED', 'unsupported surface type: ' + 'X'.repeat(300)),
]

export const THIRTY: Job[] = Array.from({ length: 30 }, (_, i): Job => {
  const name = `sample-${String(i + 1).padStart(2, '0')}.x_t`
  if (i === 5) return { ...failed('DAMAGED'), file: file(name) }
  if (i < 12) return done(name, [part('Body 1', 6 + i, 1000 * (i + 1))], 1500 + i * 300)
  if (i === 12) return { id: `t${i}`, file: file(name), status: 'converting', stage: 'building' }
  return { id: `t${i}`, file: file(name), status: 'waiting' }
})

// 변환 중 행의 시작 시각(가짜). building이 가장 오래 걸리는 상황을 흉내 낸다.
const SINCE_OFFSETS: Record<string, number> = { c1: 2, c2: 95, c3: 140, t12: 3605 }
export const makeSince = () => new Map(Object.entries(SINCE_OFFSETS).map(([id, s]) => [id, Date.now() - s * 1000]))

/** 시안에서 공통으로 쓰는 목록: 모든 상태 + 부품 200개 파일 하나. */
export const OPTION_JOBS: Job[] = [...FILE_STATES.slice(0, 6), EXTREME[2], ...FILE_STATES.slice(6)]

let added = 0
/** "파일 추가" 버튼용. 대기 상태로 들어온다. */
export const newWaitingJob = (): Job => ({ id: `added-${++added}`, file: file(`sample-added-${added}.x_t`), status: 'waiting' })
