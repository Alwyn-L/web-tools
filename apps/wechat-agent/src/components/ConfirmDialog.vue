<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
import { closeConfirmDialog, confirmDialogAction, state } from '../store/appStore.js'

function onKeydown(event) {
  if (event.key === 'Escape' && state.confirm.open) {
    closeConfirmDialog()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="state.confirm.open"
        class="modal-backdrop"
        role="presentation"
        @click.self="closeConfirmDialog"
      >
        <div
          class="modal-card confirm-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-desc"
        >
          <div class="confirm-head">
            <span class="confirm-icon" :class="state.confirm.tone" aria-hidden="true">
              <svg v-if="state.confirm.tone === 'danger'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
                <path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5 12.5l4.2 4.2L19 7" />
              </svg>
            </span>
            <h2 id="confirm-title">{{ state.confirm.title }}</h2>
          </div>
          <p id="confirm-desc" class="confirm-desc">{{ state.confirm.message }}</p>
          <div v-if="state.confirm.error" class="modal-error" role="alert">{{ state.confirm.error }}</div>
          <div class="modal-actions">
            <button
              type="button"
              class="btn btn-ghost"
              :disabled="state.confirm.loading"
              @click="closeConfirmDialog"
            >
              {{ state.confirm.cancelText }}
            </button>
            <button
              type="button"
              class="btn"
              :class="state.confirm.tone === 'danger' ? 'btn-danger' : 'btn-primary'"
              :disabled="state.confirm.loading"
              @click="confirmDialogAction"
            >
              <span v-if="state.confirm.loading" class="spinner" aria-hidden="true"></span>
              {{ state.confirm.loading ? '处理中…' : state.confirm.confirmText }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.confirm-head h2 {
  margin: 0;
  font-size: 18px;
  line-height: 1.4;
}
.confirm-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  flex-shrink: 0;
}
.confirm-icon.danger {
  background: var(--danger-soft);
  color: var(--danger);
}
.confirm-icon.primary {
  background: var(--brand-soft);
  color: var(--brand-dark);
}
.confirm-desc {
  margin: 16px 0 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--text-secondary);
}
.modal-error {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13px;
  line-height: 1.6;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
}
@media (max-width: 520px) {
  .modal-actions {
    flex-direction: column-reverse;
  }
  .modal-actions .btn {
    width: 100%;
  }
}
</style>
