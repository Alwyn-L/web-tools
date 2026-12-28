<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  closeFeishuAuthModal,
  goAuthorizeFromModal,
  state
} from '../store/appStore.js'

const primaryButton = ref(null)

const scopeDetails = computed(() => {
  if (state.feishu?.scopeDetails?.length) {
    return state.feishu.scopeDetails
  }
  return [
    { scope: 'auth:user.id:read', label: '读取你的飞书用户标识（open_id / union_id）' },
    { scope: 'contact:user.base:readonly', label: '读取你的基础资料（姓名、头像、邮箱）' },
    { scope: 'offline_access', label: '离线访问：令牌过期后自动刷新，无需每天重复授权' }
  ]
})

const isExpired = computed(() => state.authModal.reason === 'expired')

function onKeydown(event) {
  if (event.key === 'Escape' && state.authModal.open) {
    closeFeishuAuthModal()
  }
}

watch(
  () => state.authModal.open,
  async (open) => {
    if (open) {
      await nextTick()
      primaryButton.value?.focus()
    }
  }
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="state.authModal.open"
        class="modal-backdrop"
        role="presentation"
        @click.self="closeFeishuAuthModal"
      >
        <div
          class="modal-card auth-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="feishu-auth-title"
          aria-describedby="feishu-auth-desc"
        >
          <div class="modal-head">
            <span class="modal-icon feishu" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
                <path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1" />
              </svg>
            </span>
            <div>
              <h2 id="feishu-auth-title">检测到你在使用飞书相关功能，请授权</h2>
              <p class="modal-feature">
                <span class="feature-dot" aria-hidden="true"></span>
                当前操作：{{ state.authModal.featureLabel }}
              </p>
            </div>
          </div>

          <div v-if="isExpired" class="modal-banner warning">
            你的飞书授权已过期，需要重新授权后才能继续使用该功能。
          </div>

          <p id="feishu-auth-desc" class="modal-desc">
            你正在使用「{{ state.authModal.featureLabel }}」。{{ state.authModal.description || '该功能需要链接飞书账号后使用' }}。授权仅用于公众号 Agent 的飞书协作，你可以随时在「飞书集成」中取消链接。
          </p>

          <div class="scope-box">
            <p class="scope-title">授权后将获取以下权限</p>
            <ul class="scope-list">
              <li v-for="item in scopeDetails" :key="item.scope">
                <span class="scope-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M5 12.5l4.2 4.2L19 7" />
                  </svg>
                </span>
                <span>{{ item.label }}</span>
              </li>
            </ul>
          </div>

          <div v-if="state.authModal.error" class="modal-error" role="alert">
            {{ state.authModal.error }}
          </div>

          <div class="modal-actions">
            <button
              type="button"
              class="btn btn-ghost"
              :disabled="state.authModal.loading"
              @click="closeFeishuAuthModal"
            >
              暂不授权
            </button>
            <button
              ref="primaryButton"
              type="button"
              class="btn btn-primary"
              :disabled="state.authModal.loading"
              @click="goAuthorizeFromModal"
            >
              <span v-if="state.authModal.loading" class="spinner" aria-hidden="true"></span>
              {{ state.authModal.loading ? '正在前往授权…' : '去授权' }}
            </button>
          </div>

          <p class="modal-hint">
            点击「去授权」将跳转至飞书授权页；完成后自动返回并继续刚才的操作。授权请求 5 分钟内有效且只能使用一次。
          </p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.auth-modal {
  border-top: 4px solid var(--feishu);
}
.modal-head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}
.modal-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  flex-shrink: 0;
}
.modal-icon.feishu {
  background: var(--feishu-soft);
  color: var(--feishu);
}
.modal-head h2 {
  margin: 2px 0 6px;
  font-size: 19px;
  line-height: 1.4;
  letter-spacing: -0.01em;
}
.modal-feature {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #1c5fca;
}
.feature-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--feishu);
}
.modal-banner {
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.6;
}
.modal-banner.warning {
  background: var(--amber-soft);
  color: var(--amber);
  border: 1px solid #f6ddb8;
}
.modal-desc {
  margin: 16px 0 0;
  font-size: 14px;
  line-height: 1.75;
  color: var(--text-secondary);
}
.scope-box {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
}
.scope-title {
  margin: 0 0 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.02em;
}
.scope-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.scope-list li {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  font-size: 13px;
  line-height: 1.55;
  color: var(--text-secondary);
}
.scope-check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand-dark);
  flex-shrink: 0;
  margin-top: 1px;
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
.modal-hint {
  margin: 14px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-muted);
  text-align: right;
}
@media (max-width: 520px) {
  .modal-actions {
    flex-direction: column-reverse;
  }
  .modal-actions .btn {
    width: 100%;
  }
  .modal-hint {
    text-align: left;
  }
}
</style>
