import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { wechatAgentApiPlugin } from './server/api.js'

export default defineConfig({
  plugins: [vue(), wechatAgentApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 8901,
    strictPort: true
  },
  preview: {
    host: '0.0.0.0',
    port: 8901,
    strictPort: true
  }
})
