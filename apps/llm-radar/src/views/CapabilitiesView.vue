<script setup>
import { computed, ref } from 'vue'
import ModelCompare from '../components/ModelCompare.vue'
import { showToast, state } from '../store/llmStore.js'
import {
  formatDisplayDate,
  getCountryMeta,
  groupByTier,
  rankByCapability
} from '../utils/llm.js'

const MAX_COMPARE = 3
const activeTier = ref('all')
const selectedIds = ref([])
const compareOpen = ref(false)

const companyMap = computed(
  () => new Map(state.companies.map((company) => [company.id, company]))
)

const rankedModels = computed(() =>
  rankByCapability(state.models).map((model) => ({
    ...model,
    companyName: companyMap.value.get(model.companyId)?.name || model.companyId,
    countryMeta: getCountryMeta(model.country)
  }))
)

const tierGroups = computed(() =>
  groupByTier(rankedModels.value, state.capabilityTiers).map((group) => ({
    ...group,
    models: group.models.map((model) => ({
      ...model,
      companyName: companyMap.value.get(model.companyId)?.name || model.companyId,
      countryMeta: getCountryMeta(model.country)
    }))
  }))
)

const visibleGroups = computed(() => {
  if (activeTier.value === 'all') {
    return tierGroups.value
  }
  return tierGroups.value.filter((group) => group.id === activeTier.value)
})

const tierFilterCounts = computed(() => {
  const map = new Map(tierGroups.value.map((group) => [group.id, group.count]))
  return {
    all: state.models.length,
    ...Object.fromEntries(map.entries())
  }
})

const tierFilteredLegend = computed(() => state.capabilityTiers)

const selectedModels = computed(() =>
  selectedIds.value
    .map((id) => rankedModels.value.find((model) => model.id === id))
    .filter(Boolean)
)

function selectTier(id) {
  activeTier.value = id
}

function isSelected(id) {
  return selectedIds.value.includes(id)
}

function toggleCompare(model) {
  if (isSelected(model.id)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== model.id)
    return
  }
  if (selectedIds.value.length >= MAX_COMPARE) {
    showToast(`最多同时对比 ${MAX_COMPARE} 个模型，请先移除已选模型`, 'error', 2800)
    return
  }
  selectedIds.value = [...selectedIds.value, model.id]
}

function removeSelected(id) {
  selectedIds.value = selectedIds.value.filter((item) => item !== id)
}

function clearSelected() {
  selectedIds.value = []
  compareOpen.value = false
}

function openCompare() {
  if (!selectedIds.value.length) {
    showToast('请先选择至少 1 个模型加入对比', 'error', 2400)
    return
  }
  compareOpen.value = true
}

function selectionColor(id) {
  const index = selectedIds.value.indexOf(id)
  return ['#3b5bdb', '#e0455a', '#0f9e8e'][index % 3]
}
</script>

