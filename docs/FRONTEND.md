# 프론트엔드 가이드

## 스펙

| 항목 | 선택 |
|---|---|
| 프레임워크 | React 19 |
| 언어 | TypeScript 7 (strict) |
| 빌드 | Vite 8 |
| 패키지 매니저 | Yarn 1.22 (`npm install` 대신 `yarn`만 써 주세요) |
| Node.js | 20.19 이상 또는 22.12 이상 |
| 검사 | oxlint |
| 스타일 | 일반 CSS. Tailwind 등을 넣어도 됩니다 |
| 백엔드 | 없음 |

## 어디를 고치나

| 파일 | 고쳐도 되나 |
|---|---|
| `src/App.tsx`, `src/components/stage3d/`(서비스 화면), `src/index.css`, 새 컴포넌트 | 자유롭게 |
| `src/messages.ts` | 문구를 자유롭게 |
| `src/converter/` | 화면 작업에는 고칠 필요가 없습니다 |
| `converter/*.py` | 변환기를 고칠 때만. [CONVERTER.md](CONVERTER.md) 참고 |

화면 코드에서는 `./converter`(`src/converter/index.ts`)만 import 하세요.

## 변환 훅

```tsx
import { downloadStep, useConverter } from './converter'

function Example() {
  const { engine, jobs, addFiles, removeJob } = useConverter()

  return (
    <>
      <input type="file" accept=".x_t" multiple onChange={(e) => addFiles([...(e.target.files ?? [])])} />
      {jobs.map((job) => (
        <div key={job.id}>
          {job.file.name}
          {job.status === 'done' && <button onClick={() => downloadStep(job.result)}>STEP 저장</button>}
          <button onClick={() => removeJob(job.id)}>지우기</button>
        </div>
      ))}
    </>
  )
}
```

| 값 | 설명 |
|---|---|
| `engine` | `'loading'`, `'ready'`, `'error'`. 처음 엔진을 불러오는 상태입니다 |
| `jobs` | 넣은 파일 목록. 넣은 순서대로입니다 |
| `addFiles(files)` | 변환 목록에 추가합니다. `loading`일 때 불러도 됩니다 |
| `removeJob(id)` | 목록에서 지웁니다. 변환 중이면 취소합니다 |

**`useConverter()`는 앱에서 한 번만 부르세요.** 부를 때마다 엔진이 따로 떠서 메모리를 많이 씁니다. 여러 컴포넌트에서 필요하면 props나 Context로 넘기세요.

### job의 상태

`job.status`로 나누면 TypeScript가 나머지 필드를 알아서 좁혀 줍니다.

| `status` | 함께 오는 값 | 화면 |
|---|---|---|
| `'waiting'` | 없음 | 대기 중 |
| `'converting'` | `stage`: `'reading'` → `'building'` → `'writing'` | 진행 중. 시간은 대부분 `building`에서 걸립니다 |
| `'done'` | `result`, `preview` | 결과와 저장 버튼, 미리 보기 |
| `'failed'` | `error` | 실패 이유 |

진행률(%)은 엔진이 알려 주지 않습니다. 가짜 진행률 막대 대신 단계나 걸린 시간을 보여 주세요.

### result

```ts
interface ConvertResult {
  fileName: string     // 저장할 이름 (예: 부품.step)
  step: Blob
  valid: boolean       // false면 경고를 꼭 보여 주세요
  parts: { name: string; faceCount: number; valid: boolean; volumeMm3: number }[]
  elapsedMs: number
}
```

- `valid: false`여도 STEP은 만들어집니다. 저장은 할 수 있게 두되 "CAD에서 꼭 확인하세요"라고 알려 주세요.
- 부품 이름은 x_t에 적힌 그대로라 길거나 중복될 수 있습니다. React `key`로 쓰지 마세요.

### preview

변환이 끝난 **뒤에** 뒤에서 만들어 하나씩 채웁니다. 저장 버튼은 기다리지 말고 바로 보여 주세요.

```ts
interface Preview {
  status: 'loading' | 'ready' | 'failed'
  before?: ArrayBuffer   // 바꾸기 전: x_t에서 읽은 모양 (GLB)
  after?: ArrayBuffer    // 바꾼 뒤: 저장될 STEP을 다시 읽은 모양 (GLB)
}
```

