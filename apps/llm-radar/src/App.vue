<script setup>
import { onMounted } from 'vue'
import { RouterView } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import ToastHost from './components/ToastHost.vue'
import { loadAll, state } from './store/llmStore.js'

onMounted(() => {
  loadAll()
})
</script>

<template>
  <div class="app-shell">
    <AppHeader />

    <Transition name="banner">
      <div v-if="state.refreshing" class="top-progress" aria-hidden="true">
        <span></span>
      </div>
    </Transition>

    <main class="main-content">
      <!-- 初始加载骨架屏 -->
      <div v-if="state.loading" class="container loading-wrap" aria-busy="true" aria-label="数据加载中">
        <div class="skeleton-hero">
          <div class="skeleton" style="width: 150px; height: 24px; border-radius: 999px"></div>
          <div class="skeleton" style="width: 68%; height: 42px; margin-top: 16px"></div>
          <div class="skeleton" style="width: 52%; height: 16px; margin-top: 14px"></div>
          <div class="skeleton" style="width: 40%; height: 16px; margin-top: 8px"></div>
          <div class="skeleton-loading-row">
            <span class="spinner" aria-hidden="true"></span>
            正在加载大模型行业数据…
          </div>
        </div>
        <div class="skeleton-grid">
          <div v-for="n in 4" :key="n" class="skeleton skeleton-stat"></div>
        </div>
        <div class="skeleton-grid skeleton-grid-3">
          <div v-for="n in 3" :key="n" class="skeleton skeleton-card"></div>
        </div>
      </div>

      <!-- 加载失败提示 -->
      <div v-else-if="state.error" class="container">
        <div class="error-state" role="alert">
          <div class="error-icon" aria-hidden="true">!</div>
          <h1>数据加载失败</h1>
          <p>{{ state.error }}</p>
          <button type="button" class="btn btn-primary" @click="loadAll">
            <span class="spinner" v-if="state.loading" aria-hidden="true"></span>
            重新加载
          </button>
        </div>
      </div>

      <!-- 路由视图（带切换过渡） -->
      <RouterView v-else v-slot="{ Component, route }">
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="route.path" />
        </Transition>
      </RouterView>
    </main>

    <footer class="site-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          <strong>LLM Radar</strong>
          <span>中美头部大模型公司统计与洞察</span>
        </div>
        <p class="footer-note">
          {{ state.meta?.disclaimer || '数据为公开资料整理的演示快照，仅供展示与参考。' }}
        </p>
        <details v-if="state.meta?.sources?.length" class="footer-sources">
          <summary>数据来源与参考链接（{{ state.meta.sources.length }}）</summary>
          <div class="source-links">
            <a
              v-for="source in state.meta.sources"
              :key="source.url"
              :href="source.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ source.label }} ↗
            </a>
          </div>
        </details>
        <div class="footer-meta">
          <span>数据快照：{{ state.meta?.snapshot || '—' }}</span>
          <span>版本：{{ state.meta?.version || '—' }}</span>
        </div>
      </div>
    </footer>

    <ToastHost />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.main-content {
  flex: 1;
  padding-bottom: 28px;
}

.top-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 90;
  height: 3px;
  background: rgba(59, 91, 219, 0.12);
  overflow: hidden;
}

.top-progress span {
  display: block;
  width: 36%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #3b5bdb, #6d5bd0, #e0455a);
  animation: progress-slide 1.1s ease-in-out infinite;
}

@keyframes progress-slide {
  0% {
    transform: translateX(-110%);
  }
  100% {
    transform: translateX(310%);
  }
}

.banner-enter-active,
.banner-leave-active {
  transition: opacity 0.2s ease;
}

.banner-enter-from,
.banner-leave-to {
  opacity: 0;
}

/* 骨架屏 */
.loading-wrap {
  padding-top: 28px;
}

.skeleton-hero {
  padding: 30px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface);
}

.skeleton-loading-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 22px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 550;
}

.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.skeleton-stat {
  height: 108px;
  border-radius: var(--radius-lg);
}

.skeleton-grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.skeleton-card {
  height: 190px;
  border-radius: var(--radius-lg);
}

/* 错误状态 */
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-top: 40px;
  padding: 44px 24px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface);
  text-align: center;
}

.error-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--danger-soft);
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 800;
}

.error-state h1 {
  font-size: 19px;
  font-weight: 730;
}

.error-state p {
  color: var(--muted);
  font-size: 13px;
}

/* 页脚 */
.site-footer {
  margin-top: 16px;
  border-top: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.6);
}

.footer-inner {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 18px;
  padding-bottom: 22px;
}

.footer-brand {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.footer-brand strong {
  font-size: 13.5px;
  font-weight: 750;
  color: var(--ink);
}

.footer-brand span {
  color: var(--muted);
  font-size: 11.5px;
}

.footer-note {
  max-width: 1040px;
  color: var(--muted-2);
  font-size: 11px;
  line-height: 1.7;
}

.footer-sources {
  max-width: 1040px;
  color: var(--muted-2);
  font-size: 11px;
}

.footer-sources summary {
  width: fit-content;
  cursor: pointer;
  color: var(--primary);
  font-weight: 550;
  user-select: none;
}

.footer-sources summary:hover {
  text-decoration: underline;
}

.source-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 8px;
}

.source-links a {
  color: var(--muted);
  text-decoration: none;
  line-height: 1.6;
  transition: color 0.15s ease;
}

.source-links a:hover {
  color: var(--primary);
  text-decoration: underline;
}

.footer-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  color: var(--muted-2);
  font-family: var(--font-mono);
  font-size: 10.5px;
}

@media (max-width: 1080px) {
  .skeleton-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .skeleton-grid-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .loading-wrap {
    padding-top: 16px;
  }

  .skeleton-hero {
    padding: 18px;
  }

  .skeleton-grid-3 {
    grid-template-columns: minmax(0, 1fr);
  }

  .skeleton-card {
    height: 150px;
  }
}
</style>
