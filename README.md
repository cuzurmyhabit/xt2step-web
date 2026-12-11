# xt2step-web

Parasolid **x_t 파일을 STEP으로 바꿔 주는 웹 서비스**입니다.
파이썬이나 CAD 없이, 브라우저에 파일을 끌어다 놓으면 STEP 파일을 받을 수 있습니다.

**도면은 서버로 올라가지 않습니다.** 변환 엔진이 브라우저 안에서 돌아가서 백엔드가 필요 없습니다.

## 바로 시작하기

Node.js 20.19 이상 또는 22.12 이상과 Yarn 1.x(`npm install -g yarn`)가 필요합니다. 파이썬은 없어도 됩니다.

```bash
yarn install
yarn dev
```

처음 실행할 때 변환 엔진(약 23MB)을 한 번 내려받습니다. 화면이 뜨면 [`samples/`](samples)의 파일을 끌어다 놓아 보세요.

| 샘플 | 나와야 하는 결과 |
|---|---|
| `sample-assembly.x_t` | 성공. 부품 2개(BLOCK, PIN) |
| `sample-rounded.x_t` | 성공. 구버전 형식, 모서리 하나를 둥글린 블록 |
| `sample-unsupported.x_t` | 지원하지 않는 형상 오류 |
| `sample-damaged.x_t` | 손상된 파일 오류 |

## 프론트엔드를 맡으셨다면

1. [docs/SERVICE.md](docs/SERVICE.md)에서 무엇을 만드는 서비스인지 확인하세요.
2. [docs/FRONTEND.md](docs/FRONTEND.md)에서 변환 훅 사용법과 화면 요구사항을 확인하세요.
3. 서비스 화면은 [`src/components/stage3d/`](src/components/stage3d)에 있습니다. [`src/App.tsx`](src/App.tsx)가 변환 훅과 이어 줍니다.

변환 기능은 훅 하나로 쓸 수 있습니다.

```tsx
const { engine, jobs, addFiles, removeJob } = useConverter()
```

## 명령어

| 명령 | 하는 일 |
|---|---|
| `yarn dev` | 개발 서버 실행 |
| `yarn build` | 타입 검사 후 `dist/`에 빌드 |
| `yarn preview` | 빌드 결과 확인 |
| `yarn lint` / `yarn typecheck` | 코드 검사 / 타입 검사 |
| `yarn test:converter` | 샘플을 실제로 변환해 정답과 비교 |
| `yarn engine` | 변환 엔진 준비 (`dev`, `build`가 자동 실행) |

## 폴더 구조

```text
src/
  App.tsx                변환 훅과 서비스 화면 연결
  components/stage3d/    서비스 화면 (3D 디자인)
  components/workspace/  쓰지 않는 도면 디자인 (개발 페이지에서만 보임)
  dev/                   개발용 확인 페이지
  messages.ts            진행 단계와 오류 문구
  converter/             변환 기능. index.ts에서만 import 하세요
    useConverter.ts        React 훅
    client.ts              워커 관리, 대기열, 취소
    converter.worker.ts    브라우저 안에서 변환 엔진 실행
    types.ts               결과와 오류 타입
    engine.json            엔진 버전과 해시
converter/               파이썬 변환기 (브라우저 안에서 실행됨)
  web_api.py               워커가 부르는 입구
  xt_parser.py             x_t 읽기
  xt2step.py               형상을 다시 만들어 STEP으로 저장
  tools/make_samples.py    샘플 생성
samples/                 개발용 샘플 x_t
scripts/                 엔진 준비, 변환기 시험
docs/                    문서
public/engine/           자동 생성 (git에 올리지 않음)
```

## 기술 스택

React 19, TypeScript, Vite 8, Yarn 1, three.js.
변환은 [Pyodide](https://pyodide.org)(브라우저용 파이썬)와 [OCP.wasm](https://github.com/yeicor/OCP.wasm)(CAD 엔진 Open CASCADE의 브라우저용 빌드)으로 합니다.

## 배포

`yarn build`로 만든 `dist/`를 정적 호스팅에 올리면 됩니다. 하위 경로에 올려도 동작합니다.
호스팅 조건은 [docs/FRONTEND.md](docs/FRONTEND.md#배포할-때)를 보세요.

## 꼭 지켜 주세요

- **실제 도면을 커밋하지 마세요.** 이 저장소는 공개되어 있습니다. `.gitignore`가 CAD 파일과 `local/` 폴더를 막아 두지만, `git add -f`나 GitHub 웹에서 올리는 파일은 막지 못합니다. 실제 도면으로 시험할 때는 `local` 폴더를 만들어 넣으세요.
- 도면 화면 캡처, 부품 이름, 비밀번호나 API 키도 커밋과 이슈에 올리지 마세요.
- 도면을 외부로 보내는 코드를 넣지 마세요. 오류 수집 도구에 파일 이름이나 내용이 들어가는 것도 포함됩니다.

## 문서

- [함께 작업하기](docs/COLLABORATION.md)
- [서비스 소개와 요구사항](docs/SERVICE.md)
- [프론트엔드 가이드](docs/FRONTEND.md)
- [변환기 설명과 한계](docs/CONVERTER.md)
- [터미널에서 변환하기](docs/CLI.md)

## 라이선스

이 저장소의 라이선스는 아직 정하지 않았습니다. 사용하는 오픈소스는 각자의 라이선스를 따릅니다: Pyodide(MPL-2.0), OCP.wasm(MIT), Open CASCADE Technology(LGPL-2.1, 예외 조항 포함).
