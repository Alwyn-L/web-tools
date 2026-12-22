import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { weknoraWebhookPlugin } from './server/webhook.js'
import { weknoraProxyPlugin } from './server/weknora-proxy.js'

export default defineConfig({
  plugins: [vue(), weknoraWebhookPlugin(), weknoraProxyPlugin()],
  server: {
    host: '0.0.0.0',
    port: 8896,
    strictPort: true
  },
  preview: {
    host: '0.0.0.0',
    port: 8896,
    strictPort: true
  }
})
