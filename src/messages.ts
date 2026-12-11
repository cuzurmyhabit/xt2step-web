import type { ConvertErrorCode, ConvertStage } from './converter'

export const STAGE_TEXT: Record<ConvertStage, string> = {
  reading: '파일 읽는 중',
  building: '모양을 만들고 검사하는 중',
  writing: 'STEP 파일 쓰는 중',
}

/** 단계 표시(점 3개)에 붙는 짧은 이름 */
export const STAGE_SHORT: Record<ConvertStage, string> = {
  reading: '읽기',
  building: '만들기·검사',
  writing: '쓰기',
}

export const ERROR_TEXT: Record<ConvertErrorCode, string> = {
  NOT_X_T: 'x_t 파일이 아닙니다. Parasolid 텍스트(.x_t)로 저장한 파일을 넣어 주세요.',
  BINARY: '바이너리 형식(.x_b)은 변환할 수 없습니다. 텍스트(.x_t)로 다시 저장해 주세요.',
  DAMAGED: '파일이 손상됐거나 처리하지 못하는 구조입니다. 파일을 다시 받아 보세요.',
  UNSUPPORTED: '아직 지원하지 않는 형상이 들어 있습니다. 보낸 쪽에 STEP 파일을 요청해 주세요.',
  CRASHED: '변환 도중 멈췄습니다. 파일이 너무 크거나 메모리가 부족할 수 있습니다.',
  ENGINE_LOAD: '변환 엔진을 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침해 주세요.',
  CANCELLED: '취소했습니다.',
}

export const ENGINE_TEXT = {
  loading: '변환 엔진을 불러오는 중입니다. 처음엔 약 35MB를 한 번 받습니다.',
  ready: '준비됐습니다.',
  error: ERROR_TEXT.ENGINE_LOAD,
} as const

export const UI_TEXT = {
  title: 'x_t 파일을 STEP으로 변환',
  lead: '도면은 이 컴퓨터 안에서만 변환되고, 서버로 전송되지 않습니다.',
  dropTitle: 'x_t 파일을 여기에 놓으세요',
  dropHint: '클릭해서 골라도 됩니다. 여러 개도 됩니다.',
  dropOverlay: '놓으면 차례대로 변환합니다',
  checkInCad: '받은 STEP은 CAD에서 한 번 열어 솔리드로 들어오는지 확인하세요. 부피는 CAD의 질량 특성과 비교할 수 있습니다.',
  reload: '새로고침',
  waiting: '차례를 기다리는 중',
  elapsed: (sec: number) => `${sec}초`,
  save: 'STEP 저장',
  saveAll: (n: number) => `모두 저장 (${n}개)`,
  cancel: '취소',
  remove: '지우기',
  summary: (c: { total: number; done: number; converting: number; waiting: number; failed: number }) =>
    [
      `파일 ${c.total}개`,
      `완료 ${c.done}`,
      c.converting > 0 && `변환 중 ${c.converting}`,
      `대기 ${c.waiting}`,
      `실패 ${c.failed}`,
    ]
      .filter(Boolean)
      .join(' · '),
  doneValid: (sec: string) => `변환 완료, 형상 검사 통과 (${sec}초)`,
  doneInvalid: (sec: string) => `변환 완료 (${sec}초)`,
  invalidWarning: (total: number, bad: number) =>
    `${total}개 중 ${bad}개 형상 검사 실패. 저장은 되지만 CAD에서 꼭 확인하세요.`,
  partInvalid: ' (형상 검사 실패)',
  partNoName: '(이름 없음)',
  showMoreParts: (n: number) => `나머지 ${n}개 보기`,
  showFewerParts: '접기',
  volumeTiny: '< 0.1',
  colPart: '부품',
  colFaces: '면',
  colVolume: '부피(mm³)',
} as const

/**
 * 도면 화면(시트 + 목록표) 문구. 쓰는 사람은 개발자가 아니다:
 * 영어·내부 용어 없이, 다음 행동이 글로 보이게. (local/design-brief.md "사용성 규칙")
 */
