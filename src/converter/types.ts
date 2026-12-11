/** 변환 진행 단계. 순서대로 한 번씩 옵니다. */
export type ConvertStage = 'reading' | 'building' | 'writing'

export type ConvertErrorCode =
  | 'NOT_X_T' /** x_t 텍스트 파일이 아님 */
  | 'BINARY' /** .x_b 바이너리 파일 */
  | 'DAMAGED' /** 손상됐거나 처리하지 못하는 구조 */
  | 'UNSUPPORTED' /** 아직 지원하지 않는 형상 */
  | 'CRASHED' /** 변환 도중 엔진이 멈춤 (메모리 부족 포함) */
  | 'ENGINE_LOAD' /** 엔진을 불러오지 못함 (네트워크, 오래된 브라우저) */
  | 'CANCELLED' /** 사용자가 취소함 */

export interface ConvertedPart {
  name: string
  faceCount: number
  /** 형상 검사 통과 여부. false여도 STEP은 만들어집니다. */
  valid: boolean
  volumeMm3: number
}

export interface ConvertResult {
  /** 저장할 때 쓸 파일 이름 (예: 부품.step) */
  fileName: string
  step: Blob
  /** 모든 부품이 형상 검사를 통과했는지. false면 반드시 경고를 보여 주세요. */
  valid: boolean
  parts: ConvertedPart[]
  elapsedMs: number
}

/** 미리 보기 3D 파일(GLB). 변환이 끝난 뒤 하나씩 채워집니다. 만들지 못해도 STEP은 저장할 수 있습니다. */
export interface Preview {
  status: 'loading' | 'ready' | 'failed'
  /** x_t에서 읽은 모양 */
  before?: ArrayBuffer
  /** 저장될 STEP을 다시 읽은 모양 */
  after?: ArrayBuffer
}

export class ConvertError extends Error {
  readonly code: ConvertErrorCode
  /** 개발자용 상세 내용 (영어). 화면에는 작게 보여 주거나 숨기세요. */
  readonly detail: string

  constructor(code: ConvertErrorCode, detail = '') {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'ConvertError'
    this.code = code
    this.detail = detail
  }
}

/** 워커 ↔ 화면 사이 메시지. 화면 코드에서 직접 쓸 일은 없습니다. */
export type WorkerRequest =
  | { type: 'init'; engineUrl: string }
  | { type: 'convert'; name: string; bytes: ArrayBuffer }
export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'loadError'; detail: string }
  | { type: 'stage'; stage: ConvertStage }
  | { type: 'done'; valid: boolean; parts: ConvertedPart[]; bytes: ArrayBuffer }
  | { type: 'preview'; side: 'before' | 'after'; bytes: ArrayBuffer }
  | { type: 'previewEnd'; ok: boolean }
  | { type: 'failed'; code: ConvertErrorCode; detail: string }
