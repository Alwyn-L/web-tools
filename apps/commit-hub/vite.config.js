import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { commitsApiPlugin } from './server/commits-api.js'

export default defineConfig({
  plugins: [vue(), commitsApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 8898,
    strictPort: true
  },
  preview: {
    host: '0.0.0.0',
    port: 8898,
    strictPort: true
  }
})
