<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../services/api.js'
import { formatDateTime } from '../utils/format.js'

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const context = ref(null)
const error = ref('')
const pendingDecision = ref('')

const state = computed(() => String(route.query.state || ''))

const scopeDetails = computed(() => {
  if (context.value?.scopeDetails?.length) return context.value.scopeDetails
  return [
    { scope: 'auth:user.id:read', label: '读取你的飞书用户标识（open_id / union_id）' },
    { scope: 'contact:user.base:readonly', label: '读取你的基础资料（姓名、头像、邮箱）' },
    { scope: 'offline_access', label: '离线访问：令牌过期后自动刷新，无需每天重复授权' }
  ]
})

async function loadContext() {
  loading.value = true
  error.value = ''
  if (!state.value) {
    loading.value = false
    error.value = '缺少 state 参数，授权请求无效'
    return
  }
  try {
    const data = await api.get(`/api/feishu/authorize-context?state=${encodeURIComponent(state.value)}`)
    if (!data.valid) {
      error.value = '授权请求已失效：链接 5 分钟内有效且只能使用一次，请返回应用重新发起授权'
      context.value = null
    } else {
      context.value = data
    }
  } catch (err) {
    error.value = err.message || '读取授权请求失败'
  } finally {
    loading.value = false
  }
}

function decide(decision) {
  if (pendingDecision.value) return
  pendingDecision.value = decision
  window.location.href = `/api/feishu/mock/authorize?state=${encodeURIComponent(state.value)}&decision=${decision}`
}

function goBack() {
  router.replace('/feishu')
}

onMounted(loadContext)
</script>

