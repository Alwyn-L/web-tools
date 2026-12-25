<script setup>
import { computed, ref } from 'vue'
import { state } from '../store/llmStore.js'
import {
  formatDisplayDate,
  formatScore,
  getCountryMeta,
  rankByBenchmark
} from '../utils/llm.js'

const activeId = ref(state.benchmarks[0]?.id || 'aa-index')

const companyMap = computed(
  () => new Map(state.companies.map((company) => [company.id, company]))
)

const activeBenchmark = computed(
  () =>
    state.benchmarks.find((benchmark) => benchmark.id === activeId.value) ||
    state.benchmarks[0]
)

const ranking = computed(() =>
  rankByBenchmark(state.models, activeBenchmark.value?.id).map((model) => ({
    ...model,
    companyName: companyMap.value.get(model.companyId)?.name || model.companyId,
    country: getCountryMeta(model.country),
    scoreNote: model.scoreNotes?.[activeBenchmark.value?.id] || ''
  }))
)

const missingModels = computed(() =>
  state.models.filter((model) => !ranking.value.some((item) => item.id === model.id))
)

const rankingStats = computed(() => {
  const list = ranking.value
  if (!list.length) {
    return { leader: null, average: '0.0', count: 0, topScore: 0 }
  }
  const total = list.reduce((sum, item) => sum + item.score, 0)
  return {
    leader: list[0],
    average: (total / list.length).toFixed(1),
    count: list.length,
    topScore: list[0].score
  }
})

function selectBenchmark(id) {
  if (activeId.value !== id) {
    activeId.value = id
  }
}

function barWidth(score) {
  const max = activeBenchmark.value?.maxScore || 100
  return `${Math.min(100, Math.max(0, (Number(score) / max) * 100))}%`
}
</script>

