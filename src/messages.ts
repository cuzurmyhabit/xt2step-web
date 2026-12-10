import type { ConvertErrorCode, ConvertStage } from './converter'

export const STAGE_TEXT: Record<ConvertStage, string> = {
  reading: '파일 읽는 중',
  building: '모양을 만들고 검사하는 중',
  writing: 'STEP 파일 쓰는 중',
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
