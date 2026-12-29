import { createApp } from 'vue'
import './style.css'
import 'highlight.js/styles/github.css'
import App from './App.vue'
import ClassifiedApp from './ClassifiedApp.vue'

const normalizedPath = window.location.pathname.replace(/\/+$/, '') || '/'
const isClassifiedPath =
  normalizedPath === '/classified' || normalizedPath.startsWith('/classified/')

createApp(isClassifiedPath ? ClassifiedApp : App).mount('#app')
