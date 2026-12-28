<script setup>
import { computed, onMounted, watch, watchEffect } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import FeishuAuthModal from './components/FeishuAuthModal.vue'
import ToastHost from './components/ToastHost.vue'
import { handleFeishuReturn, loadAll, state } from './store/appStore.js'
import { MODE_LABEL } from './utils/format.js'

const route = useRoute()
const router = useRouter()

const isBare = computed(() => Boolean(route.meta?.bare))
const modes = computed(() => state.overview?.modes || {})

watch(
  () => route.query.feishu,
  async (value) => {
    if (value) {
      await handleFeishuReturn(router, route)
    }
  },
  { immediate: true }
)

watchEffect(() => {
  document.body.style.overflow = state.authModal.open || state.confirm.open ? 'hidden' : ''
})

onMounted(() => {
  loadAll()
})
</script>

<template>
  <div v-if="isBare" class="bare-shell">
    <RouterView />
  </div>
  <div v-else class="app-shell">
    <AppHeader />
    <main class="app-main">
      <div v-if="state.booting" class="container boot-state">
        <span class="spinner boot-spinner" aria-hidden="true"></span>
        <p>正在加载运行数据…</p>
      </div>
      <div v-else-if="state.bootError" class="container boot-state">
        <p class="boot-error-title">{{ state.bootError }}</p>
        <p class="boot-error-desc">请确认本地服务已启动（默认 http://127.0.0.1:8901），然后重试。</p>
        <button type="button" class="btn btn-primary" @click="loadAll">重新加载</button>
      </div>
      <RouterView v-else />
    </main>
    <footer class="app-footer">
      <div class="container footer-inner">
        <span>
          WeChat Agent · 公众号自动更新与飞书协作
          <template v-if="state.overview">
            ｜当前模式：飞书 {{ MODE_LABEL[modes.feishu] || '演示模式' }} · 公众号
            {{ MODE_LABEL[modes.wechat] || '演示模式' }} · AI 写作 {{ MODE_LABEL[modes.llm] || '演示模式' }}
          </template>
        </span>
        <span>只推草稿、不自动群发；发布前请人工审稿。配置真实凭证后自动切换实时模式。</span>
      </div>
    </footer>
  </div>
  <FeishuAuthModal />
  <ConfirmDialog />
  <ToastHost />
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.bare-shell {
  min-height: 100vh;
}
.app-main {
  flex: 1;
  padding: 28px 0 46px;
}
.boot-state {
  min-height: 55vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-secondary);
  font-size: 14px;
  text-align: center;
}
.boot-state p {
  margin: 0;
}
.boot-spinner {
  width: 28px;
  height: 28px;
  border-width: 3px;
  color: var(--brand);
}
.boot-error-title {
  font-size: 16px;
  font-weight: 650;
  color: var(--text);
}
.boot-error-desc {
  font-size: 13px;
  color: var(--text-muted);
  margin-bottom: 4px;
}
.app-footer {
  border-top: 1px solid var(--border);
  padding: 18px 0 24px;
  background: rgba(255, 255, 255, 0.55);
}
.footer-inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px 18px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-muted);
}
@media (max-width: 640px) {
  .app-main {
    padding: 20px 0 34px;
  }
}
</style>
