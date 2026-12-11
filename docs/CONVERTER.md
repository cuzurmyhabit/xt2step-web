# 변환기 설명과 한계

`converter/`에 있는 파이썬 코드입니다. 같은 코드가 브라우저(Pyodide)와 터미널에서 모두 돌아갑니다.

## 변환 과정

1. **읽기** (`xt_parser.py`): x_t 텍스트를 공개 문서 "Parasolid XT Format Reference"의 규칙대로 읽습니다.
2. **다시 만들기** (`xt2step.py`): 점, 모서리, 면, 솔리드, 어셈블리 순서로 Open CASCADE 형상을 만듭니다.
3. **검사**: 형상을 보정하고 닫힌 솔리드인지 검사한 뒤 부피를 잽니다.
4. **저장**: STEP AP214로 저장합니다. 단위는 mm이고 부품 이름, 면 색상, 부품 위치도 넣습니다.

## 미리 보기

`preview.py`가 변환이 끝난 뒤 화면용 3D 파일(GLB)을 두 개 만듭니다. STEP 파일은 바꾸지 않습니다.

- **바꾸기 전**: x_t에서 읽어 보정까지 마친, STEP으로 쓰기 직전의 모양
- **바꾼 뒤**: 저장된 STEP 파일을 처음부터 다시 읽은 모양

둘을 비교하면 STEP으로 쓰는 과정의 문제를 찾을 수 있습니다. 하지만 x_t도 이 변환기가 읽으므로, **x_t를 잘못 읽었다면 양쪽이 똑같이 틀리게 보입니다.** 그래서 CAD에서 확인하라는 안내는 그대로 필요합니다.

## 정확도

- 평면, 원통, 원뿔, 구, 토러스, B-스플라인, 직선, 원, 타원, 회전면, 돌출면은 원본과 같은 수식으로 옮깁니다.
- 두 면이 만나는 교차 곡선은 근사합니다. 오차 목표는 0.0001 mm 이하입니다.
- 부피는 잘게 나눈 삼각형으로 재서 실제 값과 약 0.1% 이내의 차이가 날 수 있습니다.

## 지원하지 않는 것

- 바이너리 형식(`.x_b`)
- 어셈블리 안에 또 어셈블리가 있는 파일
- 롤링볼 블렌드 곡면(`BLENDED_EDGE`), 오프셋 곡면(`OFFSET_SURF`), 주기형 B-스플라인
- 스케치와 피처 이력 (x_t에도 없는 정보입니다)

## 화면과 주고받는 약속

워커는 `web_api.run(src, dst, on_stage)`를 부르고, 성공하면 `web_api.preview(side, step, dst)`를 두 번 부릅니다. 둘 다 예외를 던지지 않습니다. `run`은 항상 JSON 문자열을, `preview`는 성공하면 빈 문자열을 돌려줍니다. 오류 코드를 추가하거나 바꾸면 `src/converter/types.ts`와 `src/messages.ts`도 함께 고치세요.

## 고친 뒤 확인

```bash
yarn test:converter
```

브라우저와 같은 엔진으로 샘플을 변환하고, 손으로 계산한 부피와 비교합니다.

샘플은 실제 도면이 아니라 `converter/tools/make_samples.py`로 만든 합성 파일입니다. 이 변환기의 시험용이라 다른 CAD에서 열리는지는 보장하지 않습니다.

```bash
python3 converter/tools/make_samples.py
```

## 엔진 버전 올리기

Pyodide와 CAD 엔진 휠은 서로 맞는 버전이어야 합니다.

1. `package.json`의 `pyodide` 버전을 바꾸고 `yarn install`을 실행합니다.
2. PyPI의 [cadquery-ocp-novtk-ocp-wasm](https://pypi.org/project/cadquery-ocp-novtk-ocp-wasm/)에서 그 Pyodide의 파이썬 버전에 맞는 휠을 찾습니다.
3. `src/converter/engine.json`의 `file`, `url`, `sha256`을 바꿉니다.
4. `yarn test:converter`와 브라우저에서 확인합니다.
