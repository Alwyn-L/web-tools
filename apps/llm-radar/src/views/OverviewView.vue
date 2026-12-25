<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import NewsPanel from '../components/NewsPanel.vue'
import { state } from '../store/llmStore.js'
import { formatDisplayDate, getCountryMeta, rankByCapability } from '../utils/llm.js'

const companyMap = computed(
  () => new Map(state.companies.map((company) => [company.id, company]))
)

const cnCount = computed(
  () => state.companies.filter((company) => company.country === 'CN').length
)
const usCount = computed(
  () => state.companies.filter((company) => company.country === 'US').length
)

const topModels = computed(() =>
  rankByCapability(state.models)
    .slice(0, 3)
    .map((model) => ({
      ...model,
      companyName: companyMap.value.get(model.companyId)?.name || model.companyId,
      country: getCountryMeta(model.country)
    }))
)

const moduleCards = computed(() => [
  {
    to: '/countries',
    index: '01',
    eyebrow: '国家维度',
    title: '国家分类版图',
    description:
      '严格按照中国、美国两大阵营分组，查看头部大模型公司、核心模型产品、公司简介与代表模型评测表现。',
    stat: `${cnCount.value} 家中国公司 · ${usCount.value} 家美国公司`,
    accent: 'accent-country',
    action: '查看国家版图'
  },
  {
    to: '/benchmarks',
    index: '02',
    eyebrow: '评测维度',
    title: '模型测评榜单',
    description: `围绕 ${state.benchmarks.map((benchmark) => benchmark.name).join('、')} 等 2026 主流基准，按维度切换查看模型得分、排名、口径备注与测评时间。`,
    stat: `${state.benchmarks.length} 个基准 · ${state.models.length} 款代表模型`,
    accent: 'accent-benchmark',
    action: '进入测评榜单'
  },
  {
    to: '/capabilities',
    index: '03',
    eyebrow: '能力维度',
    title: '综合能力分层',
    description:
      '依据综合评分划分 S / A / B 三个能力层级，展示核心优势与适用场景，支持最多 3 款模型雷达横向对比。',
    stat: `${state.capabilityTiers.length} 个能力层级 · 支持横向对比`,
    accent: 'accent-capability',
    action: '查看能力分层'
  }
])
</script>

