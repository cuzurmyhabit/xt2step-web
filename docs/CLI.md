# 터미널에서 x_t를 STEP으로 변환하기

웹 화면 없이 변환하는 방법입니다. 파이썬을 관리해 주는 `uv`가 필요합니다.

변환은 모두 내 컴퓨터 안에서 하고, 도면 파일은 외부로 올라가지 않습니다. 명령은 Mac 기준입니다.
인터넷은 처음 실행할 때 필요한 프로그램을 내려받는 데만 씁니다.

## 1. 저장소 폴더로 이동

```bash
cd xt2step-web
```

`xt2step.py`와 `xt_parser.py`는 항상 같은 폴더에 있어야 합니다.

## 2-1. 파일 하나 변환

```bash
uv run --no-project --python 3.12 --with cadquery-ocp python converter/xt2step.py ~/Desktop/부품.x_t
```

- `~/Desktop/부품.x_t` 자리에 변환할 파일의 경로를 넣습니다. Finder에서 파일을 터미널 창으로 끌어다 놓으면 경로가 자동으로 입력됩니다.
- 결과는 원본과 같은 위치에 `부품.step`으로 저장됩니다.
- **같은 이름의 `.step` 파일이 이미 있으면 묻지 않고 덮어씁니다.**

저장할 이름을 직접 정하려면 뒤에 하나 더 적습니다.

```bash
uv run --no-project --python 3.12 --with cadquery-ocp python converter/xt2step.py ~/Desktop/부품.x_t ~/Desktop/결과.step
```

## 2-2. 여러 파일 한꺼번에 변환

저장소 안에 `local` 폴더를 만들고, 변환할 `.x_t` 파일을 모두 넣은 뒤 실행합니다.

```bash
for f in local/*.x_t; do uv run --no-project --python 3.12 --with cadquery-ocp python converter/xt2step.py "$f"; done
```

`local/`은 git에 올라가지 않습니다. 한 파일이 실패해도 나머지는 계속 변환합니다.

## 3. 결과 확인

정상이면 이렇게 나옵니다.

```text
  BLOCK: 7 faces, valid solid=True, volume=11214.927 mm^3
  PIN: 3 faces, valid solid=True, volume=1256.116 mm^3
wrote samples/sample-assembly.step
```

1. 모든 부품이 `valid solid=True`인지 봅니다. `False`여도 파일은 만들어지지만 형상에 문제가 있을 수 있습니다.
2. `wrote ...`가 나왔는지 봅니다. 없으면 변환에 실패한 것입니다.
3. CAD에서 열어 솔리드로 들어오는지 확인합니다. SolidWorks라면 **가져오기 진단**을 실행하고, 질량 특성의 부피를 위의 `volume` 값과 비교합니다.

실제 도면으로 검증한 것은 아직 하나뿐입니다. 가공이나 협력사 전달 전에 3번 확인을 꼭 해 주세요.

## 오류가 날 때

| 메시지 | 뜻과 해결 방법 |
|---|---|
| `파일을 열 수 없습니다` | 경로가 틀렸습니다. 파일을 터미널로 끌어다 놓아 보세요. |
| `텍스트 형식 Parasolid(.x_t) 파일이 아닙니다` | `.x_b`(바이너리) 등 다른 형식입니다. 보낸 쪽에 `.x_t`나 STEP으로 다시 요청하세요. |
| `파일이 손상됐거나 아직 처리하지 못하는 구조입니다` | 파일을 다시 받아 보세요. 그래도 같으면 지원하지 않는 형상일 수 있습니다. |
| `... not supported` | 아직 지원하지 않는 형상이 들어 있습니다. 맨 아래 링크를 보세요. |
| `command not found: uv` | `brew install uv`로 설치합니다. |

지원하지 않는 형상 목록은 [CONVERTER.md](CONVERTER.md#지원하지-않는-것)에 있습니다.