export const DRAFT_TEXT = {
  title: 'x_t 파일을 STEP으로 바꾸기',
  serviceName: 'x_t → STEP 변환기',
  privacy: '도면은 이 컴퓨터 밖으로 나가지 않습니다',
  date: '날짜',
  files: '파일',
  scale: '축척',
  scaleValue: '1:1',
  sheetLabel: '도면 시트',
  registerLabel: '파일 목록',
  fileNo: (n: number) => `${n}번 파일`,
  drawingNote: '그림은 예시입니다. 실제 모양은 STEP을 CAD에서 열어 보세요.',

  // 엔진
  engineLoading: '변환 준비 중입니다. 처음엔 약 35MB를 한 번 받습니다. 그동안 파일을 넣어 두셔도 됩니다.',
  engineReady: '',

  // 빈 화면
  steps: ['파일 놓기', '기다리기', '저장'] as const,
  emptyTitle: 'x_t 파일을 이 종이 위에 끌어다 놓으세요',
  emptyHint: '여러 개를 한꺼번에 넣어도 됩니다. 넣은 파일은 이 컴퓨터 안에서만 바뀝니다.',
  pickFiles: '파일 고르기',
  addFiles: '+ x_t 파일 추가',
  emptyRegister: '넣은 파일이 여기에 차례로 쌓입니다.',

  // 상태
  waiting: '차례를 기다리고 있습니다. 앞의 파일이 끝나면 바로 시작합니다.',
  converting: '바꾸는 중입니다. 창을 닫지 마세요.',
  elapsed: '걸린 시간',
  doneTitle: '변환 완료 — 저장 버튼을 누르세요',
  doneTitleMany: '변환 완료 — 파일 목록의 "모두 저장"이나 이 파일의 "STEP 저장"을 누르세요',
  savesAs: (name: string) => `저장될 이름: ${name} (보통 "다운로드" 폴더에 저장됩니다)`,
  saveAllHint: '브라우저가 "여러 파일 다운로드"를 물으면 "허용"을 누르세요.',
  checkInCad: '저장한 STEP은 CAD에서 한 번 열어 모양이 맞는지 확인하세요.',
  shapeWarning: (total: number, bad: number) =>
    `부품 ${total}개 중 ${bad}개는 모양 확인이 필요합니다. 저장은 되지만 CAD에서 꼭 열어 보세요.`,
  partNeedsCheck: '모양 확인 필요',
  failedTitle: '변환하지 못했습니다',
  details: '자세히',

  // 목록표 상태 칸
  regWaiting: '대기',
  regDone: '확인 완료',
  regWarn: '모양 확인 필요',
  regFailed: '실패',
  regCancelled: '취소됨',

  // 버튼
  save: 'STEP 저장',
  saveAll: (n: number) => `모두 저장 (${n}개)`,
  cancel: '취소',
  remove: '지우기',
  removeFromList: '목록에서 지우기',
  pickOther: '다른 파일 넣기',
  retry: '다시 바꿔 보기',
  reload: '새로고침',

  // 드래그
  dropOverlay: '놓으면 차례대로 변환합니다',

  // 그림·표제란
  drawing: { section: '단면 A–A' },
  tbName: '도명',
  tbNo: '도번',
  tbScale: '척도',
  tbDate: '날짜',
  tbProjection: '투상',
  tbRevision: '개정',
  tbFiles: '파일 수',
  tbFilesValue: (n: number) => `${n}개`,
  tbEmptyName: '(파일 없음)',
} as const

/** 실패했을 때 이유 아래에 붙는 다음 행동. 버튼은 화면에서 code별로 고른다. */
export const FAIL_NEXT: Partial<Record<ConvertErrorCode, string>> = {
  UNSUPPORTED: '보낸 분께 STEP 파일을 요청하세요.',
  CRASHED: '다른 프로그램을 닫고 다시 바꿔 보세요. 계속 멈추면 보낸 분께 STEP 파일을 요청하세요.',
}

/** "3D 무박스" 화면 문구(local/design-brief.md 8번). 영어·내부 용어 없이. */
export const TAB_TEXT = {
  converting: (n: number, total: number) => `(${n}/${total}) 변환 중… xt2step`,
  done: '✓ 완료 · xt2step',
  notifyTitle: 'xt2step',
  notifyBody: (finished: number, total: number, all: boolean) =>
    all ? `변환이 모두 끝났어요. 저장 버튼을 누르세요.` : `${total}개 중 ${finished}개 변환이 끝났어요.`,
} as const

