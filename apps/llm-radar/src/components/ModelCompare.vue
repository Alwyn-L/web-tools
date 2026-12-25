<script setup>
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { formatScore, getCountryMeta, radarPoint, radarPolygon } from '../utils/llm.js'

const props = defineProps({
  open: {
    type: Boolean,
    default: false
  },
  selected: {
    type: Array,
    default: () => []
  },
  benchmarks: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close', 'remove', 'clear'])

const SERIES_COLORS = ['#3b5bdb', '#e0455a', '#0f9e8e']
const RADAR = { width: 420, height: 320, cx: 210, cy: 160, r: 100 }
const GRID_LEVELS = [0.2, 0.4, 0.6, 0.8, 1]

const series = computed(() =>
  props.selected.map((model, index) => ({
    id: model.id,
    name: model.name,
    color: SERIES_COLORS[index % SERIES_COLORS.length],
    points: radarPolygon(
      props.benchmarks.map((benchmark) => Number(model.scores?.[benchmark.id]) || 0),
      100,
      RADAR.cx,
      RADAR.cy,
      RADAR.r
    ),
    dots: props.benchmarks.map((benchmark, index) =>
      radarPoint(
        index,
        props.benchmarks.length,
        (Number(model.scores?.[benchmark.id]) || 0) / 100,
        RADAR.cx,
        RADAR.cy,
        RADAR.r
      )
    )
  }))
)

const gridPolygons = computed(() =>
  GRID_LEVELS.map((level) => ({
    level,
    points: radarPolygon(
      Array(props.benchmarks.length).fill(level * 100),
      100,
      RADAR.cx,
      RADAR.cy,
      RADAR.r
    )
  }))
)

const axes = computed(() =>
  props.benchmarks.map((benchmark, index) => {
    const end = radarPoint(index, props.benchmarks.length, 1, RADAR.cx, RADAR.cy, RADAR.r)
    const label = radarPoint(
      index,
      props.benchmarks.length,
      1,
      RADAR.cx,
      RADAR.cy,
      RADAR.r + 26
    )
    const deltaX = label.x - RADAR.cx
    const anchor = deltaX > 18 ? 'start' : deltaX < -18 ? 'end' : 'middle'
    return {
      id: benchmark.id,
      name: benchmark.name,
      end,
      label,
      anchor
    }
  })
)

const selectedWithCountry = computed(() =>
  props.selected.map((model, index) => ({
    ...model,
    color: SERIES_COLORS[index % SERIES_COLORS.length],
    country: getCountryMeta(model.country)
  }))
)

function closeOnEscape(event) {
  if (event.key === 'Escape' && props.open) {
    emit('close')
  }
}

watch(
  () => props.open,
  (isOpen) => {
    document.body.style.overflow = isOpen ? 'hidden' : ''
  },
  { immediate: true }
)

onMounted(() => {
  window.addEventListener('keydown', closeOnEscape)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', closeOnEscape)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="modal-backdrop"
        role="presentation"
        @click.self="emit('close')"
      >
        <section
          class="compare-modal"
          role="dialog"
          aria-modal="true"
          aria-label="模型综合能力对比"
        >
          <header class="modal-head">
            <div>
              <div class="modal-eyebrow">综合能力对比</div>
              <h2>模型实力横向对比</h2>
              <p class="modal-sub">
                已选择 {{ selected.length }} / 3 个模型，可对比综合评分、主流测评基准与场景定位
              </p>
            </div>
            <div class="modal-head-actions">
              <button type="button" class="btn btn-sm" @click="emit('clear')">
                清空选择
              </button>
              <button
                type="button"
                class="close-btn"
                aria-label="关闭对比弹窗"
                @click="emit('close')"
              >
                ×
              </button>
            </div>
          </header>

          <div class="modal-body">
            <div class="selected-chips">
              <div
                v-for="model in selectedWithCountry"
                :key="model.id"
                class="selected-chip"
              >
                <span class="series-dot" :style="{ background: model.color }"></span>
                <span class="chip-name">{{ model.name }}</span>
                <span class="country-badge" :class="model.country.className">
                  {{ model.country.label }}
                </span>
                <button
                  type="button"
                  class="chip-remove"
                  :aria-label="`移除 ${model.name}`"
                  @click="emit('remove', model.id)"
                >
                  ×
                </button>
              </div>
            </div>

            <div v-if="selected.length < 2" class="compare-hint">
              再选择至少 1 个模型，即可生成多维能力雷达图与评分对比表。
            </div>

            <div class="compare-grid">
              <div class="radar-card">
                <h3>{{ benchmarks.length }} 维能力雷达</h3>
                <p class="radar-sub">各基准得分归一化至 0–100，未公开项按 0 处理</p>
                <div class="radar-wrap">
                  <svg
                    :viewBox="`0 0 ${RADAR.width} ${RADAR.height}`"
                    class="radar-svg"
                    role="img"
                    :aria-label="`模型在 ${benchmarks.length} 个评测基准上的雷达对比图`"
                  >
                    <g class="radar-grid">
                      <polygon
                        v-for="grid in gridPolygons"
                        :key="grid.level"
                        :points="grid.points"
                        fill="none"
                        stroke="#dbe2ee"
                        stroke-width="1"
                      />
                      <line
                        v-for="axis in axes"
                        :key="axis.id"
                        :x1="RADAR.cx"
                        :y1="RADAR.cy"
                        :x2="axis.end.x"
                        :y2="axis.end.y"
                        stroke="#dbe2ee"
                        stroke-width="1"
                      />
                    </g>
                    <g class="radar-series">
                      <template v-for="item in series" :key="item.id">
                        <polygon
                          :points="item.points"
                          :fill="item.color"
                          fill-opacity="0.1"
                          :stroke="item.color"
                          stroke-width="2"
                          stroke-linejoin="round"
                        />
                        <circle
                          v-for="(dot, dotIndex) in item.dots"
                          :key="`${item.id}-${dotIndex}`"
                          :cx="dot.x"
                          :cy="dot.y"
                          r="3.2"
                          :fill="item.color"
                          stroke="#ffffff"
                          stroke-width="1.4"
                        />
                      </template>
                    </g>
                    <g class="radar-labels">
                      <text
                        v-for="axis in axes"
                        :key="axis.id"
                        :x="axis.label.x"
                        :y="axis.label.y"
                        :text-anchor="axis.anchor"
                        dominant-baseline="middle"
                        font-size="11"
                        font-weight="600"
                        fill="#475467"
                      >
                        {{ axis.name }}
                      </text>
                    </g>
                  </svg>
                </div>
                <div class="radar-legend">
                  <span v-for="model in selectedWithCountry" :key="model.id" class="legend-item">
                    <span class="series-dot" :style="{ background: model.color }"></span>
                    {{ model.name }}
                  </span>
                </div>
              </div>

              <div class="table-card">
                <h3>指标明细对比</h3>
                <p class="radar-sub">综合评分与各基准得分（满分 100）</p>
                <div class="compare-table-wrap">
                  <table class="compare-table">
                    <thead>
                      <tr>
                        <th scope="col">对比维度</th>
                        <th v-for="model in selectedWithCountry" :key="model.id" scope="col">
                          <span class="th-model">
                            <span class="series-dot" :style="{ background: model.color }"></span>
                            {{ model.name }}
                          </span>
                          <span class="th-company">{{ model.companyName || '' }}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr class="row-highlight">
                        <th scope="row">综合能力评分</th>
                        <td v-for="model in selectedWithCountry" :key="model.id">
                          <span class="big-score">{{ model.capability.score }}</span>
                          <span class="tier-badge" :class="`is-${model.capability.tier}`">
                            {{ model.capability.tier }} 级
                          </span>
                        </td>
                      </tr>
                      <tr v-for="benchmark in benchmarks" :key="benchmark.id">
                        <th scope="row">
                          {{ benchmark.name }}
                          <span class="row-sub">{{ benchmark.category }}</span>
                        </th>
                        <td v-for="model in selectedWithCountry" :key="model.id">
                          <span class="bench-score">{{ formatScore(model.scores[benchmark.id]) }}</span>
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">开源属性</th>
                        <td v-for="model in selectedWithCountry" :key="model.id">
                          <span class="badge" :class="model.openSource ? 'tag-open' : 'tag-closed'">
                            {{ model.openSource ? '开源' : '闭源' }}
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">核心优势</th>
                        <td v-for="model in selectedWithCountry" :key="model.id">
                          <div class="cell-tags">
                            <span
                              v-for="strength in model.capability.strengths"
                              :key="strength"
                              class="tag tag-soft"
                            >
                              {{ strength }}
                            </span>
                          </div>
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">适用场景</th>
                        <td v-for="model in selectedWithCountry" :key="model.id">
                          <div class="cell-tags">
                            <span
                              v-for="scenario in model.capability.scenarios"
                              :key="scenario"
                              class="tag"
                            >
                              {{ scenario }}
                            </span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.46);
  backdrop-filter: blur(4px);
}

.compare-modal {
  display: flex;
  flex-direction: column;
  width: min(1080px, 100%);
  max-height: min(90vh, 860px);
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 20px 22px 16px;
  border-bottom: 1px solid var(--border);
}

.modal-eyebrow {
  color: var(--primary);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.modal-head h2 {
  margin-top: 3px;
  font-size: 19px;
  font-weight: 750;
  letter-spacing: -0.01em;
}

.modal-sub {
  margin-top: 4px;
  color: var(--muted);
  font-size: 12px;
}

.modal-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid var(--border);
  color: var(--muted);
  font-size: 20px;
  line-height: 1;
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.close-btn:hover {
  background: var(--bg-soft);
  color: var(--ink);
}

.modal-body {
  padding: 16px 22px 22px;
  overflow: auto;
}

.selected-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.selected-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px 4px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-2);
  font-size: 12px;
  font-weight: 600;
}

.series-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.chip-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  color: var(--muted);
  font-size: 14px;
  line-height: 1;
}

