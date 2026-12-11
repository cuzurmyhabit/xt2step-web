<p align="center"><img src="src/assets/logo/logo.svg" width="96" alt="xt2step 로고"></p>

<h1 align="center">xt2step</h1>

<p align="center"><b>한국어</b> · <a href="README.en.md">English</a></p>

<p align="center"><b><a href="https://cuzurmyhabit.github.io/xt2step-web/">바로 사용하기 →</a></b></p>

**x_t 파일을 STEP으로 바꿔 주는 웹 서비스**입니다. 브라우저에 파일을 끌어다 놓기만 하면 됩니다.

- **설치가 없습니다.** CAD도 파이썬도 필요 없습니다.
- **도면이 밖으로 나가지 않습니다.** 변환은 모두 내 컴퓨터의 브라우저 안에서 하고, 도면을 받는 서버가 없습니다.
- **결과를 바로 확인합니다.** 바꾸기 전과 바꾼 뒤의 3D 모양을 나란히 보여 줍니다.

x_t는 Parasolid 기반 CAD(SolidWorks, NX 등)가 쓰는 3D 형식이고, STEP은 거의 모든 CAD가 여는 공통 형식입니다. 협력사에서 받은 x_t를 열 수 없을 때, CAD가 있는 사람에게 부탁하거나 외부 변환 사이트에 도면을 올리지 않아도 되도록 만들었습니다.

## 화면

### 1. 파일 놓기

x_t 파일을 화면 아무 곳에나 놓습니다. 여러 개를 한꺼번에 넣어도 됩니다.

![첫 화면. 가운데에 3D 기어가 있고, 왼쪽 아래에 파일을 끌어다 놓으라는 안내가 있다](docs/images/start.png)

### 2. 기다리기

한 번에 하나씩 차례로 바꿉니다. 지금 단계(읽기, 만들기·검사, 쓰기)와 걸린 시간이 보이고, 언제든 취소할 수 있습니다.

![변환 중 화면. 입자가 모여 기어가 만들어지고, 아래에 파일 목록과 진행 상태가 있다](docs/images/converting.png)

### 3. 비교하고 저장하기

왼쪽은 x_t, 오른쪽은 저장된 STEP을 다시 열어 그린 모양입니다. 끌어서 돌리고 휠로 확대하면 양쪽이 함께 움직입니다.

![완료 화면. 같은 부품의 x_t 모양과 STEP 모양이 나란히 있고, 저장 버튼이 있다](docs/images/result.png)

<sub>캡처 속 부품은 [NIST Engineering Design Model Repository](https://github.com/usnistgov/engineering-design-models)가 공개한 모델과 이 저장소의 샘플입니다.</sub>

## 어떻게 돌아가나

```mermaid
flowchart TD
    host[("정적 호스팅<br/>프로그램 없음")]
    subgraph browser["내 브라우저"]
        drop["x_t 파일 놓기"] --> queue["대기열<br/>한 번에 하나씩"]
        subgraph worker["Web Worker"]
            read["1. 읽기<br/>x_t 내용 해석"] --> build["2. 만들기·검사<br/>3D 모양 생성"]
            build --> write["3. 쓰기<br/>STEP 파일 생성"]
            write --> glb["4. 미리 보기<br/>화면용 모델 생성"]
        end
        queue --> worker
        write --> save["STEP 저장"]
        glb --> view["x_t와 STEP을<br/>나란히 보기"]
    end
    host -->|"화면과 변환 엔진만 내려받음"| browser
```

1. 페이지를 열면 변환 엔진(약 35MB)을 내려받습니다. 다음부터는 브라우저 캐시를 씁니다.
2. 엔진이 준비되면 변환을 맡은 Web Worker의 네트워크 기능을 끕니다. 도면을 실수로도 보낼 수 없게 하기 위해서입니다.
3. 파이썬 변환기가 x_t를 읽고, CAD 엔진으로 점·모서리·면·솔리드를 다시 만듭니다. 모양이 올바른지 검사한 뒤 STEP으로 씁니다. 부품 이름, 색상, 위치도 옮깁니다.
4. STEP은 바로 저장할 수 있습니다. 그 사이 저장된 STEP을 다시 읽어 미리 보기를 만듭니다.
5. 파일이 끝날 때마다 Worker를 새로 띄워 메모리를 비우고 다음 파일로 넘어갑니다.

## 사용한 기술

| 역할 | 기술 |
|---|---|
| 화면 | React 19, TypeScript, CSS |
| 3D 화면과 미리 보기 | three.js |
| 브라우저에서 파이썬 실행 | [Pyodide](https://pyodide.org) (WebAssembly) |
| CAD 엔진 | [Open CASCADE](https://dev.opencascade.org)의 브라우저용 빌드 [OCP.wasm](https://github.com/yeicor/OCP.wasm) |
| x_t 해석 | 직접 만든 파이썬 파서 (공개 문서 "Parasolid XT Format Reference" 기준) |
| 화면이 멈추지 않게 분리 | Web Worker |
| 빌드와 검사 | Vite 8, Yarn 1, oxlint |

## 지원 범위

- Parasolid V9~V38의 텍스트 형식(`.x_t`, `.xmt_txt`)을 읽습니다. 바이너리(`.x_b`)는 지원하지 않습니다.
- 인터넷에 공개된 x_t 130개로 시험해 125개가 검사를 통과했습니다.
- 일부 특수한 곡면은 변환하지 않고 이유를 알려 줍니다. 자세한 내용은 [변환기 설명과 한계](docs/CONVERTER.md)에 있습니다.
- **받은 STEP은 CAD에서 한 번 열어 확인해 주세요.** 상용 CAD에서 여는 시험은 아직 하지 않았습니다.
- 메모리를 많이 쓰므로 휴대폰보다 PC를 권합니다. 화면 문구는 한국어만 있습니다.

## 실행하기

Node.js 20.19 이상(또는 22.12 이상)과 Yarn 1.x가 필요합니다.

```bash
yarn install
yarn dev
```

화면이 뜨면 [`samples/`](samples)의 파일을 넣어 보세요.

## 문서

- [개발 안내](docs/DEVELOPMENT.md): 명령어, 폴더 구조, 샘플, 배포
- [함께 작업하기](docs/COLLABORATION.md)
- [서비스 요구사항](docs/SERVICE.md)
- [프론트엔드 가이드](docs/FRONTEND.md)
- [변환기 설명과 한계](docs/CONVERTER.md)
- [터미널에서 변환하기](docs/CLI.md)

> **실제 도면을 커밋하지 마세요.** 공개 저장소입니다. 실제 도면의 파일, 화면 캡처, 부품 이름은 커밋과 이슈에 올리지 않습니다. [지켜야 할 것](docs/DEVELOPMENT.md#꼭-지켜-주세요)

## 라이선스

이 저장소의 라이선스는 아직 정하지 않았습니다. 사용하는 오픈소스는 각자의 라이선스를 따릅니다: Pyodide(MPL-2.0), OCP.wasm(MIT), Open CASCADE Technology(LGPL-2.1, 예외 조항 포함). 전체 목록은 [오픈소스 안내](public/licenses.txt)에 있습니다.