<template>
  <div class="overview-page">
    <div class="container">
      <!-- Hero 区域 -->
      <section class="hero">
        <div class="hero-copy">
          <span class="hero-eyebrow">
            <span class="pulse-dot" aria-hidden="true"></span>
            {{ state.meta?.version || '2026.12' }} 行业数据快照 · 中美双视角
          </span>
          <h1>
            中美头部大模型公司
            <span class="hero-highlight">全景洞察</span>
          </h1>
          <p class="hero-sub">
            从国家分布、权威评测基准到综合能力分层，一站式查看中美头部大模型公司、核心模型产品与实力对比，把握行业格局与能力差异。
          </p>
          <div class="hero-actions">
            <RouterLink to="/countries" class="btn btn-primary">
              探索国家版图
              <span aria-hidden="true">→</span>
            </RouterLink>
            <RouterLink to="/benchmarks" class="btn">查看测评榜单</RouterLink>
          </div>
          <div class="hero-meta">
            <span>数据快照 {{ state.meta?.snapshot || '—' }}</span>
            <span class="dot">·</span>
            <span>{{ state.news.length }} 条最新行业动态</span>
            <span class="dot">·</span>
            <span>本地浏览器渲染</span>
          </div>
        </div>

        <div class="hero-visual" aria-hidden="true">
          <div class="visual-orbit orbit-outer"></div>
          <div class="visual-orbit orbit-mid"></div>
          <div class="visual-core">
            <span>LLM</span>
            <small>RADAR</small>
          </div>
          <div class="visual-node node-cn">
            <span class="node-code is-cn">CN</span>
            <strong>中国 · {{ cnCount }} 家</strong>
          </div>
          <div class="visual-node node-us">
            <span class="node-code is-us">US</span>
            <strong>美国 · {{ usCount }} 家</strong>
          </div>
          <div class="visual-sweep"></div>
        </div>
      </section>

      <!-- 指标概览 -->
      <section class="stat-grid" aria-label="数据概览">
        <div class="stat-card">
          <div class="stat-label">头部大模型公司</div>
          <div class="stat-value">{{ state.companies.length }}<small>家</small></div>
          <div class="stat-foot">中国 {{ cnCount }} 家 · 美国 {{ usCount }} 家</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">代表评测模型</div>
          <div class="stat-value">{{ state.models.length }}<small>款</small></div>
          <div class="stat-foot">覆盖中美全部入选公司</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">权威测评基准</div>
          <div class="stat-value">{{ state.benchmarks.length }}<small>项</small></div>
          <div class="stat-foot">{{ state.benchmarks.map((b) => b.name).join(' / ') }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">综合能力层级</div>
          <div class="stat-value">{{ state.capabilityTiers.length }}<small>级</small></div>
          <div class="stat-foot">S 旗舰 / A 进阶 / B 专精</div>
        </div>
      </section>

      <!-- 三大分类模块入口 -->
      <section class="modules-section" aria-label="分类模块">
        <div class="section-head">
          <div>
            <span class="eyebrow">分类洞察</span>
            <h2>三大维度，快速理解竞争格局</h2>
          </div>
        </div>
        <div class="module-grid">
          <RouterLink
            v-for="card in moduleCards"
            :key="card.to"
            :to="card.to"
            class="module-card"
            :class="card.accent"
          >
            <div class="module-top">
              <span class="module-index">{{ card.index }}</span>
              <span class="module-eyebrow">{{ card.eyebrow }}</span>
            </div>
            <h3>{{ card.title }}</h3>
            <p>{{ card.description }}</p>
            <div class="module-foot">
              <span class="module-stat">{{ card.stat }}</span>
              <span class="module-action">
                {{ card.action }}
                <span aria-hidden="true">→</span>
              </span>
            </div>
          </RouterLink>
        </div>
      </section>

      <!-- 综合能力 TOP 3 + 最新动态 -->
      <div class="overview-grid">
        <section class="top-section" aria-label="综合能力前列模型">
          <div class="section-head">
            <div>
              <span class="eyebrow">能力速览</span>
              <h2>综合能力 Top 3</h2>
            </div>
            <RouterLink to="/capabilities" class="section-link">
              查看完整分层 →
            </RouterLink>
          </div>
          <div class="podium-list">
            <article v-for="model in topModels" :key="model.id" class="podium-item">
              <div class="podium-rank" :class="`rank-${model.capabilityRank}`">
                0{{ model.capabilityRank }}
              </div>
              <div class="podium-main">
                <div class="podium-title-row">
                  <h3>{{ model.name }}</h3>
                  <span class="tier-badge" :class="`is-${model.capability.tier}`">
                    {{ model.capability.tier }} 级 · {{ model.capability.tier === 'S' ? '旗舰领跑' : model.capability.tier === 'A' ? '主力进阶' : '场景专精' }}
                  </span>
                </div>
                <div class="podium-meta">
                  <span>{{ model.companyName }}</span>
                  <span class="country-badge" :class="model.country.className">
                    {{ model.country.label }}
                  </span>
                  <span class="podium-date">发布 {{ formatDisplayDate(model.releaseDate) }}</span>
                </div>
                <p class="podium-summary">{{ model.capability.summary }}</p>
              </div>
              <div class="podium-score">
                <span class="score-number">{{ model.capability.score }}</span>
                <span class="score-label">综合评分</span>
              </div>
            </article>
          </div>
        </section>

        <NewsPanel />
      </div>
    </div>
  </div>
</template>

<style scoped>
.overview-page {
  padding: 26px 0 10px;
}

/* Hero */
.hero {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 0.75fr);
  align-items: center;
  gap: 28px;
  padding: 34px 36px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background:
    radial-gradient(600px 260px at 88% 10%, rgba(224, 69, 90, 0.09), transparent 65%),
    radial-gradient(700px 320px at 12% 100%, rgba(37, 99, 235, 0.1), transparent 65%),
    var(--surface);
  box-shadow: var(--shadow-md);
  overflow: hidden;
}

.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 11px;
  border: 1px solid rgba(59, 91, 219, 0.18);
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary-strong);
  font-size: 11.5px;
  font-weight: 650;
}

.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 3px rgba(59, 91, 219, 0.16);
  animation: pulse 2.2s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    box-shadow: 0 0 0 3px rgba(59, 91, 219, 0.16);
  }
  50% {
    box-shadow: 0 0 0 6px rgba(59, 91, 219, 0.06);
  }
}

.hero h1 {
  margin-top: 16px;
  font-size: clamp(30px, 4.2vw, 46px);
  font-weight: 780;
  letter-spacing: -0.03em;
  line-height: 1.18;
  color: var(--ink);
}

.hero-highlight {
  background: linear-gradient(100deg, #3b5bdb 10%, #6d5bd0 48%, #e0455a 92%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero-sub {
  max-width: 620px;
  margin-top: 14px;
  color: var(--muted);
  font-size: 14.5px;
  line-height: 1.8;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}

.hero-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-top: 20px;
  color: var(--muted-2);
  font-size: 11.5px;
}

.hero-meta .dot {
  color: #cbd3e1;
}

/* Hero 装饰视觉 */
.hero-visual {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
}

.visual-orbit {
  position: absolute;
  border-radius: 50%;
  border: 1px dashed rgba(59, 91, 219, 0.24);
}

.orbit-outer {
  width: 226px;
  height: 226px;
  animation: spin-slow 26s linear infinite;
}

.orbit-mid {
  width: 158px;
  height: 158px;
  border-style: solid;
  border-color: rgba(224, 69, 90, 0.16);
}