export const STAGE3D_TEXT = {
  stageLabel: '변환 무대',
  listLabel: '넣은 파일',
  brand: 'x_t → STEP · 설치 없음',
  offline: '서버로 보내지 않아요 · 오프라인 변환',
  dropOverlay: '놓으면 차례대로 변환합니다',
  engineShort: '변환 준비 중',
  engineNote: '처음엔 약 35MB를 한 번 받습니다. 그동안 파일을 넣어 두셔도 됩니다.',
  canvasLabel: '예시 부품 3D 모형. 끌어서 돌려 볼 수 있습니다',
  queueLabel: '대기 중인 파일',
  queueCount: (n: number) => `${n}개 대기`,
  guideStage: {
    waiting: '앞의 파일이 끝나면 바로 시작합니다.',
    reading: '파일을 읽고 있어요. 부품과 면을 하나씩 확인합니다.',
    building: '모양을 다시 만들고 검사하는 중이에요. 가장 오래 걸리는 단계입니다.',
    writing: '거의 다 됐어요. STEP 파일로 옮겨 적는 중입니다.',
  },
  guideCommon: [
    '큰 도면은 1~2분 걸릴 수 있어요. 탭을 닫지만 마세요.',
    '도면은 이 컴퓨터 안에서만 바뀝니다. 서버로 보내지 않아요.',
    '다른 창에서 일하셔도 됩니다. 끝나면 탭 제목에 "완료"가 뜹니다.',
    '기다리는 동안 파일을 더 넣어 두면 차례대로 바꿉니다.',
    'STEP은 거의 모든 CAD에서 열 수 있는 공통 형식입니다.',
    '받은 STEP은 CAD에서 한 번 열어 모양을 확인해 주세요.',
  ],
  reload: '새로고침',
  emptyTitle: 'x_t 파일을 이 화면에 끌어다 놓으세요',
  steps: ['① 파일 놓기', '② 기다리기', '③ 저장'] as const,
  fileNo: (n: number) => `${n}번 파일`,
  waiting: '앞의 파일이 끝나면 바로 시작합니다.',
  stWaiting: '대기',
  stConverting: '변환 중',
  stDone: '완료',
  stWarn: '모양 확인 필요',
  stFailed: '실패',
  stCancelled: '취소됨',
  /** bad: 확인이 필요한 부품 이름. 많으면 앞의 3개만 적는다. */
  shapeWarning: (total: number, bad: string[]) =>
    `부품 ${total}개 중 ${bad.length}개는 모양 확인이 필요합니다(${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` 외 ${bad.length - 3}개` : ''}). 저장은 되지만 CAD에서 꼭 열어 보세요.`,
  noName: '(이름 없음)',
  addMore: '파일 추가',
  pick: '파일 고르기',
  save: 'STEP 저장',
  saveThis: '이 파일만 저장',
  saveAll: (n: number) => `모두 저장 (${n}개)`,
  saveAllHint: '브라우저가 "여러 파일 다운로드"를 물으면 "허용"을 누르세요.',
  doneHint: '변환 완료 — 저장 버튼을 누르세요',
  doneHintMany: '변환 완료 — 목록의 "모두 저장"으로 한꺼번에 받을 수 있습니다',
  savesAs: (name: string) => `${name} · 보통 "다운로드" 폴더에 저장됩니다`,
  retry: '다시 바꿔 보기',
  details: '자세히',
  cancel: '취소',
  remove: '지우기',
  summary: (c: { total: number; done: number; converting: number; waiting: number; failed: number }) =>
    `파일 ${c.total}개 — 완료 ${c.done}, 변환 중 ${c.converting}, 대기 ${c.waiting}, 실패 ${c.failed}`,
  checkInCad: '받은 STEP은 CAD에서 한 번 열어 확인하세요',
  source: '소스 코드(GitHub)',
  licenses: '오픈소스 안내',
  modelIsExample: '3D 모양은 예시입니다(실제 파일의 모양이 아닙니다)',
  previewLabel: '바꾸기 전 x_t와 바꾼 뒤 STEP의 3D 미리 보기. 끌거나 화살표 키로 돌리고, 휠이나 +, - 키로 확대합니다',
  previewBefore: '바꾸기 전 · x_t',
  previewAfter: '바꾼 뒤 · STEP',
  previewWait: '실제 모양 미리 보기를 준비하고 있어요. 저장은 지금 하셔도 됩니다.',
  previewFailed: '미리 보기를 만들지 못했어요. STEP 저장은 그대로 됩니다.',
  previewAfterWait: 'STEP 파일을 다시 열어 보는 중이에요',
  previewAfterFailed: 'STEP 미리 보기를 만들지 못했어요. CAD에서 열어 확인해 주세요.',
  previewIsRough: '끌어서 돌리고 휠로 확대해 보세요. 두 번 누르면 원래 크기로 돌아갑니다. 화면용으로 단순하게 그린 모양입니다',
} as const
