<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import PipelineSteps from '../components/PipelineSteps.vue'
import {
  pushDraftToWechat,
  refreshAllData,
  runAgent,
  runFeishuAction,
  state
} from '../store/appStore.js'
import {
  CATEGORY_LABEL,
  DRAFT_STATUS,
  MODE_LABEL,
  RUN_STATUS,
  TRIGGER_LABEL,
  coverDataUrl,
  formatDateTime,
  formatDuration,
  formatFull,
  formatRelative
} from '../utils/format.js'

const overview = computed(() => state.overview)
const stats = computed(() => overview.value?.stats || {})
const feishu = computed(() => overview.value?.feishu || state.feishu)
const latestRun = computed(() => overview.value?.latestRun || null)
const latestDraft = computed(() => overview.value?.latestDraft || null)
const recentRuns = computed(() => overview.value?.recentRuns || [])
const scheduler = computed(() => overview.value?.scheduler || {})
const modes = computed(() => overview.value?.modes || {})

const feishuStatus = computed(() => {
  const item = feishu.value
  if (!item || !item.hasLink) return { tone: 'neutral', label: '未链接', title: '未链接飞书', desc: '触发飞书功能或前往飞书集成页完成授权' }
  if (item.expired || !item.linked) return { tone: 'amber', label: '已过期', title: '授权已过期', desc: '重新授权后即可继续使用飞书能力' }
  return {
    tone: 'blue',
    label: '已链接',
    title: item.account?.name || '已链接飞书',
    desc: item.account?.email || '飞书账号已绑定，可用于审核、通知与多维表格'
  }
})

const topicMix = computed(() => {
  const weights = state.topicWeights || { hot: 40, practical: 40, emotion: 20 }
  const counts = { hot: 0, practical: 0, emotion: 0 }
  let available = 0
  for (const topic of state.topics || []) {
    if (topic.used) continue
    available += 1
    if (counts[topic.category] !== undefined) counts[topic.category] += 1
  }
  return {
    available,
    total: state.topics?.length || 0,
    items: [
      { id: 'hot', label: '热点解读', weight: weights.hot, count: counts.hot, color: '#e0455a', bg: '#fdecee' },
      { id: 'practical', label: '干货避坑', weight: weights.practical, count: counts.practical, color: '#1f9d74', bg: '#e6f6f0' },
      { id: 'emotion', label: '情绪共鸣', weight: weights.emotion, count: counts.emotion, color: '#8b5cf6', bg: '#f1eafe' }
    ]
  }
})

const constraints = [
  { title: '群发每天仅 1 次', desc: '认证公众号群发接口每日 1 次，因此本 Agent 只推草稿箱，不自动群发。' },
  { title: '个人订阅号无发布权限', desc: '未认证个人订阅号调用草稿/发布接口会报 48001，需认证公众号或人工发布。' },
  { title: '原创校验会拦截群发', desc: '认证号群发时若判定转载未授权会停止群发，标题与正文需人工确认。' },
  { title: '公网 IP 白名单', desc: '获取 access_token 的服务器公网 IP 必须加入公众号 IP 白名单，否则报 40164。' },
  { title: '人工审稿兜底', desc: '内容事实、标题党风险与封面合规建议保留人工审稿后再发表。' }
]

async function handleRun() {
  await runAgent(null)
}

async function handleFeishuAction(feature, draftId) {
  await runFeishuAction(feature, { draftId })
}
</script>

