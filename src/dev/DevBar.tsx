// 시안 페이지 위의 개발용 조작 막대. 문구는 개발자용이라 messages.ts에 넣지 않는다.
import type { ReactNode } from 'react'
import type { useDevControls } from './hooks'
import './dev.css'

export function DevBar({
  title,
  engine,
  setEngine,
  theme,
  setTheme,
  children,
}: ReturnType<typeof useDevControls> & { title: string; children?: ReactNode }) {
  return (
    <div className="devbar">
      <strong>{title}</strong>
      <Seg label="엔진" value={engine} options={['loading', 'ready', 'error']} onChange={setEngine} />
      <Seg label="화면" value={theme} options={['system', 'light', 'dark']} onChange={setTheme} />
      {children}
    </div>
  )
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: T[]; onChange: (v: T) => void }) {
  return (
    <span className="seg" role="group" aria-label={label}>
      {label}
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </span>
  )
}
