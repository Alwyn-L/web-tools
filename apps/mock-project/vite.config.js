import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { docsApiPlugin } from './server/docs-api.js'

export default defineConfig({
  plugins: [vue(), docsApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 8897,
    strictPort: true
  },
  preview: {
    host: '0.0.0.0',
    port: 8897,
    strictPort: true
  }
})
