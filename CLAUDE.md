# xt2step-web

x_t(Parasolid 텍스트)를 브라우저 안에서 STEP으로 변환하는 웹 서비스. React 19, TypeScript, Vite 8, Yarn 1. 백엔드 없음.

## 명령

- `yarn dev`: 개발 서버 (엔진 준비 포함)
- `yarn lint && yarn build && yarn test:converter`: 올리기 전 확인

## 먼저 볼 문서

- `docs/COLLABORATION.md`: 브랜치 규칙, 담당 폴더, 개발용 화면 주소
- `docs/FRONTEND.md`: `useConverter()` 사용법, 오류 코드, 커밋 메시지 형식
- `docs/SERVICE.md`: 화면에 꼭 있어야 하는 것
- `docs/CONVERTER.md`: 변환기 동작과 한계

## 지킬 것

- **공개 저장소다.** 실제 도면, 부품 이름, 화면 캡처, 개인 이메일을 커밋하지 않는다. 실제 도면은 `local/`에만 둔다.
- 도면을 외부로 보내는 코드를 넣지 않는다. `src/converter/converter.worker.ts`에서 네트워크를 끄는 부분을 지우지 않는다.
- 화면 코드는 `src/converter/index.ts`에서만 import 한다. `useConverter()`는 화면 하나에서 한 번만 부른다.
- 오류 코드를 바꾸면 `converter/web_api.py`, `src/converter/types.ts`, `src/messages.ts`를 함께 고친다.
- 화면 문구는 한국어로 `src/messages.ts`에 둔다. 개발자가 아닌 사람이 읽는다.
- 커밋은 `feat: 영어 소문자 설명` 형식. `main`에 바로 push하지 않고 Pull Request로 합친다.
