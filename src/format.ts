import { UI_TEXT } from './messages'

/** 부피(mm³). 0은 "0", 0.1 미만은 "< 0.1", 그 외는 소수 한 자리까지. */
export function formatVolume(v: number) {
  if (v === 0) return '0'
  if (Math.abs(v) < 0.1) return UI_TEXT.volumeTiny
  return v.toLocaleString('ko', { maximumFractionDigits: 1 })
}

/** 장식용 도면 번호: XT-01 */
export const dwgNo = (n: number) => `XT-${String(n).padStart(2, '0')}`
