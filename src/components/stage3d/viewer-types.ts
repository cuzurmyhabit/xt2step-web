// 3D 뷰어(three, lazy import)와 무대 사이의 약속. three를 모르는 쪽은 이 파일만 본다.
export type ViewerPhase = 'loading' | 'idle' | 'reading' | 'building' | 'writing' | 'done' | 'failed'

export type MaterialName = 'steel' | 'aluminum' | 'brass'

/** 만지작거리기: 기다리는 동안 사용자가 바꾸는 값 */
export type Tinker = {
  exploded: boolean
  xray: boolean
  material: MaterialName
  /** 단면(X축 자르기) 0~1. 0이면 자르지 않음 */
  section: number
}

export type ViewerState = {
  phase: ViewerPhase
  /** 모양 확인 필요(valid:false). done에서 빨간 외곽선이 한 번 그려짐 */
  invalid: boolean
  /** 어느 파일의 장면인지. 같은 파일·같은 단계는 연출을 다시 하지 않는다 */
  jobKey: string
  dark: boolean
  tinker: Tinker
}

export type Anchor = { x: number; y: number; visible: boolean }

export interface Viewer {
  setState(s: ViewerState): void
  /** 매 프레임 라벨 위치(캔버스 CSS 픽셀)를 알려 준다 */
  onFrame(cb: (anchors: Anchor[]) => void): void
  dispose(): void
}
