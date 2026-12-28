<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { refreshTopicsAction, runAgent, state } from '../store/appStore.js'
import { CATEGORY_LABEL, MODE_LABEL, formatDateTime } from '../utils/format.js'

const router = useRouter()
const activeFilter = ref('all')
const generatingId = ref('')

const categories = [
  { id: 'all', label: '全部' },
  { id: 'hot', label: '热点解读' },
  { id: 'practical', label: '干货避坑' },
  { id: 'emotion', label: '情绪共鸣' }
]

const weights = computed(() => state.topicWeights || { hot: 40, practical: 40, emotion: 20 })

const categoryStats = computed(() => {
  const stats = { hot: { total: 0, available: 0 }, practical: { total: 0, available: 0 }, emotion: { total: 0, available: 0 } }
  for (const topic of state.topics || []) {
    const bucket = stats[topic.category]
    if (!bucket) continue
    bucket.total += 1
    if (!topic.used) bucket.available += 1
  }
  return stats
})

const filteredTopics = computed(() => {
  if (activeFilter.value === 'all') return state.topics || []
  return (state.topics || []).filter((topic) => topic.category === activeFilter.value)
})

const categoryMeta = {
  hot: { label: '热点解读', bg: '#fdecee', color: '#c22d42' },
  practical: { label: '干货避坑', bg: '#e6f6f0', color: '#177a5b' },
  emotion: { label: '情绪共鸣', bg: '#f1eafe', color: '#6d28d9' }
}

function countFor(id) {
  if (id === 'all') return state.topics?.length || 0
  return (state.topics || []).filter((topic) => topic.category === id).length
}

async function useTopic(topic) {
  if (state.busy.run || generatingId.value) return
  generatingId.value = topic.id
  try {
    const data = await runAgent(topic.id)
    if (data?.run?.status === 'success') {
      router.push('/drafts')
    }
  } finally {
    generatingId.value = ''
  }
}
</script>

<template>
  <div class="container page">
    <section class="page-head">
      <div>
        <p class="eyebrow">选题池 · 标题打分</p>
        <h1>选题库</h1>
        <p class="page-desc">
          混合策略：热点 40% + 干货 40% + 情绪/盘点 20%。每次生成 10 个标题并打分择优，选题使用后自动标记，避免重复。
        </p>
      </div>
      <div class="head-actions">
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="state.busy.refreshTopics"
          @click="refreshTopicsAction"
        >
          <span v-if="state.busy.refreshTopics" class="spinner" aria-hidden="true"></span>
          {{ state.busy.refreshTopics ? '刷新中…' : '刷新选题库' }}
        </button>
      </div>
    </section>

    <section class="card weight-card">
      <div class="weight-head">
        <div>
          <h2>选题权重与可用量</h2>
          <p class="section-sub">权重可在「设置」中调整，三项之和必须等于 100。</p>
        </div>
        <span class="badge neutral">AI 写作：{{ MODE_LABEL[state.settingsPayload?.runtime?.llm?.mode] || '演示模式' }}</span>
      </div>
      <div class="weight-grid">
        <div v-for="id in ['hot', 'practical', 'emotion']" :key="id" class="weight-item">
          <div class="weight-top">
            <span class="weight-name">
              <span class="weight-dot" :style="{ background: categoryMeta[id].color }"></span>
              {{ CATEGORY_LABEL[id] }}
            </span>
            <strong>{{ weights[id] }}%</strong>
          </div>
          <div class="weight-bar">
            <span :style="{ width: `${weights[id]}%`, background: categoryMeta[id].color }"></span>
          </div>
          <p class="weight-desc">
            可用 {{ categoryStats[id].available }} / 共 {{ categoryStats[id].total }} 个选题 ·
            {{ state.topicStrategy?.[id] || CATEGORY_LABEL[id] }}
          </p>
        </div>
      </div>
    </section>

    <div class="filter-row" role="tablist" aria-label="选题分类筛选">
      <button
        v-for="item in categories"
        :key="item.id"
        type="button"
        class="filter-tab"
        :class="{ active: activeFilter === item.id }"
        role="tab"
        :aria-selected="activeFilter === item.id"
        @click="activeFilter = item.id"
      >
        {{ item.label }}
        <span class="tab-count">{{ countFor(item.id) }}</span>
      </button>
    </div>

    <div v-if="filteredTopics.length" class="topic-grid">
      <article v-for="topic in filteredTopics" :key="topic.id" class="card topic-card" :class="{ used: topic.used }">
        <div class="topic-top">
          <span class="category-pill" :style="{ background: categoryMeta[topic.category]?.bg, color: categoryMeta[topic.category]?.color }">
            {{ CATEGORY_LABEL[topic.category] || topic.category }}
          </span>
          <span v-if="topic.used" class="badge neutral">已使用</span>
          <span v-else class="score-pill" :title="`基础分 ${topic.baseScore} × 权重加成`">
            加权 {{ topic.weightedScore }} 分
          </span>
        </div>
        <h3>{{ topic.title }}</h3>
        <p class="topic-summary">{{ topic.summary }}</p>
        <div class="topic-meta">
          <span>来源：{{ topic.source }}</span>
          <span>{{ formatDateTime(topic.publishedAt) }}</span>
        </div>
        <div class="topic-foot">
          <span class="base-score">基础热度 {{ topic.baseScore }} · 权重 {{ topic.weight }}%</span>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="state.busy.run || Boolean(generatingId)"
            @click="useTopic(topic)"
          >
            <span v-if="generatingId === topic.id" class="spinner" aria-hidden="true"></span>
            {{ generatingId === topic.id ? '生成中…' : topic.used ? '重新生成' : '用此选题生成' }}
          </button>
        </div>
      </article>
    </div>

    <div v-else class="card empty-state">
      <div class="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 6h16M4 12h10M4 18h7" />
        </svg>
      </div>
      <p class="empty-title">该分类下还没有选题</p>
      <p class="empty-desc">点击「刷新选题库」补充内置选题，或切换到其他分类查看。</p>
      <button type="button" class="btn btn-primary" :disabled="state.busy.refreshTopics" @click="refreshTopicsAction">
        刷新选题库
      </button>
    </div>
  </div>
