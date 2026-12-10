import type { ConvertResult } from './types'

/** 변환 결과를 사용자 컴퓨터에 저장합니다. */
export function downloadStep({ step, fileName }: ConvertResult) {
  const url = URL.createObjectURL(step)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
