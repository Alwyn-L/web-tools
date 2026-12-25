<script setup>
import { computed } from 'vue'
import { getCountryMeta } from '../utils/llm.js'

const props = defineProps({
  company: {
    type: Object,
    required: true
  },
  flagship: {
    type: Object,
    default: null
  }
})

const countryMeta = computed(() => getCountryMeta(props.company.country))

const markText = computed(() => {
  const source = props.company.englishName || props.company.name || '?'
  const letters = String(source).replace(/[^A-Za-z]/g, '')
  if (letters.length >= 2) {
    return letters.slice(0, 2).toUpperCase()
  }
  return String(props.company.name || '?').slice(0, 1)
})
</script>

<template>
  <article class="company-card" :class="countryMeta.className">
    <header class="company-head">
      <div class="company-mark" :class="countryMeta.className" aria-hidden="true">
        {{ markText }}
      </div>
      <div class="company-name">
        <h3>{{ company.name }}</h3>
        <span>{{ company.englishName }}</span>
      </div>
      <span class="country-code" :class="countryMeta.className">
        {{ countryMeta.code }}
      </span>
    </header>

    <p class="company-tagline">{{ company.tagline }}</p>
    <p class="company-intro">{{ company.intro }}</p>

    <div class="company-block">
      <div class="block-label">核心亮点</div>
      <div class="chips">
        <span v-for="item in company.highlights" :key="item" class="tag tag-soft">
          {{ item }}
        </span>
      </div>
    </div>

    <div class="company-block">
      <div class="block-label">核心模型产品</div>
      <ul class="model-list">
        <li v-for="model in company.coreModels" :key="model.name" class="model-item">
          <div class="model-main">
            <div class="model-name-row">
              <strong>{{ model.name }}</strong>
              <span class="model-type">{{ model.type }}</span>
              <span class="badge" :class="model.openSource ? 'tag-open' : 'tag-closed'">
                {{ model.openSource ? '开源' : '闭源' }}
              </span>
            </div>
            <p class="model-note">{{ model.note }}</p>
          </div>
        </li>
      </ul>
    </div>

    <footer class="company-foot">
      <div class="company-facts">
        <span>总部：{{ company.headquarters }}</span>
        <span>成立：{{ company.established }}</span>
      </div>
      <div v-if="flagship" class="flagship-row">
        <span class="flagship-label">代表评测模型</span>
        <strong>{{ flagship.name }}</strong>
        <span class="score-chip">{{ flagship.capability.score }} 分</span>
        <span class="tier-badge" :class="`is-${flagship.capability.tier}`">
          {{ flagship.capability.tier }} 级
        </span>
      </div>
      <a
        v-if="company.website"
        :href="company.website"
        class="site-link"
        target="_blank"
        rel="noopener noreferrer"
      >
        访问官网 ↗
      </a>
    </footer>
  </article>
</template>

<style scoped>
.company-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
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

.company-card::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 4px;
  background: var(--us);
  opacity: 0.85;
}

.company-card.is-cn::before {
  background: var(--cn);
}

.company-card:hover {
  transform: translateY(-3px);
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
}

.company-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.company-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border-radius: 11px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.company-mark.is-cn {
  background: var(--cn-soft);
  color: var(--cn);
}

.company-mark.is-us {
  background: var(--us-soft);
  color: var(--us);
}

.company-name {
  min-width: 0;
  flex: 1;
}

.company-name h3 {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -0.01em;
}

.company-name span {
  display: block;
  margin-top: 1px;
  color: var(--muted);
  font-size: 11px;
}

.company-tagline {
  color: var(--primary-strong);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.5;
}

.company-intro {
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.75;
}

.company-block {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.block-label {
  color: var(--muted-2);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.model-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.model-item {
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface-2);
}

.model-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.model-name-row strong {
  font-size: 12.5px;
  font-weight: 650;
  color: var(--ink);
}

.model-type {
  color: var(--muted);
  font-size: 10.5px;
}

.model-name-row .badge {
  margin-left: auto;
  padding: 1px 7px;
  font-size: 10px;
}

.model-note {
  margin-top: 3px;
  color: var(--muted);
  font-size: 11.5px;
  line-height: 1.55;
}

.company-foot {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
}

.company-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  color: var(--muted);
  font-size: 11px;
}

.flagship-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border-radius: 9px;
  background: var(--bg);
  font-size: 11.5px;
  color: var(--ink-2);
}

.flagship-label {
  color: var(--muted);
  font-size: 10.5px;
}

.score-chip {
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink);
}

.flagship-row .tier-badge {
  padding: 1px 7px;
  font-size: 10px;
}

.site-link {
  align-self: flex-start;
  color: var(--primary-strong);
  font-size: 11.5px;
  font-weight: 650;
}

.site-link:hover {
  text-decoration: underline;
}
</style>