</template>

<style scoped>
.weight-card {
  padding: 20px;
  margin-top: 20px;
}
.weight-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 16px;
}
.weight-head h2 {
  margin: 0;
  font-size: 16px;
}
.weight-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
.weight-item {
  min-width: 0;
}
.weight-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13.5px;
}
.weight-name {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
}
.weight-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.weight-top strong {
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.weight-bar {
  margin-top: 8px;
  height: 8px;
  border-radius: 999px;
  background: #eef1f6;
  overflow: hidden;
}
.weight-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}
.weight-desc {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}
.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 20px 0 16px;
}
.filter-tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: #fff;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.18s ease;
}
.filter-tab:hover {
  border-color: var(--border-strong);
  color: var(--text);
}
.filter-tab.active {
  background: var(--text);
  border-color: var(--text);
  color: #fff;
  font-weight: 600;
}
.tab-count {
  font-size: 11.5px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.08);
  font-variant-numeric: tabular-nums;
}
.filter-tab.active .tab-count {
  background: rgba(255, 255, 255, 0.2);
}
.topic-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 16px;
}
.topic-card {
  padding: 18px;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.topic-card.used {
  background: #fbfcfe;
}
.topic-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.category-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 650;
}
.score-pill {
  margin-left: auto;
  font-size: 12px;
  font-weight: 650;
  color: var(--brand-dark);
  font-variant-numeric: tabular-nums;
}
.topic-card.used .score-pill {
  color: var(--text-muted);
}
.topic-card h3 {
  margin: 12px 0 8px;
  font-size: 16.5px;
  line-height: 1.5;
  letter-spacing: -0.01em;
}
.topic-summary {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-secondary);
  flex: 1;
}
.topic-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin-top: 12px;
  font-size: 11.5px;
  color: var(--text-muted);
}
.topic-foot {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.base-score {
  font-size: 11.5px;
  color: var(--text-muted);
}
@media (max-width: 860px) {
  .weight-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
}
@media (max-width: 640px) {
  .topic-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .weight-head {
    flex-direction: column;
  }
  .topic-foot {
    flex-wrap: wrap;
  }
}
</style>