<template>
  <div class="benchmarks-page">
    <div class="container">
      <header class="page-head">
        <span class="eyebrow">维度二 · 模型测评</span>
        <h1 class="page-title">主流权威基准测评榜单</h1>
        <p class="page-sub">
          基于 {{ state.benchmarks.map((benchmark) => benchmark.name).join('、') }} 等 2026 年主流大模型测评基准，按维度查看各代表模型的测评得分、排名、口径备注与测评时间，支持一键切换不同评测维度。
        </p>
      </header>

      <!-- 评测维度切换 -->
      <div class="benchmark-tabs" role="tablist" aria-label="选择评测基准">
        <button
          v-for="benchmark in state.benchmarks"
          :key="benchmark.id"
          type="button"
          role="tab"
          class="benchmark-tab"
          :class="{ 'is-active': benchmark.id === activeBenchmark.id }"
          :aria-selected="benchmark.id === activeBenchmark.id"
          @click="selectBenchmark(benchmark.id)"
        >
          <span class="tab-name">{{ benchmark.name }}</span>
          <span class="tab-category">{{ benchmark.category }}</span>
        </button>
      </div>

      <!-- 当前基准说明 -->
      <section class="benchmark-detail" aria-live="polite">
        <div class="detail-main">
          <div class="detail-title-row">
            <h2>{{ activeBenchmark.name }}</h2>
            <span class="badge tag-soft">{{ activeBenchmark.category }}</span>
            <span class="badge tag">测评时间 {{ formatDisplayDate(activeBenchmark.evalDate) }}</span>
          </div>
          <p class="detail-fullname">{{ activeBenchmark.fullName }}</p>
          <p class="detail-desc">{{ activeBenchmark.description }}</p>
        </div>
        <div class="detail-stats">
          <div class="mini-stat">
            <span>当前榜首</span>
            <strong>{{ rankingStats.leader?.name || '—' }}</strong>
            <em>{{ formatScore(rankingStats.leader?.score) }} 分</em>
          </div>
          <div class="mini-stat">
            <span>参评模型</span>
            <strong>{{ rankingStats.count }} 款</strong>
            <em>满分 {{ activeBenchmark.maxScore }}</em>
          </div>
          <div class="mini-stat">
            <span>平均得分</span>
            <strong>{{ rankingStats.average }}</strong>
            <em>来源：{{ activeBenchmark.source }}</em>
          </div>
        </div>
      </section>

      <!-- 排名表格 -->
      <section class="ranking-card" :aria-label="`${activeBenchmark.name} 排名`">
        <header class="ranking-head">
          <div>
            <h2>{{ activeBenchmark.name }} 模型排名</h2>
            <p>
              共 {{ ranking.length }} 款中美代表模型已公开该维度成绩 · 测评时间
              {{ activeBenchmark.evalDate }} · 按得分从高到低排序
            </p>
          </div>
          <div class="legend-note">
            <span class="legend-dot cn"></span>中国
            <span class="legend-dot us"></span>美国
          </div>
        </header>

        <div class="table-wrap">
          <table class="ranking-table">
            <thead>
              <tr>
                <th scope="col" class="col-rank">排名</th>
                <th scope="col">模型 / 公司</th>
                <th scope="col">国家</th>
                <th scope="col" class="col-score">测评得分</th>
                <th scope="col" class="col-gap">与榜首差</th>
                <th scope="col" class="col-date">测评时间</th>
              </tr>
            </thead>
            <TransitionGroup name="list" tag="tbody">
              <tr
                v-for="item in ranking"
                :key="`${activeBenchmark.id}-${item.id}`"
                class="ranking-row"
                :class="{ 'is-top3': item.rank <= 3 }"
              >
                <td class="col-rank">
                  <span class="rank-badge" :class="`rank-${item.rank}`">
                    {{ item.rank }}
                  </span>
                </td>
                <td>
                  <div class="model-cell">
                    <strong>{{ item.name }}</strong>
                    <div class="model-sub">
                      <span>{{ item.companyName }}</span>
                      <span class="sub-dot">·</span>
                      <span>{{ item.modelType }}</span>
                    </div>
                    <span v-if="item.scoreNote" class="score-note">{{ item.scoreNote }}</span>
                  </div>
                </td>
                <td>
                  <span class="country-badge" :class="item.country.className">
                    {{ item.country.label }}
                  </span>
                </td>
                <td class="col-score">
                  <div class="score-cell">
                    <span class="score-value">{{ formatScore(item.score) }}</span>
                    <div class="score-bar" aria-hidden="true">
                      <span
                        class="score-bar-fill"
                        :class="item.country.className"
                        :style="{ width: barWidth(item.score) }"
                      ></span>
                    </div>
                  </div>
                </td>
                <td class="col-gap">
                  <span v-if="item.rank === 1" class="leader-chip">榜首</span>
                  <span v-else class="gap-value">-{{ item.gapToLeader }}</span>
                </td>
                <td class="col-date">{{ formatDisplayDate(activeBenchmark.evalDate) }}</td>
              </tr>
            </TransitionGroup>
          </table>
        </div>

        <footer class="ranking-foot">
          数据说明：分值为官方发布与 Artificial Analysis / Vals AI 等公开评测的整理结果，不同模型版本、思考档位与 Agent 框架会导致结果差异，非官方实时榜单。
          <template v-if="missingModels.length">
            当前维度未公开成绩：{{ missingModels.map((model) => model.name).join('、') }}（不计入排名）。
          </template>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.benchmarks-page {
  padding: 26px 0 12px;
}

.benchmark-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  overflow-x: auto;
  padding-bottom: 4px;
}

.benchmark-tab {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 128px;
  padding: 11px 15px;
  border: 1px solid var(--border);
  border-radius: 13px;
  background: var(--surface);
  color: var(--ink-2);
  text-align: left;
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    background-color 0.18s ease,
    transform 0.18s ease;
}

.benchmark-tab:hover {
  border-color: var(--border-strong);
  transform: translateY(-1px);
  box-shadow: var(--shadow-sm);
}

.benchmark-tab.is-active {
  border-color: rgba(59, 91, 219, 0.55);
  background: linear-gradient(145deg, #455fe0, #3b5bdb);
  color: #ffffff;
  box-shadow: 0 8px 20px rgba(59, 91, 219, 0.26);
}

.tab-name {
  font-family: var(--font-mono);
  font-size: 13.5px;
  font-weight: 750;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.tab-category {
  font-size: 10.5px;
  font-weight: 550;
  color: var(--muted);
  white-space: nowrap;
}

.benchmark-tab.is-active .tab-category {
  color: rgba(255, 255, 255, 0.8);
}

.benchmark-detail {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background:
    linear-gradient(120deg, rgba(59, 91, 219, 0.04), transparent 55%),
    var(--surface);
  box-shadow: var(--shadow-sm);
}

.detail-main {
  min-width: 0;
  flex: 1;
}

.detail-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.detail-title-row h2 {
  font-size: 19px;
  font-weight: 760;
  letter-spacing: -0.01em;
}

.detail-fullname {
  margin-top: 3px;
  color: var(--muted-2);
  font-family: var(--font-mono);
  font-size: 11px;
}

.detail-desc {
  margin-top: 8px;
  max-width: 660px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.75;
}

.detail-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  min-width: 380px;
}

.mini-stat {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface-2);
}