- `before`가 먼저, `after`가 나중에 옵니다. `failed`여도 STEP은 저장할 수 있습니다.
- 화면에는 `src/components/stage3d/FilePreview.tsx`가 나란히 그립니다. 개발 페이지의 가짜 데이터에는 미리 보기가 없습니다.

### error

`error.code`로 문구를 고르세요. 기본 문구는 `src/messages.ts`에 있습니다. `error.detail`은 개발자용 영어 설명이라 작게 보여 주거나 숨기면 됩니다.

| code | 뜻 | 확인 방법 |
|---|---|---|
| `NOT_X_T` | x_t 파일이 아님 | 아무 txt 파일 |
| `BINARY` | 바이너리 x_b | 확장자를 `.x_b`로 바꾼 파일 |
| `DAMAGED` | 손상되거나 처리하지 못하는 구조 | `samples/sample-damaged.x_t` |
| `UNSUPPORTED` | 지원하지 않는 형상 | `samples/sample-unsupported.x_t` |
| `CRASHED` | 엔진이 멈춤 | 매우 큰 파일 |
| `ENGINE_LOAD` | 엔진을 못 불러옴 | 개발자 도구에서 오프라인으로 바꾸고 새로고침 |
| `CANCELLED` | 취소됨 | 목록에서도 지워져 보통은 안 보입니다 |

훅 없이 쓰고 싶으면 `createConverter()`의 `convert(file, { onStage, onPreview, signal })`을 쓰세요. 실패하면 `ConvertError`를 던집니다.

## 내부 동작

```text
화면 ─ useConverter ─ client.ts ─(postMessage)─ converter.worker.ts ─ Pyodide ─ web_api.py ─ xt2step.py
```

- 변환은 웹 워커에서 돌아 화면이 멈추지 않습니다.
- 파일 하나가 끝날 때마다 워커를 새로 띄웁니다. 웹어셈블리 메모리는 한 번 늘면 줄지 않기 때문입니다.
- 끝난 워커는 미리 보기를 만든 다음 종료합니다. 그동안 다음 파일은 새 워커가 변환합니다.
- 도면을 서버로 보내는 코드는 없습니다. 실수로 들어가는 것도 막으려고, 워커는 준비가 끝나면 `fetch`, `XMLHttpRequest`, `WebSocket` 등을 끕니다. 이 부분은 지우지 마세요.
- `converter/*.py`를 고쳤으면 `yarn engine`을 실행하고 새로고침하세요.

## 배포할 때

`yarn build` 결과인 `dist/`(약 35MB)를 정적 호스팅에 올리면 됩니다.

- 파일 하나가 최대 약 23MB입니다. 호스팅의 파일 크기 제한을 확인하세요.
- `file://`로 직접 열면 동작하지 않습니다. `yarn preview`나 웹 서버를 쓰세요.
- `.mjs`는 `text/javascript`, `.wasm`은 `application/wasm`으로 내려 줘야 합니다. 대부분의 호스팅은 기본값이 맞습니다.
- 보안 헤더(CSP)를 쓴다면 `script-src`에 `'self' 'unsafe-eval'`, `worker-src`와 `connect-src`에 `'self'`가 필요합니다.
- 사내 전용이라면 접근 제한은 호스팅이나 사내망에서 걸어야 합니다. 이 앱에는 로그인이 없습니다.

## 커밋 메시지

`타입: 설명` 형식으로, 설명은 영어 소문자로 시작하는 짧은 명령형으로 씁니다.

```text
feat: add drag and drop upload area
fix: keep long part names inside the card
```

| 타입 | 쓰는 때 |
|---|---|
| `feat` | 기능 추가 |
| `fix` | 버그 수정 |
| `style` | 화면 스타일, 코드 모양 |
| `refactor` | 동작이 같은 코드 정리 |
| `docs` | 문서 |
| `test` | 테스트 |
| `chore` | 설정, 패키지 |

## 올리기 전 확인

```bash
yarn lint && yarn build && yarn test:converter
```

- [ ] 샘플 4개가 [개발 안내](DEVELOPMENT.md#바로-시작하기)의 표대로 나오는지
- [ ] Chrome, Edge, Safari에서 변환되는지
- [ ] 키보드만으로 파일 선택과 저장이 되는지
- [ ] 밝은 화면과 어두운 화면, 좁은 창에서 글자가 잘리지 않는지
- [ ] 실제 도면이 커밋에 들어가지 않았는지
