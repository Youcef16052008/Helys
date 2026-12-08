import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
  },
  /* Chrome 108 = Electron 22 = Windows 7 SP1, 8, 8.1, 10, 11 */
  build: {
    target: 'chrome108',
    cssTarget: 'chrome108',
    outDir: 'dist',
    emptyOutDir: true,
  },
})
