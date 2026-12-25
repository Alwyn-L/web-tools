<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { routes } from '../router/index.js'
import { refreshNews, state } from '../store/llmStore.js'
import { formatClock, formatDateTime } from '../utils/llm.js'

const route = useRoute()

const navItems = computed(() =>
  routes
    .filter((item) => item.meta?.navLabel)
    .map((item) => ({
      path: item.path,
      label: item.meta.navLabel
    }))
)

const updateHint = computed(() => {
  if (state.lastRefreshedAt) {
    return `上次刷新 ${formatClock(state.lastRefreshedAt)}`
  }
  if (state.newsUpdatedAt) {
    return `数据更新于 ${formatDateTime(state.newsUpdatedAt)}`
  }
  return '等待加载数据'
})

function handleRefresh() {
  refreshNews()
}
</script>

<template>
  <header class="site-header">
    <div class="container header-inner">
      <RouterLink to="/" class="brand" aria-label="LLM Radar 首页">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 40 40" width="34" height="34" fill="none">
            <circle cx="20" cy="20" r="16" stroke="currentColor" stroke-opacity="0.22" stroke-width="2" />
            <circle cx="20" cy="20" r="9.5" stroke="currentColor" stroke-opacity="0.14" stroke-width="1.6" />
            <path d="M20 20L30 10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
            <circle cx="20" cy="20" r="3" fill="currentColor" />
            <circle cx="30" cy="10" r="2.6" fill="#e0455a" />
          </svg>
        </span>
        <span class="brand-text">
          <span class="brand-name">LLM Radar</span>
          <span class="brand-sub">中美大模型公司洞察</span>
        </span>
      </RouterLink>

      <nav class="main-nav" aria-label="主导航">
        <RouterLink
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="nav-link"
          :class="{ 'is-active': route.path === item.path }"
        >
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="header-actions">
        <div class="update-info">
          <span class="update-dot" aria-hidden="true"></span>
          <span class="update-text">{{ updateHint }}</span>
        </div>
        <button
          type="button"
          class="btn btn-primary refresh-btn"
          :disabled="state.refreshing || state.loading"
          :aria-busy="state.refreshing"
          @click="handleRefresh"
        >
          <span v-if="state.refreshing" class="spinner" aria-hidden="true"></span>
          <svg
            v-else
            viewBox="0 0 24 24"
            width="15"
            height="15"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M20 11a8 8 0 0 0-14.6-3.8L4 9" />
            <path d="M4 4v5h5" />
            <path d="M4 13a8 8 0 0 0 14.6 3.8L20 15" />
            <path d="M20 20v-5h-5" />
          </svg>
          <span>{{ state.refreshing ? '刷新中…' : '刷新动态' }}</span>
        </button>
      </div>
    </div>

    <Transition name="banner">
      <div v-if="state.refreshing" class="refresh-banner" role="status" aria-live="polite">
        <div class="container refresh-banner-inner">
          <span class="spinner" aria-hidden="true"></span>
          <span>正在拉取最新的大模型行业动态，请稍候…</span>
        </div>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 60;
  border-bottom: 1px solid rgba(228, 231, 238, 0.9);
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(16px) saturate(1.3);
}

.header-inner {
  display: flex;
  align-items: center;
  gap: 22px;
  min-height: 66px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--primary);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.brand-name {
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -0.01em;
  color: var(--ink);
}

.brand-sub {
  font-size: 10.5px;
  color: var(--muted);
  letter-spacing: 0.02em;
  margin-top: 2px;
}

.main-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-2);
}

.nav-link {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 0 14px;
  border-radius: 8px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transition:
    color 0.18s ease,
    background-color 0.18s ease,
    box-shadow 0.18s ease;
}

.nav-link:hover {
  color: var(--ink);
}

.nav-link.is-active {
  background: var(--surface);
  color: var(--primary-strong);
  box-shadow: 0 1px 4px rgba(16, 24, 40, 0.1);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}

.update-info {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 11.5px;
  white-space: nowrap;
}

.update-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #12b76a;
  box-shadow: 0 0 0 3px rgba(18, 183, 106, 0.14);
}

.refresh-btn {
  min-width: 108px;
}

.refresh-banner {
  border-top: 1px solid rgba(59, 91, 219, 0.12);
  background: linear-gradient(90deg, rgba(238, 242, 255, 0.95), rgba(240, 249, 255, 0.95));
}

.refresh-banner-inner {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-top: 8px;
  padding-bottom: 8px;
  color: var(--primary-strong);
  font-size: 12px;
  font-weight: 600;
}

.banner-enter-active,
.banner-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s ease;
}

.banner-enter-from,
.banner-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 1080px) {
  .header-inner {
    flex-wrap: wrap;
    gap: 10px 14px;
    padding-top: 10px;
    padding-bottom: 10px;
  }

  .main-nav {
    order: 3;
    width: 100%;
    overflow-x: auto;
    justify-content: flex-start;
  }

  .header-actions {
    gap: 8px;
  }

  .update-info {
    display: none;
  }
}

@media (max-width: 560px) {
  .brand-sub {
    display: none;
  }

  .brand-name {
    font-size: 15px;
  }

  .header-inner {
    min-height: 58px;
  }

  .main-nav {
    gap: 2px;
  }

  .nav-link {
    height: 30px;
    padding: 0 11px;
    font-size: 12px;
  }

  .refresh-btn {
    min-width: auto;
    padding: 0 11px;
    font-size: 12px;
  }
}
</style>