<template>
  <div class="capabilities-page">
    <div class="container">
      <header class="page-head">
        <span class="eyebrow">维度三 · 综合能力</span>
        <h1 class="page-title">模型综合能力分层与对比</h1>
        <p class="page-sub">
          根据综合性能表现划分 S 旗舰领跑级、A 主力进阶级、B 场景专精级三个能力层级，展示综合能力评分、核心优势领域与适用场景，支持最多 3 款模型加入对比并生成多维雷达图。
        </p>
      </header>

      <!-- 层级筛选 -->
      <div class="tier-filter" role="tablist" aria-label="筛选能力层级">
        <button
          type="button"
          role="tab"
          class="filter-btn"
          :class="{ 'is-active': activeTier === 'all' }"
          :aria-selected="activeTier === 'all'"
          @click="selectTier('all')"
        >
          <span>全部层级</span>
          <em>{{ tierFilterCounts.all }}</em>
        </button>
        <button
          v-for="tier in state.capabilityTiers"
          :key="tier.id"
          type="button"
          role="tab"
          class="filter-btn"
          :class="[{ 'is-active': activeTier === tier.id }, `tier-${tier.id}`]"
          :aria-selected="activeTier === tier.id"
          @click="selectTier(tier.id)"
        >
          <span class="filter-tier-badge" :class="`is-${tier.id}`">{{ tier.id }}</span>
          <span>{{ tier.name }}</span>
          <em>{{ tierFilterCounts[tier.id] }}</em>
        </button>
      </div>

      <!-- 层级说明条 -->
      <div class="tier-legend">
        <article
          v-for="tier in tierFilteredLegend"
          :key="tier.id"
          class="tier-legend-card"
          :class="[`tier-${tier.id}`, { 'is-current': activeTier === 'all' || activeTier === tier.id }]"
        >
          <div class="legend-head">
            <span class="tier-badge" :class="`is-${tier.id}`">{{ tier.id }} 级</span>
            <strong>{{ tier.name }}</strong>
            <span class="legend-range">{{ tier.range }}</span>
          </div>
          <p>{{ tier.description }}</p>
        </article>
      </div>

      <!-- 层级分组模型卡片 -->
      <Transition name="page" mode="out-in">
        <div :key="activeTier" class="tier-groups">
          <section
            v-for="group in visibleGroups"
            :key="group.id"
            class="tier-group"
            :aria-label="`${group.name}模型列表`"
          >
            <header class="tier-group-head">
              <div class="tier-title">
                <span class="tier-big-badge" :class="`is-${group.id}`">{{ group.id }}</span>
                <div>
                  <h2>{{ group.name }}</h2>
                  <p>{{ group.range }} · 共 {{ group.count }} 款模型</p>
                </div>
              </div>
              <span class="tier-count-chip">{{ group.count }} 款</span>
            </header>

            <div v-if="group.models.length" class="model-grid">
              <article
                v-for="model in group.models"
                :key="model.id"
                class="cap-card"
                :class="{ 'is-selected': isSelected(model.id) }"
              >
                <header class="cap-head">
                  <div class="cap-title">
                    <h3>{{ model.name }}</h3>
                    <div class="cap-sub">
                      <span>{{ model.companyName }}</span>
                      <span class="sub-dot">·</span>
                      <span>{{ model.modelType }}</span>
                    </div>
                  </div>
                  <span class="country-badge" :class="model.countryMeta.className">
                    {{ model.countryMeta.label }}
                  </span>
                </header>

                <div class="cap-score-row">
                  <div class="cap-score-main">
                    <span class="cap-score-value">{{ model.capability.score }}</span>
                    <span class="cap-score-label">综合评分</span>
                  </div>
                  <div class="cap-score-side">
                    <span class="tier-badge" :class="`is-${model.capability.tier}`">
                      {{ model.capability.tier }} 级 · {{ group.name }}
                    </span>
                    <span class="cap-rank">综合排名 #{{ model.capabilityRank }}</span>
                  </div>
                </div>

                <p class="cap-summary">{{ model.capability.summary }}</p>

                <div class="cap-block">
                  <div class="cap-label">核心优势领域</div>
                  <div class="chips">
                    <span
                      v-for="strength in model.capability.strengths"
                      :key="strength"
                      class="tag tag-soft"
                    >
                      {{ strength }}
                    </span>
                  </div>
                </div>

                <div class="cap-block">
                  <div class="cap-label">适用场景</div>
                  <div class="chips">
                    <span v-for="scenario in model.capability.scenarios" :key="scenario" class="tag">
                      {{ scenario }}
                    </span>
                  </div>
                </div>

                <footer class="cap-foot">
                  <div class="cap-facts">
                    <span class="badge" :class="model.openSource ? 'tag-open' : 'tag-closed'">
                      {{ model.openSource ? '开源' : '闭源' }}
                    </span>
                    <span class="fact-text">上下文 {{ model.contextWindow }}</span>
                    <span class="fact-text">发布 {{ formatDisplayDate(model.releaseDate) }}</span>
                  </div>
                  <button
                    type="button"
                    class="btn btn-sm compare-toggle"
                    :class="{ 'btn-primary': isSelected(model.id), 'btn-soft': !isSelected(model.id) }"
                    :aria-pressed="isSelected(model.id)"
                    @click="toggleCompare(model)"
                  >
                    {{
                      isSelected(model.id)
                        ? '已加入对比'
                        : selectedIds.length >= MAX_COMPARE
                          ? '对比已满'
                          : '加入对比'
                    }}
                  </button>
                </footer>
              </article>
            </div>
            <p v-else class="empty-tier">当前层级暂无参评模型</p>
          </section>
        </div>
      </Transition>

      <!-- 对比操作栏 -->
      <Transition name="banner">
        <div v-if="selectedIds.length" class="compare-bar" role="region" aria-label="模型对比栏">
          <div class="compare-bar-info">
            <span class="compare-bar-title">已选 {{ selectedIds.length }} / {{ MAX_COMPARE }} 款模型</span>
            <div class="compare-bar-chips">
              <span
                v-for="model in selectedModels"
                :key="model.id"
                class="compare-chip"
              >
                <span class="chip-dot" :style="{ background: selectionColor(model.id) }"></span>
                {{ model.name }}
                <button
                  type="button"
                  class="chip-remove"
                  :aria-label="`移除 ${model.name}`"
                  @click="removeSelected(model.id)"
                >
                  ×
                </button>
              </span>
            </div>
          </div>
          <div class="compare-bar-actions">
            <button type="button" class="btn btn-sm" @click="clearSelected">清空</button>
            <button type="button" class="btn btn-primary btn-sm" @click="openCompare">
              查看对比{{ selectedIds.length >= 2 ? '（雷达图）' : '' }}
            </button>
          </div>
        </div>
      </Transition>

      <p class="data-note">
        说明：综合能力评分为综合各基准表现、工程可用性与生态成熟度整理的演示参考分；点击「加入对比」可选择最多 3 款模型横向对比。
      </p>
    </div>

    <ModelCompare
      :open="compareOpen"
      :selected="selectedModels"
      :benchmarks="state.benchmarks"
      @close="compareOpen = false"
      @remove="removeSelected"
      @clear="clearSelected"
    />
  </div>
</template>

<style scoped>
.capabilities-page {
  padding: 26px 0 12px;
}

