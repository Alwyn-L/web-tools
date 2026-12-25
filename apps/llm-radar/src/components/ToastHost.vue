<script setup>
import { dismissToast, state } from '../store/llmStore.js'
</script>

<template>
  <Teleport to="body">
    <Transition name="toast">
      <div
        v-if="state.toast"
        :key="state.toast.id"
        class="toast"
        :class="`is-${state.toast.type}`"
        role="status"
        aria-live="polite"
      >
        <span class="toast-icon" aria-hidden="true">
          <svg
            v-if="state.toast.type === 'error'"
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 3l9.5 17h-19L12 3z" />
            <path d="M12 9v5M12 17h.01" />
          </svg>
          <svg
            v-else
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M20 6L9 17l-5-5" />
          </svg>
        </span>
        <span class="toast-message">{{ state.toast.message }}</span>
        <button type="button" class="toast-close" aria-label="关闭提示" @click="dismissToast">
          ×
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.toast {
  position: fixed;
  top: 82px;
  left: 50%;
  z-index: 200;
  display: flex;
  align-items: center;
  gap: 9px;
  max-width: min(560px, calc(100vw - 32px));
  padding: 10px 12px 10px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: #ffffff;
  color: var(--ink);
  font-size: 13px;
  font-weight: 550;
  box-shadow: var(--shadow-lg);
  transform: translateX(-50%);
}

.toast.is-success {
  border-color: rgba(18, 183, 106, 0.28);
}

.toast.is-error {
  border-color: rgba(217, 45, 32, 0.3);
}

.toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ecfdf3;
  color: #0f9f5f;
}

.toast.is-error .toast-icon {
  background: var(--danger-soft);
  color: var(--danger);
}

.toast-message {
  line-height: 1.5;
}

.toast-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-left: 4px;
  border-radius: 6px;
  color: var(--muted);
  font-size: 17px;
  line-height: 1;
  transition: background-color 0.16s ease;
}

.toast-close:hover {
  background: var(--bg-soft);
  color: var(--ink);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.22s ease,
    transform 0.22s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -10px);
}

@media (max-width: 640px) {
  .toast {
    top: 72px;
    font-size: 12px;
  }
}
</style>
