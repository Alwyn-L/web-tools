<script setup>
import { computed } from 'vue'
import CompanyCard from '../components/CompanyCard.vue'
import { state } from '../store/llmStore.js'
import { getCountryMeta, summarizeCountry } from '../utils/llm.js'

const countryOrder = ['CN', 'US']

const flagshipByCompany = computed(() => {
  const map = new Map()
  for (const model of state.models) {
    if (!map.has(model.companyId)) {
      map.set(model.companyId, model)
    }
  }
  return map
})

const countryGroups = computed(() =>
  countryOrder.map((code) => {
    const meta = getCountryMeta(code)
    const summary = summarizeCountry(
      state.companies,
      state.models,
      code,
      state.benchmarks
    )
    const companies = state.companies
      .filter((company) => company.country === code)
      .map((company) => ({
        ...company,
        flagship: flagshipByCompany.value.get(company.id) || null
      }))
    const topModel = summary.topModel
      ? {
          ...summary.topModel,
          companyName:
            state.companies.find((item) => item.id === summary.topModel.companyId)
              ?.name || summary.topModel.companyId
        }
      : null
    return {
      code,
      meta,
      summary,
      topModel,
      companies
    }
  })
)
</script>

<template>
  <div class="countries-page">
    <div class="container">
      <header class="page-head">
        <span class="eyebrow">维度一 · 国家分类</span>
        <h1 class="page-title">中美头部大模型公司版图</h1>
        <p class="page-sub">
          按照中国、美国两大阵营严格分组，呈现各头部大模型公司的基础信息、核心模型产品与代表模型评测表现，帮助快速建立中美大模型竞争格局认知。
        </p>
        <div class="country-jumps" aria-label="国家分组快速跳转">
          <a
            v-for="group in countryGroups"
            :key="group.code"
            :href="`#country-${group.code.toLowerCase()}`"
            class="jump-chip"
            :class="group.meta.className"
          >
            <span class="country-code" :class="group.meta.className">{{ group.meta.code }}</span>
            {{ group.meta.label }} · {{ group.summary.companyCount }} 家
          </a>
        </div>
      </header>

      <div class="country-sections">
        <section
          v-for="group in countryGroups"
          :id="`country-${group.code.toLowerCase()}`"
          :key="group.code"
          class="country-section"
          :class="group.meta.className"
          :aria-label="`${group.meta.label}大模型公司`"
        >
          <header class="country-head">
            <div class="country-identity">
              <span class="country-emblem" :class="group.meta.className">
                {{ group.meta.code }}
              </span>
              <div>
                <div class="country-name-row">
                  <h2>{{ group.meta.label }}头部大模型公司</h2>
                  <span class="count-pill">{{ group.summary.companyCount }} 家公司</span>
                </div>
                <p class="country-en">{{ group.meta.english }} · Top LLM Companies</p>
              </div>
            </div>
            <dl class="country-metrics">
              <div>
                <dt>代表评测模型</dt>
                <dd>{{ group.summary.modelCount }} 款</dd>
              </div>
              <div>
                <dt>平均综合评分</dt>
                <dd>{{ group.summary.avgCapability }}</dd>
              </div>
              <div>
                <dt>{{ state.benchmarks.length }} 项基准均分</dt>
                <dd>{{ group.summary.avgBenchmark }}</dd>
              </div>
              <div v-if="group.topModel" class="metric-top">
                <dt>综合能力榜首</dt>
                <dd>
                  {{ group.topModel.name }}
                  <span class="top-score">{{ group.topModel.capability.score }}</span>
                </dd>
              </div>
            </dl>
          </header>

          <div class="company-grid">
            <CompanyCard
              v-for="company in group.companies"
              :key="company.id"
              :company="company"
              :flagship="company.flagship"
            />
          </div>
        </section>
      </div>

      <p class="data-note">
        注：公司数量、模型信息与代表模型评测数据均来自当前数据快照（{{
          state.meta?.snapshot || '—'
        }}），基准均分仅统计已公开成绩的模型，测评分值为统一参考口径，详见页面底部数据说明。
      </p>
    </div>
  </div>
</template>

<style scoped>
.countries-page {
  padding: 26px 0 12px;
}

.country-jumps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.jump-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 12px 4px 5px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 600;
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

.jump-chip:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}

.country-sections {
  display: flex;
  flex-direction: column;
  gap: 30px;
}

.country-section {
  position: relative;
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface-2);
  scroll-margin-top: 110px;
}

.country-section.is-cn {
  background:
    linear-gradient(180deg, rgba(224, 69, 90, 0.035), transparent 180px),
    var(--surface-2);
}

.country-section.is-us {
  background:
    linear-gradient(180deg, rgba(37, 99, 235, 0.04), transparent 180px),
    var(--surface-2);
}

.country-head {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 18px;
}

.country-identity {
  display: flex;
  align-items: center;
  gap: 13px;
}

.country-emblem {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  flex-shrink: 0;
  border-radius: 15px;
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.04em;
}

.country-emblem.is-cn {
  background: var(--cn-soft);
  color: var(--cn);
  border: 1px solid rgba(224, 69, 90, 0.18);
}

.country-emblem.is-us {
  background: var(--us-soft);
  color: var(--us);
  border: 1px solid rgba(37, 99, 235, 0.18);
}

.country-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
}

.country-name-row h2 {
  font-size: 20px;
  font-weight: 750;
  letter-spacing: -0.02em;
}

.count-pill {
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
}

.country-en {
  margin-top: 3px;
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 0.02em;
}

.country-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
}

.country-metrics > div {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface);
}

.country-metrics dt {
  color: var(--muted-2);
  font-size: 10.5px;
  font-weight: 600;
}

.country-metrics dd {
  margin: 3px 0 0;
  font-family: var(--font-mono);
  font-size: 17px;
  font-weight: 720;
  color: var(--ink);
  line-height: 1.3;
}

.metric-top dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 650;
}

.top-score {
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--primary-soft);
  color: var(--primary-strong);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
}

.company-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: stretch;
  gap: 14px;
}

.data-note {
  margin-top: 18px;
  color: var(--muted-2);
  font-size: 11.5px;
  line-height: 1.7;
}

@media (max-width: 1080px) {
  .company-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 820px) {
  .country-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .country-section {
    padding: 16px;
    border-radius: 18px;
  }
}

@media (max-width: 620px) {
  .countries-page {
    padding-top: 16px;
  }

  .company-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .country-name-row h2 {
    font-size: 17px;
  }

  .country-emblem {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    font-size: 14px;
  }
}
</style>