<template>
  <div class="container page">
    <section class="page-hero dashboard-hero">
      <div class="hero-copy">
        <p class="eyebrow">每日自动更新 · Windows Agent</p>
        <h1>公众号内容 Agent 控制台</h1>
        <p class="hero-desc">
          选题 → AI 写作 → 标题打分 → 封面 → 公众号草稿箱 → 飞书审核，一条流水线自动跑完；群发前始终保留人工确认。
        </p>
        <div class="mode-row">
          <span class="mode-chip">
            <span class="mode-dot" :class="modes.llm"></span>
            AI 写作：{{ MODE_LABEL[modes.llm] || '演示模式' }}
          </span>
          <span class="mode-chip">
            <span class="mode-dot" :class="modes.wechat"></span>
            公众号：{{ MODE_LABEL[modes.wechat] || '演示模式' }}
          </span>
          <span class="mode-chip">
            <span class="mode-dot" :class="modes.feishu"></span>
            飞书：{{ MODE_LABEL[modes.feishu] || '演示模式' }}
          </span>
        </div>
      </div>
      <div class="hero-actions">
        <button type="button" class="btn btn-primary btn-lg" :disabled="state.busy.run" @click="handleRun">
          <span v-if="state.busy.run" class="spinner" aria-hidden="true"></span>
          {{ state.busy.run ? '正在生成…' : '立即生成今日草稿' }}
        </button>
        <div class="hero-actions-row">
          <button type="button" class="btn btn-secondary" :disabled="state.busy.refreshAll" @click="refreshAllData">
            {{ state.busy.refreshAll ? '刷新中…' : '刷新数据' }}
          </button>
          <RouterLink to="/drafts" class="btn btn-ghost">查看草稿箱</RouterLink>
        </div>
        <p class="hero-hint">
          每天 {{ scheduler.scheduleTime || '07:30' }} 自动运行（Asia/Shanghai）· 下次
          {{ formatDateTime(scheduler.nextRunAt) }}
        </p>
      </div>
    </section>

    <section class="stats-grid" aria-label="关键指标">
      <article class="card stat-card">
        <div class="stat-head">
          <span class="stat-label">飞书授权</span>
          <span class="badge" :class="feishuStatus.tone">{{ feishuStatus.label }}</span>
        </div>
        <strong class="stat-value">{{ feishuStatus.title }}</strong>
        <p class="stat-desc">{{ feishuStatus.desc }}</p>
        <div class="stat-foot">
          <RouterLink v-if="!feishu?.linked" to="/feishu" class="text-link">去飞书授权 →</RouterLink>
          <RouterLink v-else to="/feishu" class="text-link">管理飞书授权 →</RouterLink>
          <span v-if="feishu?.mode" class="mode-inline">{{ MODE_LABEL[feishu.mode] }}</span>
        </div>
      </article>

      <article class="card stat-card">
        <div class="stat-head">
          <span class="stat-label">今日运行</span>
          <span v-if="latestRun" class="badge" :class="RUN_STATUS[latestRun.status]?.tone">
            {{ RUN_STATUS[latestRun.status]?.label || latestRun.status }}
          </span>
        </div>
        <strong class="stat-value">{{ stats.todayRunCount ?? 0 }} <small>次</small></strong>
        <p class="stat-desc">
          累计成功 {{ stats.successRuns ?? 0 }} 次 · 失败 {{ stats.failedRuns ?? 0 }} 次
        </p>
        <div class="stat-foot">
          <span v-if="latestRun">最近运行：{{ formatRelative(latestRun.startedAt) }}</span>
          <span v-else>尚未运行过</span>
        </div>
      </article>

      <article class="card stat-card">
        <div class="stat-head">
          <span class="stat-label">草稿箱</span>
          <span class="badge blue">{{ stats.draftCounts?.pushed ?? 0 }} 篇已入草稿箱</span>
        </div>
        <strong class="stat-value">{{ stats.draftTotal ?? 0 }} <small>篇</small></strong>
        <p class="stat-desc">
          待推送 {{ stats.draftCounts?.generated ?? 0 }} · 已发审核 {{ stats.draftCounts?.review_sent ?? 0 }} · 已发表
          {{ stats.draftCounts?.published ?? 0 }}
        </p>
        <div class="stat-foot">
          <RouterLink to="/drafts" class="text-link">进入草稿箱 →</RouterLink>
        </div>
      </article>

      <article class="card stat-card">
        <div class="stat-head">
          <span class="stat-label">下次定时</span>
          <span class="badge neutral">Asia/Shanghai</span>
        </div>
        <strong class="stat-value">{{ scheduler.scheduleTime || '07:30' }}</strong>
        <p class="stat-desc">{{ formatFull(scheduler.nextRunAt) }}</p>
        <div class="stat-foot">
          <span>上次定时日期：{{ scheduler.lastScheduledDate || '尚未触发' }}</span>
        </div>
      </article>
    </section>

    <div class="dashboard-grid">
      <div class="dashboard-main">
        <section class="card section-card">
          <div class="section-head">
            <div>
              <h2>内容生产流水线</h2>
              <p class="section-sub">8 个步骤逐项记录状态；失败时草稿不会丢失，可直接定位到具体环节。</p>
            </div>
            <div v-if="latestRun" class="section-meta">
              <span class="badge" :class="RUN_STATUS[latestRun.status]?.tone">
                {{ RUN_STATUS[latestRun.status]?.label || latestRun.status }}
              </span>
              <span v-if="formatDuration(latestRun.startedAt, latestRun.finishedAt)" class="meta-strong">
                耗时 {{ formatDuration(latestRun.startedAt, latestRun.finishedAt) }}
              </span>
              <span>{{ TRIGGER_LABEL[latestRun.trigger] || latestRun.trigger }} · {{ formatDateTime(latestRun.startedAt) }}</span>
            </div>
          </div>

          <template v-if="latestRun">
            <PipelineSteps :steps="latestRun.steps" />
            <div v-if="latestRun.warnings?.length" class="warning-list">
              <p v-for="(warning, index) in latestRun.warnings" :key="index" class="warning-line">{{ warning }}</p>
            </div>
            <p v-if="latestRun.error" class="error-line">失败原因：{{ latestRun.error }}</p>
          </template>
          <div v-else class="empty-state compact">
            <div class="empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 6h16M4 12h10M4 18h7" />
                <circle cx="18" cy="16" r="3" />
                <path d="M18 14.5v1.6l1 .8" />
              </svg>
            </div>
            <p class="empty-title">还没有运行记录</p>
            <p class="empty-desc">点击「立即生成今日草稿」，系统会按权重从选题池挑选选题并跑完整条流水线。</p>
            <button type="button" class="btn btn-primary" :disabled="state.busy.run" @click="handleRun">
              {{ state.busy.run ? '正在生成…' : '立即生成今日草稿' }}
            </button>
          </div>
        </section>

        <section class="card section-card">
          <div class="section-head">
            <div>
              <h2>最新草稿</h2>
              <p class="section-sub">草稿默认只进公众号草稿箱；发布前请人工审稿并在公众号后台手动发表。</p>
            </div>
            <RouterLink to="/drafts" class="text-link">全部草稿 →</RouterLink>
          </div>

          <div v-if="latestDraft" class="latest-draft">
            <img
              class="latest-cover"
              :src="coverDataUrl(latestDraft.coverSvg)"
              :alt="`${latestDraft.title} 封面`"
              width="360"
              height="153"
            />
            <div class="latest-body">
              <div class="latest-tags">
                <span class="badge" :class="DRAFT_STATUS[latestDraft.status]?.tone">
                  {{ DRAFT_STATUS[latestDraft.status]?.label || latestDraft.status }}
                </span>
                <span class="badge neutral">{{ CATEGORY_LABEL[latestDraft.topicSnapshot?.category] || '精选' }}</span>
                <span class="badge green">标题 {{ latestDraft.titleScore }} 分</span>
              </div>
              <h3>{{ latestDraft.title }}</h3>
              <p class="latest-digest">{{ latestDraft.digest }}</p>
              <p class="latest-meta">
                来源：{{ latestDraft.topicSnapshot?.source }} · 生成于 {{ formatDateTime(latestDraft.createdAt) }} ·
                {{ latestDraft.generator === 'live' ? '实时模型' : '演示模板' }}
              </p>
              <div class="latest-actions">
                <RouterLink to="/drafts" class="btn btn-secondary btn-sm">查看与审核</RouterLink>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  @click="handleFeishuAction('draft_review', latestDraft.id)"
                >
                  发送飞书审核
                </button>
                <button
                  v-if="!latestDraft.wechat?.mediaId && latestDraft.status !== 'published'"
                  type="button"
                  class="btn btn-ghost btn-sm"
                  :disabled="state.busy.pushDraft === latestDraft.id"
                  @click="pushDraftToWechat(latestDraft.id)"
                >
                  {{ state.busy.pushDraft === latestDraft.id ? '推送中…' : '推送草稿箱' }}
                </button>
              </div>
            </div>
          </div>
          <div v-else class="empty-state compact">
            <div class="empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 3h9l4 4v14H6z" />
                <path d="M9 12h6M9 16h6M14 3v5h5" />
              </svg>
            </div>
            <p class="empty-title">还没有草稿</p>
            <p class="empty-desc">运行一次流水线后，这里会展示最新草稿、标题评分与飞书审核入口。</p>
          </div>
        </section>

        <section class="card section-card">
          <div class="section-head">
            <div>
              <h2>最近运行记录</h2>
              <p class="section-sub">保留最近 60 条运行记录，可在故障排查时核对每一步的说明。</p>
            </div>
          </div>
          <div v-if="recentRuns.length" class="run-list">
            <div v-for="run in recentRuns" :key="run.id" class="run-row">
              <span class="badge" :class="RUN_STATUS[run.status]?.tone">
                {{ RUN_STATUS[run.status]?.label || run.status }}
              </span>
              <div class="run-main">
                <strong>{{ run.title || (run.error ? `运行失败：${run.error}` : '未生成标题') }}</strong>
                <span class="run-meta">
                  {{ formatDateTime(run.startedAt) }} · {{ TRIGGER_LABEL[run.trigger] || run.trigger }}
                  <template v-if="formatDuration(run.startedAt, run.finishedAt)">
                    · {{ formatDuration(run.startedAt, run.finishedAt) }}
                  </template>
                </span>
              </div>
              <RouterLink v-if="run.draftId" to="/drafts" class="text-link">查看草稿 →</RouterLink>
            </div>
          </div>
          <p v-else class="muted-text">暂无运行记录。</p>
        </section>
      </div>

      <aside class="dashboard-side">
        <section class="card section-card">
          <div class="section-head">
            <div>
              <h2>今日选题策略</h2>
              <p class="section-sub">热点 40% + 干货 40% + 情绪/盘点 20%，每次生成 10 个标题打分择优。</p>
            </div>
          </div>
          <div class="mix-list">
            <div v-for="item in topicMix.items" :key="item.id" class="mix-item">
              <div class="mix-top">
                <span class="mix-name"><span class="mix-dot" :style="{ background: item.color }"></span>{{ item.label }}</span>
                <span class="mix-weight">{{ item.weight }}%</span>
              </div>
              <div class="mix-bar">
                <span :style="{ width: `${item.weight}%`, background: item.color }"></span>
              </div>
              <p class="mix-desc">{{ item.count }} 个可用选题 · 编辑推荐：{{ item.id === 'hot' ? '热点强关联解读' : item.id === 'practical' ? '利益相关干货/避坑' : '情绪共鸣/盘点' }}</p>
            </div>
          </div>
          <div class="topic-foot">
            <span class="badge neutral">可用 {{ topicMix.available }} / 共 {{ topicMix.total }}</span>
            <RouterLink to="/topics" class="text-link">管理选题库 →</RouterLink>
          </div>
        </section>

        <section class="card section-card">
          <div class="section-head">
            <div>
              <h2>上线约束与运行提示</h2>
              <p class="section-sub">来自公众号平台规则与分享页的落地经验。</p>
            </div>
          </div>
          <ul class="constraint-list">
            <li v-for="(item, index) in constraints" :key="item.title">
              <span class="constraint-index">{{ String(index + 1).padStart(2, '0') }}</span>
              <div>
                <strong>{{ item.title }}</strong>
                <p>{{ item.desc }}</p>
              </div>
            </li>
          </ul>
        </section>

        <section class="card section-card">
          <div class="section-head">
            <div>
              <h2>飞书协作闭环</h2>
              <p class="section-sub">未授权时任何飞书动作都会先弹出授权提示，授权成功后自动继续。</p>
            </div>
          </div>
          <div class="feishu-quick">
            <button type="button" class="quick-action" @click="handleFeishuAction('test_notify')">
              <span class="quick-icon blue" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
                  <path d="M10.3 20a2 2 0 0 0 3.4 0" />
                </svg>
              </span>
              <span>
                <strong>发送测试通知</strong>
                <small>验证飞书授权与消息通道</small>
              </span>
            </button>
            <button
              type="button"
              class="quick-action"
              :disabled="!latestDraft"
              @click="latestDraft && handleFeishuAction('draft_review', latestDraft.id)"
            >
              <span class="quick-icon green" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M5 12.5l4.2 4.2L19 7" />
                </svg>
              </span>
              <span>
                <strong>发送最新草稿审核</strong>
                <small>{{ latestDraft ? '推送至飞书审批/消息卡片' : '先生成一篇草稿' }}</small>
              </span>
            </button>
          </div>
          <div class="feishu-quick-foot">
            <RouterLink to="/feishu" class="text-link">查看授权状态与审计日志 →</RouterLink>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.dashboard-hero {
  align-items: flex-end;
}
.hero-actions-row {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-top: 22px;
}
.stat-card {
  padding: 18px 18px 16px;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.stat-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.stat-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-muted);
}
.stat-value {
  margin-top: 12px;
  font-size: 23px;
  font-weight: 750;
  letter-spacing: -0.02em;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.stat-value small {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-muted);
}
.stat-desc {
  margin: 7px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-secondary);
  flex: 1;
}
.stat-foot {
  margin-top: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
}
.mode-inline {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  font-size: 11px;
}
.dashboard-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 18px;
  margin-top: 18px;
  align-items: start;
}
.dashboard-main,
.dashboard-side {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.section-card {
  padding: 20px;
}
.section-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  justify-content: flex-end;
  font-size: 12px;
  color: var(--text-muted);
}
.meta-strong {
  color: var(--text-secondary);
  font-weight: 600;
}
.warning-list {
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--amber-soft);
  border: 1px solid #f6ddb8;
}
.warning-line {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: #92400e;
}
.warning-line + .warning-line {
  margin-top: 4px;
}
.error-line {
  margin: 12px 0 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 12.5px;
  line-height: 1.6;
}
.latest-draft {
  display: grid;
  grid-template-columns: 230px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.latest-cover {
  width: 100%;
  height: auto;
  border-radius: 12px;
  border: 1px solid var(--border);
  display: block;
  background: var(--surface-soft);
}
.latest-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.latest-body h3 {
  margin: 10px 0 8px;
  font-size: 19px;
  line-height: 1.45;
  letter-spacing: -0.01em;
}
.latest-digest {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--text-secondary);
}
.latest-meta {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}
.latest-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
.run-list {
  display: flex;
  flex-direction: column;
}
.run-row {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 11px 0;
  border-top: 1px solid var(--border);
  font-size: 13px;
}
.run-row:first-child {
  border-top: none;
  padding-top: 0;
}
.run-row:last-child {
  padding-bottom: 0;
}
.run-row .badge {
  flex-shrink: 0;
  margin-top: 1px;
}
.run-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.run-main strong {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.run-meta {
  font-size: 12px;
  color: var(--text-muted);
}
.mix-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.mix-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
}
.mix-name {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.mix-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.mix-weight {
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}
.mix-bar {
  margin-top: 6px;
  height: 7px;
  border-radius: 999px;
  background: #eef1f6;
  overflow: hidden;
}
.mix-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
}
.mix-desc {
  margin: 6px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-muted);
}
.topic-foot {
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.constraint-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.constraint-list li {
  display: flex;
  gap: 11px;
  align-items: flex-start;
}
.constraint-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
.constraint-list strong {
  display: block;
  font-size: 13.5px;
  line-height: 1.5;
}
.constraint-list p {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-secondary);
}
.feishu-quick {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.quick-action {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  text-align: left;
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.18s ease;
  color: var(--text);
}
.quick-action:hover:not(:disabled) {
  border-color: #bfd2ff;
  background: #f5f8ff;
}
.quick-action:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.quick-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  flex-shrink: 0;
}
.quick-icon.blue {
  background: var(--feishu-soft);
  color: var(--feishu);
}
.quick-icon.green {
  background: var(--brand-soft);
  color: var(--brand-dark);
}
.quick-action strong {
  display: block;
  font-size: 13px;
  line-height: 1.45;
}
.quick-action small {
  display: block;
  margin-top: 1px;
  font-size: 11.5px;
  color: var(--text-muted);
}
.feishu-quick-foot {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}
@media (max-width: 1180px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .dashboard-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .dashboard-side {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
  .dashboard-side > :last-child {
    grid-column: 1 / -1;
  }
}
@media (max-width: 780px) {
  .stats-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    margin-top: 16px;
  }
  .dashboard-side {
    grid-template-columns: minmax(0, 1fr);
  }
  .dashboard-side > :last-child {
    grid-column: auto;
  }
  .latest-draft {
    grid-template-columns: minmax(0, 1fr);
  }
  .latest-cover {
    max-width: 420px;
  }
  .hero-actions {
    width: 100%;
  }
  .hero-actions .btn-primary {
    width: 100%;
  }
  .hero-actions-row {
    justify-content: flex-start;
  }
  .section-meta {
    justify-content: flex-start;
  }
  .run-row {
    flex-wrap: wrap;
  }
  .run-row .text-link {
    margin-left: 0;
  }
}
@media (max-width: 560px) {
  .stats-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .latest-actions .btn {
    flex: 1 1 auto;
  }
}
</style>