.mini-stat span {
  color: var(--muted-2);
  font-size: 10px;
}

.mini-stat strong {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mini-stat em {
  font-style: normal;
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ranking-card {
  margin-top: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}

.ranking-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border);
}

.ranking-head h2 {
  font-size: 16px;
  font-weight: 730;
  letter-spacing: -0.01em;
}

.ranking-head p {
  margin-top: 3px;
  color: var(--muted);
  font-size: 11.5px;
}

.legend-note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 11px;
  white-space: nowrap;
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.legend-dot.cn {
  background: var(--cn);
}

.legend-dot.us {
  background: var(--us);
  margin-left: 6px;
}

.table-wrap {
  overflow-x: auto;
}

.ranking-table {
  width: 100%;
  min-width: 780px;
  border-collapse: collapse;
  font-size: 12.5px;
}

.ranking-table th {
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--muted);
  font-size: 11px;
  font-weight: 650;
  text-align: left;
  white-space: nowrap;
}

.ranking-table td {
  padding: 11px 16px;
  border-bottom: 1px solid #eef1f6;
  vertical-align: middle;
}

.ranking-row {
  transition: background-color 0.16s ease;
}

/* 切换基准维度时立即隐藏离场行，避免新旧排名短暂共存 */
.ranking-row.list-leave-active {
  display: none;
}

.ranking-row:hover {
  background: #fafbff;
}

.ranking-row.is-top3 {
  background: linear-gradient(90deg, rgba(255, 247, 232, 0.55), transparent 45%);
}

.ranking-row.is-top3:hover {
  background: linear-gradient(90deg, rgba(255, 247, 232, 0.85), #fafbff 50%);
}

.col-rank {
  width: 74px;
  text-align: center !important;
}

.rank-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  background: var(--bg-soft);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 700;
}

.rank-badge.rank-1 {
  background: var(--gold-soft);
  color: var(--gold);
}

.rank-badge.rank-2 {
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.rank-badge.rank-3 {
  background: var(--teal-soft);
  color: var(--teal);
}

.model-cell strong {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
}

.model-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}

.sub-dot {
  color: var(--muted-2);
}

.score-note {
  display: block;
  margin-top: 3px;
  color: var(--muted-2);
  font-size: 10px;
  line-height: 1.45;
}

.col-score {
  width: 230px;
}

.score-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}

.score-value {
  min-width: 36px;
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 750;
  color: var(--ink);
}

.score-bar {
  flex: 1;
  height: 7px;
  border-radius: 999px;
  background: var(--bg-soft);
  overflow: hidden;
}

.score-bar-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--us);
  transition: width 0.45s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.score-bar-fill.is-cn {
  background: var(--cn);
}

.col-gap {
  width: 98px;
  text-align: center !important;
}

.gap-value {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.leader-chip {
  display: inline-flex;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--gold-soft);
  color: var(--gold);
  font-size: 10.5px;
  font-weight: 700;
}

.col-date {
  width: 108px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11.5px;
  white-space: nowrap;
}

.ranking-foot {
  padding: 12px 20px;
  border-top: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--muted-2);
  font-size: 11px;
  line-height: 1.65;
}

@media (max-width: 1080px) {
  .benchmark-detail {
    flex-direction: column;
  }

  .detail-stats {
    min-width: 0;
  }
}

@media (max-width: 640px) {
  .benchmarks-page {
    padding-top: 16px;
  }

  .benchmark-tab {
    min-width: 112px;
    padding: 9px 12px;
  }

  .benchmark-detail {
    padding: 14px;
  }

  .detail-stats {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .mini-stat {
    padding: 7px 8px;
  }

  .ranking-head {
    flex-direction: column;
    align-items: flex-start;
    padding: 14px;
  }

  .ranking-table th,
  .ranking-table td {
    padding: 10px 12px;
  }

  .ranking-foot {
    padding: 10px 14px;
  }
}
</style>
