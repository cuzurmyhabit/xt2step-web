// 3D 뷰어(three, lazy import)와 무대 사이의 약속. three를 모르는 쪽은 이 파일만 본다.
export type ViewerPhase = 'loading' | 'idle' | 'reading' | 'building' | 'writing' | 'done' | 'failed'

export type ViewerState = {
  phase: ViewerPhase
  /** 모양 확인 필요(valid:false). done에서 외곽선이 빨갛게 남는다 */
  invalid: boolean
  /** 어느 파일의 장면인지. 같은 파일의 완료 장면은 연출을 다시 하지 않는다 */
  jobKey: string
  dark: boolean
}

export interface Viewer {
  /** 셰이더 준비가 끝나 첫 프레임을 끊김 없이 그릴 수 있을 때 */
  ready: Promise<void>
  setState(s: ViewerState): void
  dispose(): void
}
