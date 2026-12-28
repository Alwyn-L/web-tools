<script setup>
import { computed, ref, watch } from 'vue'
import {
  pushDraftToWechat,
  refreshAllData,
  requestMarkPublished,
  runAgent,
  runFeishuAction,
  state
} from '../store/appStore.js'
import {
  CATEGORY_LABEL,
  DRAFT_STATUS,
  coverDataUrl,
  formatDateTime,
  formatFull,
  shortId
} from '../utils/format.js'

const selectedId = ref('')
const detailRef = ref(null)

const sortedDrafts = computed(() =>
  [...(state.drafts || [])].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
)

const selected = computed(() => {
  if (!sortedDrafts.value.length) return null
  return sortedDrafts.value.find((item) => item.id === selectedId.value) || sortedDrafts.value[0]
})

const sortedCandidates = computed(() => {
  if (!selected.value?.titleCandidates) return []
  return [...selected.value.titleCandidates].sort((a, b) => b.score - a.score)
})

watch(
  () => state.drafts,
  () => {
    if (!sortedDrafts.value.length) {
      selectedId.value = ''
      return
    }
    if (!sortedDrafts.value.some((item) => item.id === selectedId.value)) {
      selectedId.value = sortedDrafts.value[0].id
    }
  },
  { immediate: true }
)

