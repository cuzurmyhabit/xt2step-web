# 함께 작업하기

두 사람이 같은 저장소 `cuzurmyhabit/xt2step-web`에서 브랜치를 나눠 작업합니다. 협업자는 포크 없이 바로 push할 수 있습니다.

| 맡은 곳 | 주로 고치는 폴더 |
|---|---|
| 변환기 | `converter/`, `src/converter/`, `scripts/`, `samples/` |
| 화면 | `src/App.tsx`, `src/components/`, `src/dev/`, `src/messages.ts`, CSS |

서로의 폴더를 고쳐야 하면 먼저 알려 주세요. 특히 `src/converter/types.ts`와 `useConverter()`의 모양이 바뀌면 화면이 깨집니다.

## 처음 한 번

```bash
git clone https://github.com/cuzurmyhabit/xt2step-web.git
cd xt2step-web
yarn install
yarn dev
```

커밋이 내 GitHub 계정으로 표시되도록 이 폴더의 이메일을 설정합니다. 설정하지 않으면 컴퓨터 이름이 공개 기록에 남을 수 있습니다. 주소는 GitHub의 Settings → Emails에 있는 `noreply` 주소를 쓰면 됩니다.

```bash
git config user.email "아이디@users.noreply.github.com"
```

## 매일 하는 순서

1. 시작할 때 최신 코드를 받습니다.

   ```bash
   git switch main && git pull
   ```

2. 할 일마다 브랜치를 만듭니다.

   ```bash
   git switch -c feat/할일이름
   ```

3. 커밋하고 올립니다.

   ```bash
   git push -u origin HEAD
   ```

4. GitHub에서 `main`으로 Pull Request를 만들고, 다른 사람이 한 번 본 뒤 합칩니다.

`main`에 바로 push하지 마세요. 커밋 메시지와 올리기 전 확인 항목은 [FRONTEND.md](FRONTEND.md#커밋-메시지)에 있습니다.

## 상대방 작업을 내 컴퓨터에서 보기

```bash
git fetch
git switch feat/frontend-ui
yarn install
yarn dev
```

## 화면 주소

`yarn dev`를 켠 뒤 엽니다. `?dev=` 페이지는 개발 서버에서만 열립니다.

| 주소 | 화면 | 변환 |
|---|---|---|
| `http://localhost:5173/` | 지금 서비스 화면 | 실제 |
| `/?dev=live-a` | 도면 디자인 | 실제 |
| `/?dev=live-3d` | 3D 디자인 | 실제 |
| `/?dev=option-a` | 도면 디자인 | 가짜 데이터 |
| `/?dev=option-3d` | 3D 디자인 | 가짜 데이터 |
| `/?dev=states` | 모든 상태 모아 보기 | 가짜 데이터 |

## 공유되지 않는 것

`local/` 폴더와 CAD 파일은 git에 올라가지 않습니다. 실제 도면을 막기 위해서입니다. 상대방도 봐야 하는 디자인 문서는 `local/`이 아니라 `docs/`에 두세요.
