<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { state } from '../store/appStore.js'

const route = useRoute()

const navItems = [
  { to: '/', label: '总览' },
  { to: '/topics', label: '选题库' },
  { to: '/drafts', label: '草稿箱' },
  { to: '/feishu', label: '飞书集成' },
  { to: '/settings', label: '设置' }
]

function isActive(item) {
  if (item.to === '/') return route.path === '/'
  return route.path.startsWith(item.to)
}

const feishuChip = computed(() => {
  const feishu = state.feishu
  if (!feishu || !feishu.hasLink) {
    return { cls: 'unlinked', text: '飞书未链接' }
  }
  if (feishu.expired || !feishu.linked) {
    return { cls: 'expired', text: '授权已过期' }
  }
  const name = feishu.account?.name
  return { cls: 'linked', text: name ? `飞书已链接 · ${name}` : '飞书已链接' }
})
</script>

<template>
  <header class="app-header">
    <div class="container header-inner">
      <RouterLink to="/" class="brand" aria-label="WeChat Agent 首页">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 36 36" width="36" height="36" fill="none">
            <rect width="36" height="36" rx="10" fill="url(#brandGradient)" />
            <path
              d="M9 15.2c0-3.5 3.4-5.8 7.4-5.8s7.4 2.3 7.4 5.8-3.3 5.7-7.4 5.7c-.9 0-1.7-.1-2.5-.3L10.6 22l.9-3.5C10 17.4 9 16.4 9 15.2Z"
              fill="#fff"
            />
            <path
              d="M16.6 19.6c0-2.6 2.5-4.4 5.6-4.4s5.6 1.8 5.6 4.4-2.5 4.4-5.6 4.4c-.7 0-1.4-.1-2-.2l-2.4 1.5.6-2.7c-1.1-.7-1.8-1.8-1.8-3Z"
              fill="#fff"
              fill-opacity=".82"
            />
            <defs>
              <linearGradient id="brandGradient" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                <stop stop-color="#1f9d74" />
                <stop offset="1" stop-color="#3370ff" />
              </linearGradient>
            </defs>
          </svg>
        </span>
        <span class="brand-copy">
          <strong>WeChat Agent</strong>
          <small>公众号自动更新 · 飞书协作</small>
        </span>
      </RouterLink>

      <nav class="header-nav" aria-label="主导航">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          :class="{ active: isActive(item) }"
          :aria-current="isActive(item) ? 'page' : undefined"
        >
          {{ item.label }}
        </RouterLink>
      </nav>

      <RouterLink to="/feishu" class="feishu-chip" :class="feishuChip.cls" title="查看飞书授权状态">
        <span class="chip-dot" aria-hidden="true"></span>
        <span class="chip-text">{{ feishuChip.text }}</span>
      </RouterLink>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  position: sticky;
  top: 0;
  z-index: 40;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border);
}
.header-inner {
  display: flex;
  align-items: center;
  gap: 22px;
  min-height: 68px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--text);
  flex-shrink: 0;
}
.brand-mark {
  display: inline-flex;
  border-radius: 10px;
  box-shadow: 0 6px 14px -6px rgba(31, 157, 116, 0.55);
}
.brand-copy {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}
.brand-copy strong {
  font-size: 16px;
  letter-spacing: -0.01em;
}
.brand-copy small {
  margin-top: 2px;
  font-size: 11px;
  color: var(--text-muted);
}
.header-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
.nav-link {
  padding: 8px 13px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 500;
  color: var(--text-secondary);
  white-space: nowrap;
  transition: background 0.18s ease, color 0.18s ease;
}
.nav-link:hover {
  background: var(--surface-soft);
  color: var(--text);
}
.nav-link.active {
  background: var(--brand-soft);
  color: var(--brand-dark);
  font-weight: 600;
}
.feishu-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: #fff;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-secondary);
  flex-shrink: 0;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.feishu-chip:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.chip-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-muted);
}
.feishu-chip.linked {
  color: #1c5fca;
  border-color: #cfe0ff;
  background: var(--feishu-soft);
}
.feishu-chip.linked .chip-dot {
  background: #3370ff;
  box-shadow: 0 0 0 3px rgba(51, 112, 255, 0.16);
}
.feishu-chip.expired {
  color: var(--amber);
  border-color: #f6ddb8;
  background: var(--amber-soft);
}
.feishu-chip.expired .chip-dot {
  background: #d97706;
}
@media (max-width: 1080px) {
  .brand-copy small {
    display: none;
  }
  .header-inner {
    gap: 14px;
  }
}
@media (max-width: 900px) {
  .header-inner {
    flex-wrap: wrap;
    padding: 10px 0 8px;
    gap: 8px 12px;
  }
  .brand {
    order: 1;
  }
  .feishu-chip {
    order: 2;
    margin-left: auto;
    max-width: 200px;
  }
  .chip-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .header-nav {
    order: 3;
    flex-basis: 100%;
    overflow-x: auto;
    padding-bottom: 4px;
    scrollbar-width: none;
  }
  .header-nav::-webkit-scrollbar {
    display: none;
  }
  .nav-link {
    padding: 7px 12px;
    font-size: 13.5px;
  }
}
</style>
