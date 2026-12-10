import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // 하위 경로(예: GitHub Pages의 /저장소이름/)에 올려도 동작하도록 상대 경로를 씁니다.
  base: './',
  worker: { format: 'es' },
  // Pyodide는 public/engine에서 직접 불러오므로 Vite가 미리 묶지 않게 합니다.
  optimizeDeps: { exclude: ['pyodide'] },
})