function selectDraft(draft) {
  selectedId.value = draft.id
  if (window.innerWidth < 960) {
    window.setTimeout(() => {
      detailRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 30)
  }
}

async function handleSendReview() {
  if (!selected.value) return
  await runFeishuAction('draft_review', { draftId: selected.value.id })
}

async function handlePush() {
  if (!selected.value) return
  await pushDraftToWechat(selected.value.id)
}

async function handleGenerate() {
  const data = await runAgent(null)
  if (data?.draft?.id) {
    selectedId.value = data.draft.id
  }
}
</script>

<template>
  <div class="container page">
    <section class="page-head">
      <div>
        <p class="eyebrow">草稿箱 · 人工审核</p>
        <h1>草稿箱</h1>
        <p class="page-desc">公众号只写草稿、不自动群发；审核后到公众号后台手动发表，再回到这里标记状态。</p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-secondary" :disabled="state.busy.refreshAll" @click="refreshAllData">
          {{ state.busy.refreshAll ? '刷新中…' : '刷新数据' }}
        </button>
        <button type="button" class="btn btn-primary" :disabled="state.busy.run" @click="handleGenerate">
          <span v-if="state.busy.run" class="spinner" aria-hidden="true"></span>
          {{ state.busy.run ? '正在生成…' : '生成今日草稿' }}
        </button>
      </div>
    </section>

    <div class="notice-banner" role="note">
      <span class="notice-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5m0-8.5v.1" />
        </svg>
      </span>
      <p>
        群发接口每天仅 1 次（认证公众号）；个人未认证订阅号调用草稿/发布接口会报 48001。建议流程：
        <strong>草稿箱 → 飞书审核 → 公众号后台手动发表 → 回到这里标记已发表</strong>。
      </p>
    </div>

    <div v-if="!sortedDrafts.length" class="card empty-state">
      <div class="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M6 3h9l4 4v14H6z" />
          <path d="M9 12h6M9 16h6M14 3v5h5" />
        </svg>
      </div>
      <p class="empty-title">草稿箱还是空的</p>
      <p class="empty-desc">点击「生成今日草稿」，系统会完成选题、写作、标题打分、封面和公众号兼容排版。</p>
      <button type="button" class="btn btn-primary" :disabled="state.busy.run" @click="handleGenerate">
        {{ state.busy.run ? '正在生成…' : '生成今日草稿' }}
      </button>
    </div>

    <div v-else class="drafts-layout">
      <aside class="draft-list" aria-label="草稿列表">
        <button
          v-for="draft in sortedDrafts"
          :key="draft.id"
          type="button"
          class="draft-item"
          :class="{ active: selected && selected.id === draft.id }"
          @click="selectDraft(draft)"
        >
          <div class="draft-item-top">
            <span class="badge" :class="DRAFT_STATUS[draft.status]?.tone">
              {{ DRAFT_STATUS[draft.status]?.label || draft.status }}
            </span>
            <span class="draft-item-time">{{ formatDateTime(draft.createdAt) }}</span>
          </div>
          <strong>{{ draft.title }}</strong>
          <div class="draft-item-meta">
            <span>{{ CATEGORY_LABEL[draft.topicSnapshot?.category] || '精选' }}</span>
            <span>标题 {{ draft.titleScore }} 分</span>
            <span v-if="draft.wechat?.mediaId">{{ shortId(draft.wechat.mediaId, 14) }}</span>
          </div>
        </button>
      </aside>

      <section v-if="selected" ref="detailRef" class="draft-detail card">
        <div class="detail-head">
          <div class="detail-title-wrap">
            <div class="detail-tags">
              <span class="badge" :class="DRAFT_STATUS[selected.status]?.tone">
                {{ DRAFT_STATUS[selected.status]?.label || selected.status }}
              </span>
              <span class="badge neutral">{{ CATEGORY_LABEL[selected.topicSnapshot?.category] || '精选' }}</span>
              <span class="badge green">标题 {{ selected.titleScore }} 分</span>
              <span class="badge neutral">{{ selected.generator === 'live' ? '实时模型' : '演示模板' }}</span>
            </div>
            <h2>{{ selected.title }}</h2>
            <p class="detail-sub">
              草稿 ID：{{ selected.id }} · 生成于 {{ formatFull(selected.createdAt) }} · 选题来源：{{
                selected.topicSnapshot?.source
              }}
            </p>
          </div>
          <div class="detail-actions">
            <button type="button" class="btn btn-primary" @click="handleSendReview">
              {{ selected.status === 'review_sent' ? '重新发送飞书审核' : '发送飞书审核' }}
            </button>
            <button
              v-if="!selected.wechat?.mediaId && selected.status !== 'published'"
              type="button"
              class="btn btn-secondary"
              :disabled="state.busy.pushDraft === selected.id"
              @click="handlePush"
            >
              <span v-if="state.busy.pushDraft === selected.id" class="spinner" aria-hidden="true"></span>
              {{ state.busy.pushDraft === selected.id ? '推送中…' : '推送公众号草稿箱' }}
            </button>
            <button
              v-if="selected.status !== 'published'"
              type="button"
              class="btn btn-ghost"
              @click="requestMarkPublished(selected)"
            >
              标记已手动发表
            </button>
          </div>
        </div>

        <div class="detail-overview">
          <img class="detail-cover" :src="coverDataUrl(selected.coverSvg)" :alt="`${selected.title} 封面预览`" />
          <div class="detail-facts">
            <div class="fact-block">
              <span class="fact-label">摘要</span>
              <p class="fact-text">{{ selected.digest }}</p>
            </div>
            <div class="fact-grid">
              <div class="fact-cell">
                <span class="fact-label">公众号草稿箱</span>
                <template v-if="selected.wechat?.mediaId">
                  <strong>{{ selected.wechat.mode === 'mock' ? '演示模式已保存' : '已写入公众号草稿箱' }}</strong>
                  <p class="fact-small">media_id：{{ selected.wechat.mediaId }}</p>
                  <p class="fact-small">推送时间：{{ formatDateTime(selected.wechat.pushedAt) }}</p>
                  <p v-if="selected.wechat.warning" class="fact-warning">{{ selected.wechat.warning }}</p>
                </template>
                <template v-else>
                  <strong>{{ selected.status === 'published' ? '已手动发表' : '尚未推送' }}</strong>
                  <p class="fact-small">
                    {{ selected.status === 'published' ? `发表时间：${formatDateTime(selected.publishedAt)}` : '点击「推送公众号草稿箱」写入草稿。' }}
                  </p>
                </template>
              </div>
              <div class="fact-cell">
                <span class="fact-label">飞书审核</span>
                <template v-if="selected.feishuReview">
                  <strong>已发送，等待人工审核</strong>
                  <p class="fact-small">渠道：{{ selected.feishuReview.channel === 'mock' ? '演示模式' : selected.feishuReview.channel }}</p>
                  <p class="fact-small">发送时间：{{ formatDateTime(selected.feishuReview.sentAt) }}</p>
                  <p class="fact-small">实例：{{ selected.feishuReview.instanceId }}</p>
                </template>
                <template v-else>
                  <strong>未发送</strong>
                  <p class="fact-small">未授权时会弹出「检测到你在使用飞书相关功能，请授权」提示。</p>
                </template>
              </div>
            </div>
            <p v-if="selected.warnings?.length" class="fact-warning">{{ selected.warnings.join('；') }}</p>
            <p v-if="selected.publishedAt" class="fact-small">手动发表时间：{{ formatDateTime(selected.publishedAt) }}</p>
          </div>
        </div>

        <div class="detail-section">
          <div class="section-head">
            <div>
              <h3>标题候选（{{ sortedCandidates.length }} 个，按分数排序）</h3>
              <p class="section-sub">评分维度：数字、人群标签、利益点、好奇/痛点、长度；当前采用最高分标题。</p>
            </div>
          </div>
          <ul class="title-list">
            <li
              v-for="(item, index) in sortedCandidates"
              :key="item.id"
              class="title-item"
              :class="{ chosen: item.id === selected.chosenTitleId }"
            >
              <span class="title-rank">{{ String(index + 1).padStart(2, '0') }}</span>
              <div class="title-main">
                <p class="title-text">
                  {{ item.text }}
                  <span v-if="item.id === selected.chosenTitleId" class="chosen-tag">已采用</span>
                </p>
                <p class="title-reasons">{{ item.reasons.join(' · ') }}</p>
              </div>
              <span class="title-score">{{ item.score }} 分</span>
            </li>
          </ul>
        </div>

        <div class="detail-section">
          <div class="section-head">
            <div>
              <h3>文章预览（公众号兼容内联样式 HTML）</h3>
              <p class="section-sub">推送公众号草稿箱时会使用同一份 contentHtml。</p>
            </div>
          </div>
          <div class="article-preview" v-html="selected.contentHtml"></div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.notice-banner {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 15px;
  border-radius: 12px;
  background: var(--amber-soft);
  border: 1px solid #f6ddb8;
  color: #8a4b07;
  font-size: 13px;
  line-height: 1.7;
  margin-bottom: 18px;
}
.notice-icon {
  flex-shrink: 0;
  margin-top: 2px;
}
.notice-banner p {
  margin: 0;
}
.drafts-layout {
  display: grid;
  grid-template-columns: 310px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.draft-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: calc(100vh - 150px);
  overflow-y: auto;
  padding-right: 4px;
  position: sticky;
  top: 86px;
}
.draft-item {
  text-align: left;
  border: 1px solid var(--border);
  background: #fff;
  border-radius: 14px;
  padding: 13px 14px;
  cursor: pointer;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
  color: var(--text);
  font: inherit;
  width: 100%;
}
.draft-item:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.draft-item.active {
  border-color: #9fd6c4;
  background: #f4fbf8;
  box-shadow: 0 0 0 3px rgba(31, 157, 116, 0.12);
}
.draft-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.draft-item-time {
  font-size: 11.5px;
  color: var(--text-muted);
}
.draft-item strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-top: 8px;
  font-size: 13.5px;
  line-height: 1.5;
}
.draft-item-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 7px;
  font-size: 11.5px;
  color: var(--text-muted);
}
.draft-detail {
  padding: 22px;
  min-width: 0;
  scroll-margin-top: 90px;
}
.detail-head {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
}
.detail-title-wrap {
  min-width: 0;
  flex: 1 1 320px;
}
.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.detail-title-wrap h2 {
  margin: 10px 0 8px;
  font-size: 22px;
  line-height: 1.42;
  letter-spacing: -0.015em;
}
.detail-sub {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}
.detail-overview {
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  gap: 18px;
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--border);
  align-items: start;
}
.detail-cover {
  width: 100%;
  height: auto;
  border-radius: 12px;
  border: 1px solid var(--border);
  display: block;
}
.fact-block {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
}
.fact-label {
  display: block;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.02em;
}
.fact-text {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-secondary);
}
.fact-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}
.fact-cell {
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: #fff;
  min-width: 0;
}
.fact-cell strong {
  display: block;
  margin-top: 5px;
  font-size: 13px;
  line-height: 1.45;
}
.fact-small {
  margin: 5px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.fact-warning {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--amber);
  overflow-wrap: anywhere;
}
.detail-section {
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}
.detail-section h3 {
  margin: 0;
  font-size: 16px;
}
.title-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.title-item {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 10px 12px;
  border-radius: 11px;
  border: 1px solid var(--border);
  background: #fff;
}
.title-item.chosen {
  border-color: #9fd6c4;
  background: #f4fbf8;
}
.title-rank {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  padding-top: 2px;
}
.title-main {
  flex: 1;
  min-width: 0;
}
.title-text {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.chosen-tag {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--brand);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  vertical-align: 1px;
}
.title-reasons {
  margin: 4px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-muted);
}
.title-score {
  font-size: 13px;
  font-weight: 700;
  color: var(--brand-dark);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.article-preview {
  margin-top: 14px;
  padding: 22px 24px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: #fff;
  overflow-wrap: anywhere;
}
@media (max-width: 1060px) {
  .drafts-layout {
    grid-template-columns: 270px minmax(0, 1fr);
  }
}
@media (max-width: 960px) {
  .drafts-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .draft-list {
    position: static;
    max-height: none;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    overflow: visible;
    padding-right: 0;
  }
  .detail-actions {
    justify-content: flex-start;
  }
}
@media (max-width: 700px) {
  .detail-overview {
    grid-template-columns: minmax(0, 1fr);
  }
  .detail-cover {
    max-width: 420px;
  }
  .fact-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .draft-detail {
    padding: 16px;
  }
  .article-preview {
    padding: 16px;
  }
  .detail-actions {
    width: 100%;
  }
  .detail-actions .btn {
    flex: 1 1 100%;
  }
}
@media (max-width: 520px) {
  .draft-list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
