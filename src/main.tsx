import { StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

const root = createRoot(document.getElementById('root')!)
const render = (Page: ComponentType) =>
  root.render(
    <StrictMode>
      <Page />
    </StrictMode>,
  )

// 개발 서버에서 ?dev=states | option-a | option-3d (가짜 데이터), live-a | live-3d (실제 변환)로 개발 페이지를 연다. 운영 빌드에서는 이 분기가 통째로 빠진다.
const dev = import.meta.env.DEV ? new URLSearchParams(location.search).get('dev') : null
if (import.meta.env.DEV && dev === 'states') import('./dev/States').then((m) => render(m.default))
else if (import.meta.env.DEV && dev === 'option-a') import('./dev/OptionA').then((m) => render(m.default))
else if (import.meta.env.DEV && dev === 'option-3d') import('./dev/Option3D').then((m) => render(m.default))
else if (import.meta.env.DEV && dev === 'live-a') import('./dev/Live').then((m) => render(m.LiveA))
else if (import.meta.env.DEV && dev === 'live-3d') import('./dev/Live').then((m) => render(m.Live3D))
else render(App)
