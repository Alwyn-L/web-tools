<script setup>
import { STEP_STATUS } from '../utils/format.js'

defineProps({
  steps: { type: Array, default: () => [] }
})
</script>

<template>
  <div class="pipeline-steps">
    <div
      v-for="step in steps"
      :key="step.id"
      class="step-card"
      :class="step.status"
      :title="step.detail || step.label"
    >
      <div class="step-top">
        <span class="step-icon" aria-hidden="true">
          <span v-if="step.status === 'running'" class="spinner small"></span>
          <svg v-else-if="step.status === 'success'" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 12.5l4.2 4.2L19 7" />
          </svg>
          <svg v-else-if="step.status === 'failed'" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
          <svg v-else-if="step.status === 'skipped'" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round">
            <path d="M6 12h12" />
          </svg>
          <span v-else class="dot"></span>
        </span>
        <span class="step-label">{{ step.label }}</span>
        <span class="step-status">{{ STEP_STATUS[step.status]?.label || step.status }}</span>
      </div>
      <p v-if="step.detail" class="step-detail">{{ step.detail }}</p>
      <p v-else class="step-detail muted">—</p>
    </div>
  </div>
</template>

<style scoped>
.pipeline-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(158px, 1fr));
  gap: 10px;
}
.step-card {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 11px 12px;
  background: var(--surface-soft);
  border-top: 3px solid var(--border-strong);
  min-width: 0;
}
.step-card.success {
  border-top-color: var(--brand);
  background: #f6fbf9;
}
.step-card.running {
  border-top-color: var(--feishu);
  background: #f5f8ff;
}
.step-card.failed {
  border-top-color: var(--danger);
  background: #fff7f8;
}
.step-card.skipped {
  border-top-color: #c3cad6;
}
.step-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.step-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #e8edf5;
  color: var(--text-muted);
  flex-shrink: 0;
}
.step-card.success .step-icon {
  background: var(--brand-soft);
  color: var(--brand-dark);
}
.step-card.running .step-icon {
  background: var(--feishu-soft);
  color: var(--feishu);
}
.step-card.failed .step-icon {
  background: var(--danger-soft);
  color: var(--danger);
}
.step-icon .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #a7b1c2;
}
.step-label {
  font-size: 13px;
  font-weight: 650;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.step-status {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
}
.step-card.success .step-status {
  color: var(--brand-dark);
}
.step-card.failed .step-status {
  color: var(--danger);
}
.step-detail {
  margin: 7px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.step-detail.muted {
  color: var(--text-muted);
}
</style>