<template>
  <div class="authorize-page">
    <div class="authorize-shell">
      <div class="authorize-brand">
        <span class="feishu-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="28" height="28" fill="none">
            <rect width="32" height="32" rx="9" fill="#3370ff" />
            <path d="M9.5 20.5 15 9l3.5 6.5L21 12l2 8.5H9.5Z" fill="#fff" opacity=".92" />
            <circle cx="16" cy="21" r="2.2" fill="#3370ff" />
          </svg>
        </span>
        <div>
          <strong>飞书授权</strong>
          <span>演示模式 · 模拟 OAuth 同意页</span>
        </div>
      </div>

      <div v-if="loading" class="card authorize-card state-box">
        <span class="spinner large" aria-hidden="true"></span>
        <p>正在校验授权请求…</p>
      </div>

      <div v-else-if="error" class="card authorize-card state-box">
        <span class="state-icon error" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M12 8v5m0 3.2v.1" />
            <circle cx="12" cy="12" r="9.2" />
          </svg>
        </span>
        <h1>授权请求已失效</h1>
        <p class="state-desc">{{ error }}</p>
        <button type="button" class="btn btn-primary" @click="goBack">返回应用重新发起</button>
      </div>

      <div v-else-if="context" class="card authorize-card">
        <div class="app-row">
          <span class="app-icon" aria-hidden="true">
            <svg viewBox="0 0 36 36" width="38" height="38" fill="none">
              <rect width="36" height="36" rx="10" fill="url(#authAppGradient)" />
              <path
                d="M9 15.2c0-3.5 3.4-5.8 7.4-5.8s7.4 2.3 7.4 5.8-3.3 5.7-7.4 5.7c-.9 0-1.7-.1-2.5-.3L10.6 22l.9-3.5C10 17.4 9 16.4 9 15.2Z"
                fill="#fff"
              />
              <defs>
                <linearGradient id="authAppGradient" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#1f9d74" />
                  <stop offset="1" stop-color="#3370ff" />
                </linearGradient>
              </defs>
            </svg>
          </span>
          <div class="app-copy">
            <h1>{{ context.appName }} 申请获取你的飞书授权</h1>
            <p>
              本次操作：<strong>{{ context.featureLabel }}</strong>
              <span class="feature-sep">·</span>
              授权请求有效期至 {{ formatDateTime(context.expiresAt) }}
            </p>
          </div>
        </div>

        <div class="mock-notice">
          当前未配置 <code>FEISHU_APP_ID</code> / <code>FEISHU_APP_SECRET</code>，因此使用本地模拟授权页。配置真实凭证后将跳转至飞书官方授权页（accounts.feishu.cn）。
        </div>

        <div class="scope-panel">
          <p class="scope-heading">授权后，应用将获得以下权限</p>
          <ul>
            <li v-for="item in scopeDetails" :key="item.scope">
              <span class="check-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M5 12.5l4.2 4.2L19 7" />
                </svg>
              </span>
              <div>
                <strong>{{ item.label }}</strong>
                <code>{{ item.scope }}</code>
              </div>
            </li>
          </ul>
        </div>

        <p class="reassure">
          授权后你可以随时在应用的「飞书集成」页面点击「取消链接」，本地令牌会立即清除并调用飞书撤销接口。
        </p>

        <div class="authorize-actions">
          <button
            type="button"
            class="btn btn-ghost"
            :disabled="Boolean(pendingDecision)"
            @click="decide('deny')"
          >
            {{ pendingDecision === 'deny' ? '正在返回…' : '取消授权' }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="Boolean(pendingDecision)"
            @click="decide('approve')"
          >
            <span v-if="pendingDecision === 'approve'" class="spinner" aria-hidden="true"></span>
            {{ pendingDecision === 'approve' ? '正在授权…' : '同意授权' }}
          </button>
        </div>
      </div>

      <p class="authorize-foot">WeChat Agent · 公众号自动更新与飞书协作 · 模拟授权仅用于本地演示</p>
    </div>
  </div>
</template>

<style scoped>
.authorize-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px 16px;
  background:
    radial-gradient(900px 500px at 15% 0%, #e7f0ff 0%, transparent 60%),
    radial-gradient(700px 400px at 100% 100%, #e7f7f0 0%, transparent 55%),
    #f4f7fb;
}
.authorize-shell {
  width: min(520px, 100%);
}
.authorize-brand {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 16px;
}
.feishu-mark {
  display: inline-flex;
  border-radius: 10px;
  box-shadow: 0 10px 20px -10px rgba(51, 112, 255, 0.7);
}
.authorize-brand strong {
  display: block;
  font-size: 16px;
  line-height: 1.3;
}
.authorize-brand span {
  display: block;
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 1px;
}
.authorize-card {
  padding: 26px;
  border-radius: 20px;
  box-shadow: 0 24px 60px -30px rgba(15, 23, 42, 0.35);
}
.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 12px;
  padding: 40px 26px;
  color: var(--text-secondary);
  font-size: 14px;
}
.state-box h1 {
  margin: 4px 0 0;
  font-size: 19px;
  color: var(--text);
}
.state-desc {
  margin: 0 0 8px;
  line-height: 1.7;
  max-width: 380px;
}
.state-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
}
.state-icon.error {
  background: var(--amber-soft);
  color: var(--amber);
}
.app-row {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}
.app-icon {
  flex-shrink: 0;
  border-radius: 10px;
  box-shadow: 0 8px 18px -9px rgba(31, 157, 116, 0.65);
}
.app-copy {
  min-width: 0;
}
.app-copy h1 {
  margin: 0 0 6px;
  font-size: 19px;
  line-height: 1.42;
  letter-spacing: -0.01em;
}
.app-copy p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text-muted);
}
.app-copy strong {
  color: #1c5fca;
}
.feature-sep {
  margin: 0 5px;
}
.mock-notice {
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--amber-soft);
  border: 1px solid #f6ddb8;
  color: #8a4b07;
  font-size: 12px;
  line-height: 1.7;
}
.mock-notice code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
}
.scope-panel {
  margin-top: 16px;
  padding: 15px 16px;
  border-radius: 13px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
}
.scope-heading {
  margin: 0 0 10px;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--text-secondary);
}
.scope-panel ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.scope-panel li {
  display: flex;
  gap: 9px;
  align-items: flex-start;
}
.check-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand-dark);
  flex-shrink: 0;
  margin-top: 2px;
}
.scope-panel strong {
  display: block;
  font-size: 13px;
  font-weight: 550;
  line-height: 1.55;
  color: var(--text);
}
.scope-panel code {
  display: inline-block;
  margin-top: 2px;
  font-size: 11px;
  color: var(--text-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow-wrap: anywhere;
}
.reassure {
  margin: 14px 0 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-muted);
}
.authorize-actions {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}
.authorize-actions .btn {
  flex: 1;
  height: 44px;
}
.authorize-foot {
  margin: 16px 0 0;
  text-align: center;
  font-size: 11.5px;
  color: var(--text-muted);
}
.spinner.large {
  width: 26px;
  height: 26px;
  border-width: 3px;
}
@media (max-width: 520px) {
  .authorize-card {
    padding: 20px;
  }
  .app-row {
    flex-direction: column;
  }
  .authorize-actions {
    flex-direction: column-reverse;
  }
}
</style>
