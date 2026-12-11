# 개발 안내

서비스 소개는 [README](../README.md)에 있습니다.

## 바로 시작하기

Node.js 20.19 이상 또는 22.12 이상과 Yarn 1.x(`npm install -g yarn`)가 필요합니다. 파이썬은 없어도 됩니다.

```bash
yarn install
yarn dev
```

처음 실행할 때 변환 엔진(약 23MB)을 한 번 내려받습니다. 화면이 뜨면 [`samples/`](../samples)의 파일을 끌어다 놓아 보세요.

| 샘플 | 나와야 하는 결과 |
|---|---|
| `sample-assembly.x_t` | 성공. 부품 2개(BLOCK, PIN) |
| `sample-rounded.x_t` | 성공. 구버전 형식, 모서리 하나를 둥글린 블록 |
| `sample-unsupported.x_t` | 지원하지 않는 형상 오류 |
| `sample-damaged.x_t` | 손상된 파일 오류 |

## 프론트엔드를 맡으셨다면

1. [docs/SERVICE.md](SERVICE.md)에서 무엇을 만드는 서비스인지 확인하세요.
2. [docs/FRONTEND.md](FRONTEND.md)에서 변환 훅 사용법과 화면 요구사항을 확인하세요.
3. 서비스 화면은 [`src/components/stage3d/`](../src/components/stage3d)에 있습니다. [`src/App.tsx`](../src/App.tsx)가 변환 훅과 이어 줍니다.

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

## 배포

서비스 주소는 <https://xt2step.pages.dev/>입니다(Cloudflare Pages 프로젝트 `xt2step`). 아직 자동 배포가 아니라서, 올릴 때는 `main`에서 아래를 실행합니다. Cloudflare 로그인이 필요합니다.

```sh
yarn lint && yarn build && yarn test:converter
npx wrangler pages deploy dist --project-name xt2step --branch main
```

Cloudflare Pages는 파일 하나가 25MiB를 넘으면 올라가지 않습니다. 지금 가장 큰 파일은 CAD 엔진(21.7MiB)입니다.

예전 주소 <https://cuzurmyhabit.github.io/xt2step-web/>(GitHub Pages)도 아직 켜져 있습니다. `main`에 합쳐지면 [`deploy.yml`](../.github/workflows/deploy.yml)이 검사, 빌드, 변환기 시험을 하고 모두 통과하면 예전 주소에만 자동으로 배포합니다. Pull Request에서는 검사만 합니다. 진행 상태는 저장소의 Actions 탭에서 봅니다.

- **되돌리기**: 문제가 된 Pull Request를 GitHub에서 Revert 하고 합친 뒤 다시 배포합니다. 급하면 Cloudflare 화면의 Deployments에서 이전 배포를 골라 Rollback 합니다.
- **주소 바꾸기**: `index.html`의 `canonical`, `og:url`, `og:image`, `twitter:image`와 README의 링크를 함께 고칩니다.
- **라이브러리를 추가하거나 올렸을 때**: `public/licenses.txt`의 이름, 버전, 라이선스를 함께 고칩니다.

다른 곳에 올리려면 `yarn build`로 만든 `dist/`를 정적 호스팅에 올리면 됩니다. 하위 경로에 올려도 동작합니다.
호스팅 조건은 [docs/FRONTEND.md](FRONTEND.md#배포할-때)를 보세요.

## 꼭 지켜 주세요

- **실제 도면을 커밋하지 마세요.** 이 저장소는 공개되어 있습니다. `.gitignore`가 CAD 파일과 `local/` 폴더를 막아 두지만, `git add -f`나 GitHub 웹에서 올리는 파일은 막지 못합니다. 실제 도면으로 시험할 때는 `local` 폴더를 만들어 넣으세요.
- 실제 도면의 화면 캡처, 부품 이름, 비밀번호나 API 키도 커밋과 이슈에 올리지 마세요. 문서에 넣을 캡처는 `samples/`의 파일이나 누구나 쓸 수 있게 공개된 모델로 찍으세요.
- 도면을 외부로 보내는 코드를 넣지 마세요. 오류 수집 도구에 파일 이름이나 내용이 들어가는 것도 포함됩니다.
