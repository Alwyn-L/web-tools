<script setup>
import { state, dismissToast } from '../store/appStore.js'

const ICONS = {
  success: 'M5 12.5l4.2 4.2L19 7',
  error: 'M6 6l12 12M18 6L6 18',
  warning: 'M12 8v5m0 3.2v.1',
  info: 'M12 11v5m0-8.5v.1'
}
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" aria-live="polite" aria-atomic="false">
      <TransitionGroup name="toast">
        <div v-for="toast in state.toasts" :key="toast.id" class="toast" :class="toast.type" role="status">
          <span class="toast-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path :d="ICONS[toast.type] || ICONS.info" />
              <circle v-if="toast.type === 'warning'" cx="12" cy="12" r="9.2" />
              <circle v-if="toast.type === 'error'" cx="12" cy="12" r="9.2" />
            </svg>
          </span>
          <span class="toast-message">{{ toast.message }}</span>
          <button class="toast-close" type="button" aria-label="关闭提示" @click="dismissToast(toast.id)">×</button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-host {
  position: fixed;
  top: 84px;
  right: 24px;
  z-index: 220;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(380px, calc(100vw - 32px));
  pointer-events: none;
}
.toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 12px 12px 14px;
  border-radius: 14px;
  background: #fff;
  border: 1px solid var(--border);
  box-shadow: 0 18px 40px -18px rgba(15, 23, 42, 0.35);
  font-size: 13.5px;
  line-height: 1.55;
  color: var(--text);
}
.toast-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  flex-shrink: 0;
  margin-top: 1px;
}
.toast.success .toast-icon {
  background: var(--brand-soft);
  color: var(--brand-dark);
}
.toast.error .toast-icon {
  background: var(--danger-soft);
  color: var(--danger);
}
.toast.warning .toast-icon {
  background: var(--amber-soft);
  color: var(--amber);
}
.toast.info .toast-icon {
  background: var(--feishu-soft);
  color: #1c5fca;
}
.toast-message {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.toast-close {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 18px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 6px;
  cursor: pointer;
}
.toast-close:hover {
  background: var(--surface-soft);
  color: var(--text);
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px);
}
@media (max-width: 640px) {
  .toast-host {
    top: 72px;
    right: 12px;
    left: 12px;
    width: auto;
  }
}
</style>