.tier-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.filter-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 36px;
  padding: 0 13px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 600;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease,
    color 0.18s ease,
    box-shadow 0.18s ease;
}

.filter-btn em {
  font-style: normal;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--bg-soft);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
}

.filter-btn:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}

.filter-btn.is-active {
  border-color: rgba(59, 91, 219, 0.45);
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.filter-btn.is-active em {
  background: #ffffff;
  color: var(--primary-strong);
}

.filter-tier-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 750;
}

.filter-tier-badge.is-S {
  background: var(--gold-soft);
  color: var(--gold);
}

.filter-tier-badge.is-A {
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.filter-tier-badge.is-B {
  background: var(--teal-soft);
  color: var(--teal);
}

.tier-legend {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 22px;
}

.tier-legend-card {
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 13px;
  background: var(--surface);
  transition:
    opacity 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.tier-legend-card:not(.is-current) {
  opacity: 0.58;
}

.tier-legend-card.is-current {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}

.legend-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}

.legend-head strong {
  font-size: 12.5px;
  font-weight: 700;
}

.legend-range {
  margin-left: auto;
  color: var(--muted-2);
  font-family: var(--font-mono);
  font-size: 10px;
}

.tier-legend-card p {
  margin-top: 6px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.65;
}

.tier-groups {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.tier-group {
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface-2);
}

.tier-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.tier-title {
  display: flex;
  align-items: center;
  gap: 11px;
}

.tier-big-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 12px;
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 800;
}

.tier-big-badge.is-S {
  background: var(--gold-soft);
  color: var(--gold);
}

.tier-big-badge.is-A {
  background: var(--primary-soft);
  color: var(--primary-strong);
}

.tier-big-badge.is-B {
  background: var(--teal-soft);
  color: var(--teal);
}

.tier-title h2 {
  font-size: 17px;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.tier-title p {
  margin-top: 1px;
  color: var(--muted);
  font-size: 11.5px;
}

.tier-count-chip {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.model-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: stretch;
  gap: 13px;
}

.cap-card {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.cap-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.cap-card.is-selected {
  border-color: rgba(59, 91, 219, 0.55);
  box-shadow:
    0 0 0 2px rgba(59, 91, 219, 0.1),
    var(--shadow-md);
}

.cap-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.cap-title {
  min-width: 0;
}

.cap-title h3 {
  font-size: 15px;
  font-weight: 730;
  letter-spacing: -0.01em;
  line-height: 1.35;
}

.cap-sub {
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

.cap-score-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 11px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}

.cap-score-main {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.cap-score-value {
  font-family: var(--font-mono);
  font-size: 25px;
  font-weight: 780;
  letter-spacing: -0.03em;
  color: var(--ink);
  line-height: 1;
}

.cap-score-label {
  color: var(--muted-2);
  font-size: 10px;
}

.cap-score-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
}

.cap-score-side .tier-badge {
  font-size: 10px;
  padding: 1px 7px;
}

.cap-rank {
  color: var(--muted-2);
  font-family: var(--font-mono);
  font-size: 10px;
}

.cap-summary {
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.7;
  flex: 1;
}

.cap-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cap-label {
  color: var(--muted-2);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.cap-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 11px;
  border-top: 1px dashed var(--border);
}

.cap-facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
}

.cap-facts .badge {
  padding: 1px 7px;
  font-size: 10px;
}

.fact-text {
  color: var(--muted);
  font-size: 10.5px;
}

.compare-toggle {
  min-width: 88px;
}

.empty-tier {
  padding: 26px;
  text-align: center;
  color: var(--muted);
  font-size: 12.5px;
}

.compare-bar {
  position: sticky;
  bottom: 14px;
  z-index: 40;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 18px;
  padding: 11px 14px;
  border: 1px solid rgba(59, 91, 219, 0.24);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 14px 36px rgba(16, 24, 40, 0.16);
  backdrop-filter: blur(14px);
}

.compare-bar-info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  min-width: 0;
}

.compare-bar-title {
  color: var(--ink);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.compare-bar-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.compare-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 5px 3px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  font-size: 11.5px;
  font-weight: 600;
}

.chip-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.chip-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  color: var(--muted);
  font-size: 13px;
  line-height: 1;
}

.chip-remove:hover {
  background: var(--bg-soft);
  color: var(--ink);
}

.compare-bar-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-left: auto;
}

.banner-enter-active,
.banner-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.banner-enter-from,
.banner-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

.data-note {
  margin-top: 16px;
  color: var(--muted-2);
  font-size: 11.5px;
  line-height: 1.7;
}

@media (max-width: 1080px) {
  .model-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .tier-legend {
    grid-template-columns: minmax(0, 1fr);
  }

  .tier-legend-card:not(.is-current) {
    display: none;
  }
}

@media (max-width: 640px) {
  .capabilities-page {
    padding-top: 16px;
  }

  .model-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .tier-group {
    padding: 13px;
    border-radius: 18px;
  }

  .filter-btn {
    height: 33px;
    padding: 0 10px;
    font-size: 12px;
  }

  .compare-bar {
    bottom: 8px;
    padding: 9px 10px;
  }

  .compare-bar-actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