.visual-core {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 96px;
  border-radius: 50%;
  border: 1px solid rgba(59, 91, 219, 0.22);
  background: linear-gradient(145deg, #ffffff, #eef2ff);
  box-shadow:
    0 14px 36px rgba(59, 91, 219, 0.18),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  color: var(--primary-strong);
}

.visual-core span {
  font-size: 21px;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.visual-core small {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.22em;
  color: var(--muted);
}

.visual-node {
  position: absolute;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: var(--shadow-sm);
  font-size: 11px;
  white-space: nowrap;
}

.visual-node strong {
  font-weight: 650;
  color: var(--ink-2);
}

.node-code {
  padding: 1px 6px;
  border-radius: 5px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
}

.node-code.is-cn {
  background: var(--cn-soft);
  color: var(--cn);
}

.node-code.is-us {
  background: var(--us-soft);
  color: var(--us);
}

.node-cn {
  top: 18px;
  left: 4px;
}

.node-us {
  right: 0;
  bottom: 22px;
}

.visual-sweep {
  position: absolute;
  z-index: 1;
  width: 226px;
  height: 226px;
  border-radius: 50%;
  background: conic-gradient(from 0deg, rgba(59, 91, 219, 0.16), transparent 30%);
  animation: spin-slow 8s linear infinite;
}

@keyframes spin-slow {
  to {
    transform: rotate(360deg);
  }
}

/* 指标卡 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-top: 18px;
}

.stat-card {
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.stat-label {
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 600;
}

.stat-value {
  margin-top: 4px;
  font-family: var(--font-mono);
  font-size: 30px;
  font-weight: 750;
  letter-spacing: -0.03em;
  color: var(--ink);
  line-height: 1.2;
}

.stat-value small {
  margin-left: 3px;
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}

.stat-foot {
  margin-top: 6px;
  color: var(--muted-2);
  font-size: 11px;
  line-height: 1.5;
}

/* 分类模块 */
.modules-section {
  margin-top: 30px;
}

.section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 14px;
}

.section-head h2 {
  margin-top: 4px;
  font-size: 20px;
  font-weight: 750;
  letter-spacing: -0.02em;
}

.section-link {
  color: var(--primary-strong);
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
}

.section-link:hover {
  text-decoration: underline;
}

.module-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.module-card {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease,
    border-color 0.2s ease;
}

.module-card::after {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: var(--primary-soft);
  filter: blur(26px);
  opacity: 0.8;
  pointer-events: none;
}

.module-card.accent-country::after {
  background: #ffe7ea;
}

.module-card.accent-benchmark::after {
  background: #e7ecff;
}

.module-card.accent-capability::after {
  background: #e2f7f3;
}

.module-card:hover {
  transform: translateY(-4px);
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
}

.module-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.module-index {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--muted-2);
}

.module-eyebrow {
  color: var(--primary-strong);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.module-card h3 {
  margin-top: 12px;
  font-size: 18px;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.module-card p {
  margin-top: 8px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.75;
  flex: 1;
}

.module-foot {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px dashed var(--border);
}

.module-stat {
  color: var(--muted);
  font-size: 11.5px;
}

.module-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--primary-strong);
  font-size: 12.5px;
  font-weight: 700;
}

.module-card:hover .module-action {
  gap: 8px;
}

.module-action {
  transition: gap 0.18s ease;
}

/* 总览主体网格 */
.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  align-items: start;
  gap: 18px;
  margin-top: 30px;
}

.top-section {
  min-width: 0;
}

.podium-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.podium-item {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.podium-item:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
}

.podium-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 12px;
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 750;
}

.podium-rank.rank-1 {
  background: var(--gold-soft);
  color: var(--gold);
}

.podium-rank.rank-2 {
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.podium-rank.rank-3 {
  background: var(--teal-soft);
  color: var(--teal);
}

.podium-main {
  min-width: 0;
  flex: 1;
}

.podium-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.podium-title-row h3 {
  font-size: 15.5px;
  font-weight: 720;
  letter-spacing: -0.01em;
}

.podium-title-row .tier-badge {
  font-size: 10.5px;
  padding: 1px 8px;
}

.podium-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-top: 4px;
  color: var(--muted);
  font-size: 11.5px;
}

.podium-meta .country-badge {
  font-size: 10.5px;
  padding: 0 7px;
}

.podium-date {
  color: var(--muted-2);
  font-size: 11px;
}

.podium-summary {
  margin-top: 7px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
}

.podium-score {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex-shrink: 0;
  padding-left: 6px;
}

.score-number {
  font-family: var(--font-mono);
  font-size: 24px;
  font-weight: 760;
  letter-spacing: -0.02em;
  color: var(--ink);
  line-height: 1.15;
}

.score-label {
  color: var(--muted-2);
  font-size: 10px;
}

@media (max-width: 1080px) {
  .hero {
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 0.8fr);
    padding: 28px;
  }

  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .module-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero-visual {
    display: none;
  }

  .hero {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .overview-page {
    padding-top: 16px;
  }

  .hero {
    padding: 20px 16px;
    border-radius: 18px;
  }

  .hero h1 {
    font-size: 27px;
  }

  .hero-sub {
    font-size: 13px;
  }

  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .stat-card {
    padding: 13px;
  }

  .stat-value {
    font-size: 24px;
  }

  .podium-item {
    padding: 13px;
    gap: 10px;
  }

  .podium-score {
    display: none;
  }

  .section-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }
}
</style>
