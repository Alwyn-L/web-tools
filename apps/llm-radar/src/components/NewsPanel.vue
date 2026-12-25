<script setup>
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { refreshNews, state } from '../store/llmStore.js'
import {
  formatClock,
  formatDateTime,
  formatDisplayDate,
  getCountryMeta
} from '../utils/llm.js'

const showAll = ref(false)
const DEFAULT_VISIBLE = 5

const companyMap = computed(
  () => new Map(state.companies.map((company) => [company.id, company]))
)

const visibleNews = computed(() => {
  if (showAll.value || state.news.length <= DEFAULT_VISIBLE) {
    return state.news
  }
  return state.news.slice(0, DEFAULT_VISIBLE)
})

const hiddenCount = computed(() => state.news.length - visibleNews.value.length)

const metaText = computed(() => {
  const parts = []
  if (state.newsUpdatedAt) {
    parts.push(`快照时间 ${formatDateTime(state.newsUpdatedAt)}`)
  }
  if (state.lastRefreshedAt) {
    parts.push(
      `上次刷新 ${formatClock(state.lastRefreshedAt)}（第 ${state.refreshCount} 次）`
    )
  }
  return parts.join(' · ')
})

function categoryClass(category) {
  const map = {
    产品发布: 'is-product',
    模型发布: 'is-model',
    生态动态: 'is-eco',
    开源动态: 'is-open',
    行业动态: 'is-general'
  }
  return map[category] || 'is-general'
}

function companyOf(companyId) {
  return companyId ? companyMap.value.get(companyId) : null
}

function handleRefresh() {
  refreshNews()
}
</script>

<template>
  <section class="panel news-panel" aria-label="最新行业动态">
    <header class="news-head">
      <div class="news-head-main">
        <div class="news-title-row">
          <h2>最新行业动态</h2>
          <span class="news-count">{{ state.news.length }} 条</span>
          <span v-if="state.refreshing" class="loading-chip" role="status">
            <span class="spinner" aria-hidden="true"></span>
            正在拉取最新消息…
          </span>
        </div>
        <p class="news-meta">
          <span>{{ state.newsSource || '行业资讯' }}</span>
          <template v-if="metaText">
            <span class="meta-sep">·</span>
            <span>{{ metaText }}</span>
          </template>
        </p>
      </div>
      <button
        type="button"
        class="btn btn-soft btn-sm"
        :disabled="state.refreshing || state.loading"
        :aria-busy="state.refreshing"
        @click="handleRefresh"
      >
        <span v-if="state.refreshing" class="spinner" aria-hidden="true"></span>
        <svg
          v-else
          viewBox="0 0 24 24"
          width="13"
          height="13"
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
    </header>

    <div v-if="state.refreshing" class="refresh-inline" role="status" aria-live="polite">
      <span class="refresh-inline-bar" aria-hidden="true"></span>
      <span>正在请求最新行业资讯接口，完成后将自动更新列表并提示结果</span>
    </div>

    <TransitionGroup name="list" tag="div" class="news-list">
      <article v-for="(item, index) in visibleNews" :key="item.id" class="news-item">
        <div class="news-index" aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</div>
        <div class="news-content">
          <div class="news-item-meta">
            <span class="category-badge" :class="categoryClass(item.category)">
              {{ item.category }}
            </span>
            <span class="news-source">{{ item.source }}</span>
            <span v-if="companyOf(item.companyId)" class="news-company">
              <span
                class="mini-country"
                :class="getCountryMeta(companyOf(item.companyId).country).className"
              >
                {{ getCountryMeta(companyOf(item.companyId).country).label }}
              </span>
              {{ companyOf(item.companyId).name }}
            </span>
            <time class="news-date" :datetime="item.publishedAt">
              {{ formatDisplayDate(item.publishedAt) }}
            </time>
          </div>
          <h3 class="news-item-title">{{ item.title }}</h3>
          <p class="news-item-summary">{{ item.summary }}</p>
        </div>
      </article>
    </TransitionGroup>

    <footer v-if="state.news.length > DEFAULT_VISIBLE" class="news-foot">
      <button type="button" class="btn btn-sm" @click="showAll = !showAll">
        {{ showAll ? '收起动态' : `展开全部动态（还有 ${hiddenCount} 条）` }}
      </button>
      <RouterLink to="/countries" class="news-more-link">
        查看公司版图 →
      </RouterLink>
    </footer>
  </section>
</template>

<style scoped>
.news-panel {
  display: flex;
  flex-direction: column;
  padding: 20px 22px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.news-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}

.news-head-main {
  min-width: 0;
}

.news-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.news-title-row h2 {
  font-size: 17px;
  font-weight: 720;
  letter-spacing: -0.01em;
}

.news-count {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--bg-soft);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
}

.loading-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary-strong);
  font-size: 11px;
  font-weight: 600;
}

.news-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  color: var(--muted);
  font-size: 11.5px;
}

.meta-sep {
  color: var(--muted-2);
}

.refresh-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 9px 12px;
  border: 1px solid rgba(59, 91, 219, 0.18);
  border-radius: 10px;
  background: var(--primary-soft);
  color: var(--primary-strong);
  font-size: 11.5px;
  font-weight: 550;
  overflow: hidden;
  position: relative;
}

.refresh-inline-bar {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.75s linear infinite;
}

.news-list {
  display: flex;
  flex-direction: column;
}

.news-item {
  display: flex;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px dashed var(--border);
}

.news-item:last-child {
  border-bottom: none;
  padding-bottom: 4px;
}

.news-index {
  flex-shrink: 0;
  width: 24px;
  padding-top: 2px;
  color: var(--muted-2);
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
}

.news-content {
  min-width: 0;
  flex: 1;
}

.news-item-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 11px;
}

.category-badge {
  padding: 1px 8px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 650;
}

.category-badge.is-product {
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.category-badge.is-model {
  background: var(--violet-soft);
  color: var(--violet);
}

.category-badge.is-eco {
  background: var(--teal-soft);
  color: var(--teal);
}

.category-badge.is-open {
  background: var(--gold-soft);
  color: var(--gold);
}

.category-badge.is-general {
  background: var(--bg-soft);
  color: var(--muted);
}

.news-source {
  font-weight: 600;
  color: var(--ink-2);
}

.news-company {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.mini-country {
  padding: 0 5px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.55;
}

.mini-country.is-cn {
  background: var(--cn-soft);
  color: var(--cn);
}

.mini-country.is-us {
  background: var(--us-soft);
  color: var(--us);
}

.news-date {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--muted-2);
}

.news-item-title {
  margin-top: 5px;
  font-size: 14px;
  font-weight: 650;
  line-height: 1.5;
  color: var(--ink);
}

.news-item-summary {
  margin-top: 3px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.7;
}

.news-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.news-more-link {
  color: var(--primary-strong);
  font-size: 12px;
  font-weight: 650;
}

.news-more-link:hover {
  text-decoration: underline;
}

@media (max-width: 560px) {
  .news-panel {
    padding: 16px 14px;
  }

  .news-head {
    flex-direction: column;
    align-items: stretch;
  }

  .news-head .btn {
    align-self: flex-start;
  }

  .news-date {
    margin-left: 0;
  }
}
</style>