.chip-remove:hover {
  background: var(--bg-soft);
  color: var(--ink);
}

.compare-hint {
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px dashed var(--border-strong);
  border-radius: 10px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 12px;
}

.compare-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  gap: 16px;
}

.radar-card,
.table-card {
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface-2);
  min-width: 0;
}

.radar-card h3,
.table-card h3 {
  font-size: 14px;
  font-weight: 700;
}

.radar-sub {
  margin-top: 2px;
  color: var(--muted);
  font-size: 11px;
}

.radar-wrap {
  display: flex;
  justify-content: center;
  padding: 6px 0 2px;
}

.radar-svg {
  width: 100%;
  max-width: 420px;
  height: auto;
  overflow: visible;
}

.radar-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 14px;
  margin-top: 4px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-2);
  font-size: 11.5px;
  font-weight: 600;
}

.compare-table-wrap {
  margin-top: 10px;
  overflow-x: auto;
}

.compare-table {
  width: 100%;
  min-width: 480px;
  border-collapse: collapse;
  font-size: 12px;
}

.compare-table th,
.compare-table td {
  padding: 9px 8px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.compare-table thead th {
  border-bottom: 1px solid var(--border-strong);
  vertical-align: bottom;
}

.compare-table tbody th {
  width: 104px;
  color: var(--muted);
  font-weight: 600;
  white-space: nowrap;
}

.th-model {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  color: var(--ink);
}

.th-company {
  display: block;
  margin-top: 1px;
  color: var(--muted-2);
  font-size: 10.5px;
  font-weight: 500;
}

.row-highlight td {
  background: rgba(59, 91, 219, 0.04);
}

.big-score {
  margin-right: 6px;
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 750;
  color: var(--ink);
}

.bench-score {
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 650;
  color: var(--ink);
}

.row-sub {
  display: block;
  color: var(--muted-2);
  font-size: 9.5px;
  font-weight: 500;
}

.cell-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.2s ease;
}

.modal-enter-active .compare-modal,
.modal-leave-active .compare-modal {
  transition: transform 0.2s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .compare-modal,
.modal-leave-to .compare-modal {
  transform: translateY(10px) scale(0.985);
}

@media (max-width: 860px) {
  .compare-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .modal-backdrop {
    padding: 10px;
    align-items: flex-end;
  }

  .compare-modal {
    max-height: 92vh;
    border-radius: 18px;
  }

  .modal-head {
    padding: 16px 14px 12px;
  }

  .modal-body {
    padding: 12px 14px 18px;
  }

  .modal-head h2 {
    font-size: 16px;
  }
}
</style>
