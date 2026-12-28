<script setup>
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  loadAudits,
  loadFeishu,
  loadOverview,
  requestUnlinkFeishu,
  runFeishuAction,
  showToast,
  startDirectConnect,
  state
} from '../store/appStore.js'
import {
  AUDIT_ACTION,
  MODE_LABEL,
  TOKEN_STATUS_LABEL,
  formatDateTime,
  formatFull,
  formatRelative
} from '../utils/format.js'

const refreshing = ref(false)

const feishu = computed(() => state.feishu || { linked: false, hasLink: false, capabilities: [], scopes: [] })
const linked = computed(() => Boolean(feishu.value.linked))
const expired = computed(() => Boolean(feishu.value.expired || (feishu.value.hasLink && !feishu.value.linked)))
const latestDraft = computed(() => state.overview?.latestDraft || state.drafts?.[0] || null)
const audits = computed(() => (state.audits || []).slice(0, 12))

const statusMeta = computed(() => {
  if (linked.value) {
    return { tone: 'blue', label: '已链接', title: feishu.value.account?.name || '飞书账号', desc: '飞书审批、消息通知与多维表格能力已可用' }
  }
  if (expired.value) {
    return { tone: 'amber', label: '授权已过期', title: '需要重新授权', desc: 'refresh_token 已过期或被撤销，请点击「去授权」重新链接' }
  }
  return { tone: 'neutral', label: '未链接', title: '尚未链接飞书账号', desc: '点击「去授权」绑定账号；首次使用任何飞书功能时也会自动弹出授权提示' }
})

const avatarInitial = computed(() => {
  const name = feishu.value.account?.name || '飞'
  return name.slice(0, 1)
})

const capabilityButtons = {
  draft_review: { label: '发送最新草稿审核', hint: '把最新草稿推送到飞书审批/消息卡片' },
  test_notify: { label: '发送测试通知', hint: '验证授权与消息通道是否正常' },
  bitable_sync: { label: '同步最新草稿到多维表格', hint: '将标题、摘要与状态写入多维表格沉淀台账' }
}

function actionLabel(action) {
  const meta = AUDIT_ACTION[action]
  return meta ? meta.label : action
}

function actionTone(action) {
  return AUDIT_ACTION[action]?.tone || 'neutral'
}

function capabilityDisabled(id) {
  return (id === 'draft_review' || id === 'bitable_sync') && !latestDraft.value
}

async function handleCapability(id) {
  const payload = capabilityDisabled(id) ? null : { draftId: latestDraft.value?.id || null }
  await runFeishuAction(id, payload || {})
}

async function refreshActivity() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await Promise.all([loadFeishu(), loadAudits(), loadOverview()])
    showToast('飞书状态与日志已刷新', 'success', 2200)
  } catch (err) {
    showToast(err.message || '刷新失败', 'error')
  } finally {
    refreshing.value = false
  }
}
</script>

<template>
  <div class="container page">
    <section class="page-head">
      <div>
        <p class="eyebrow">OAuth 2.0 · 授权码 + PKCE</p>
        <h1>飞书集成与授权</h1>
        <p class="page-desc">
          授权后即可使用飞书审批、消息通知与多维表格同步；随时可以「取消链接」，取消后再次使用任何飞书功能都会弹出授权提示。
        </p>
      </div>
      <div class="head-actions">
        <button type="button" class="btn btn-secondary" :disabled="refreshing" @click="refreshActivity">
          {{ refreshing ? '刷新中…' : '刷新状态与日志' }}
        </button>
      </div>
    </section>

    <section class="card feishu-hero" :class="linked ? 'is-linked' : expired ? 'is-expired' : 'is-unlinked'">
      <div class="hero-main">
        <div class="account-avatar" :class="{ ghost: !linked }" aria-hidden="true">
          <template v-if="linked">{{ avatarInitial }}</template>
          <svg v-else viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
            <path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1" />
          </svg>
        </div>
        <div class="hero-info">
          <div class="hero-tags">
            <span class="badge" :class="statusMeta.tone">{{ statusMeta.label }}</span>
            <span class="badge neutral">{{ MODE_LABEL[feishu.mode] || '演示模式' }}</span>
            <span v-if="feishu.revokePending" class="badge amber">有 {{ feishu.revokeQueueSize }} 条待补偿撤销</span>
          </div>
          <h2>{{ statusMeta.title }}</h2>
          <p class="hero-desc">{{ statusMeta.desc }}</p>

          <div v-if="linked" class="account-grid">
            <div class="account-cell">
              <span>邮箱</span>
              <strong>{{ feishu.account?.email || '未返回' }}</strong>
            </div>
            <div class="account-cell">
              <span>open_id</span>
              <strong>{{ feishu.account?.openIdMasked }}</strong>
            </div>
            <div class="account-cell">
              <span>授权时间</span>
              <strong>{{ formatFull(feishu.account?.linkedAt) }}</strong>
            </div>
            <div class="account-cell">
              <span>access_token 过期</span>
              <strong>{{ formatDateTime(feishu.account?.expiresAt) }}</strong>
            </div>
            <div class="account-cell">
              <span>refresh_token 过期</span>
              <strong>{{ formatDateTime(feishu.account?.refreshExpiresAt) }}</strong>
            </div>
            <div class="account-cell">
              <span>令牌状态</span>
              <strong>{{ TOKEN_STATUS_LABEL[feishu.account?.tokenStatus] || feishu.account?.tokenStatus }}</strong>
            </div>
          </div>

          <div v-if="feishu.scopeDetails?.length" class="scope-chips">
            <span v-for="item in feishu.scopeDetails" :key="item.scope" class="scope-chip" :title="item.label">
              {{ item.scope }}
            </span>
          </div>
        </div>
      </div>

      <div class="hero-actions">
        <template v-if="linked">
          <button type="button" class="btn btn-secondary" :disabled="state.busy.authorize" @click="startDirectConnect">
            <span v-if="state.busy.authorize" class="spinner" aria-hidden="true"></span>
            {{ state.busy.authorize ? '正在前往…' : '重新授权' }}
          </button>
          <button type="button" class="btn btn-danger-outline" @click="requestUnlinkFeishu">取消链接</button>
        </template>
        <template v-else>
          <button type="button" class="btn btn-primary btn-lg" :disabled="state.busy.authorize" @click="startDirectConnect">
            <span v-if="state.busy.authorize" class="spinner" aria-hidden="true"></span>
            {{ state.busy.authorize ? '正在前往授权…' : '去授权' }}
          </button>
        </template>
        <p class="hero-hint">
          {{ linked ? '「取消链接」会立即清除本地令牌并调用飞书撤销接口' : '授权请求 5 分钟内有效且只能使用一次' }}
        </p>
      </div>
    </section>

    <section class="section-block">
      <div class="block-head">
        <div>
          <h2>飞书能力（均需授权后使用）</h2>
          <p class="section-sub">未链接时点击任意能力，会先弹出「检测到你在使用飞书相关功能，请授权」提示；点击「去授权」完成后自动继续该操作。</p>
        </div>
        <RouterLink v-if="latestDraft" to="/drafts" class="text-link">查看最新草稿 →</RouterLink>
      </div>
      <div class="capability-grid">
        <article v-for="cap in feishu.capabilities" :key="cap.id" class="card capability-card">
          <div class="cap-head">
            <span class="cap-icon" :class="cap.id" aria-hidden="true">
              <svg v-if="cap.id === 'draft_review'" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5 12.5l4.2 4.2L19 7" />
              </svg>
              <svg v-else-if="cap.id === 'test_notify'" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
                <path d="M10.3 20a2 2 0 0 0 3.4 0" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="4" y="4" width="16" height="16" rx="3" />
                <path d="M4 10h16M10 10v10" />
              </svg>
            </span>
            <span class="badge" :class="linked ? 'blue' : 'neutral'">{{ linked ? '可立即使用' : '需先授权' }}</span>
          </div>
          <h3>{{ cap.label }}</h3>
          <p class="cap-desc">{{ cap.description }}</p>
          <p v-if="capabilityDisabled(cap.id)" class="cap-hint">需先生成一篇草稿后使用</p>
          <p v-else class="cap-hint">{{ capabilityButtons[cap.id]?.hint }}</p>
          <button
            type="button"
            class="btn btn-sm"
            :class="linked && !capabilityDisabled(cap.id) ? 'btn-primary' : 'btn-secondary'"
            :disabled="capabilityDisabled(cap.id)"
            @click="handleCapability(cap.id)"
          >
            {{ capabilityButtons[cap.id]?.label || '立即使用' }}
          </button>
        </article>
      </div>
    </section>

    <section class="card flow-card">
      <div class="block-head">
        <div>
          <h2>授权与取消链接流程</h2>
          <p class="section-sub">前端全局弹窗拦截 + 后端 409 守卫 + 单次 state 与令牌加密，保证授权过程安全可追溯。</p>
        </div>
      </div>
      <ol class="flow-steps">
        <li>
          <span class="flow-index">1</span>
          <strong>触发飞书功能</strong>
          <p>未授权时前端弹出提示，或直接点击「去授权」。</p>
        </li>
        <li>
          <span class="flow-index">2</span>
          <strong>飞书 OAuth 同意</strong>
          <p>后端生成 state + PKCE，跳转授权页（演示模式为模拟授权页）。</p>
        </li>
        <li>
          <span class="flow-index">3</span>
          <strong>回调绑定与加密</strong>
          <p>state 校验并立即消费，换取令牌后 AES-256-GCM 加密保存。</p>
        </li>
        <li>
          <span class="flow-index">4</span>
          <strong>自动继续或取消链接</strong>
          <p>授权成功自动重试刚才的操作；「取消链接」清除本地令牌并调用远程撤销。</p>
        </li>
      </ol>
      <details class="oauth-details">
        <summary>OAuth 配置信息</summary>
        <dl>
          <div>
            <dt>应用名称</dt>
            <dd>{{ feishu.appName }}</dd>
          </div>
          <div>
            <dt>运行模式</dt>
            <dd>{{ MODE_LABEL[feishu.mode] || '演示模式' }}（{{ feishu.mode === 'live' ? '真实飞书 OAuth' : '本地模拟授权页' }}）</dd>
          </div>
          <div>
            <dt>授权回调地址</dt>
            <dd>{{ state.settingsPayload?.runtime?.feishu?.redirectUri || '—' }}</dd>
          </div>
          <div>
            <dt>申请的权限</dt>
            <dd>{{ (feishu.scopes || []).join(' ') || '—' }}</dd>
          </div>
          <div>
            <dt>审批 / 多维表格</dt>
            <dd>
              审批定义：{{ state.settingsPayload?.runtime?.feishu?.approvalConfigured ? '已配置' : '未配置（默认发送消息卡片）' }} ·
              多维表格：{{ state.settingsPayload?.runtime?.feishu?.bitableConfigured ? '已配置' : '未配置' }}
            </dd>
          </div>
        </dl>
      </details>
    </section>

    <section class="activity-grid">
      <div class="card activity-card">
        <div class="block-head">
          <div>
            <h2>最近飞书操作</h2>
            <p class="section-sub">最近 20 条能力调用记录（仅保留业务结果，不包含令牌）。</p>
          </div>
        </div>
        <div v-if="state.actions.length" class="activity-list">
          <div v-for="item in state.actions" :key="item.id" class="activity-row">
            <span class="badge" :class="item.mode === 'mock' ? 'neutral' : 'blue'">{{ item.featureLabel }}</span>
            <div class="activity-main">
              <strong>{{ item.detail }}</strong>
              <span>{{ formatFull(item.createdAt) }} · 操作人：{{ item.createdBy }}</span>
            </div>
          </div>
        </div>
        <p v-else class="muted-text">还没有飞书操作记录。</p>
      </div>

      <div class="card activity-card">
        <div class="block-head">
          <div>
            <h2>授权审计日志</h2>
            <p class="section-sub">记录授权、拦截、取消链接、撤销补偿与能力调用等关键事件。</p>
          </div>
        </div>
        <div v-if="audits.length" class="activity-list">
          <div v-for="item in audits" :key="item.id" class="activity-row">
            <span class="badge" :class="actionTone(item.action)">{{ actionLabel(item.action) }}</span>
            <div class="activity-main">
              <strong>{{ item.detail }}</strong>
              <span>{{ formatDateTime(item.at) }} · {{ formatRelative(item.at) }}</span>
            </div>
          </div>
        </div>
        <p v-else class="muted-text">还没有审计记录。</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.feishu-hero {
  padding: 22px;
  margin-bottom: 22px;
  background: linear-gradient(135deg, #ffffff 0%, #f7faff 100%);
  border-color: #dbe6ff;
}
.feishu-hero.is-unlinked {
  background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
  border-color: var(--border);
}
.feishu-hero.is-expired {
  background: linear-gradient(135deg, #ffffff 0%, #fffaf2 100%);
  border-color: #f6ddb8;
}
.hero-main {
  display: flex;
  gap: 18px;
  align-items: flex-start;
}
.account-avatar {
  width: 62px;
  height: 62px;
  border-radius: 18px;
  background: linear-gradient(135deg, #3370ff, #1f9d74);
  color: #fff;
  font-size: 24px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 12px 24px -12px rgba(51, 112, 255, 0.65);
}
.account-avatar.ghost {
  background: #eef2f8;
  color: #7c8798;
  box-shadow: none;
}
.hero-info {
  flex: 1;
  min-width: 0;
}
.hero-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.hero-info h2 {
  margin: 9px 0 6px;
  font-size: 23px;
  line-height: 1.35;
  letter-spacing: -0.015em;
}
.hero-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--text-secondary);
}
.account-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 16px;
}
.account-cell {
  padding: 10px 12px;
  border-radius: 11px;
  background: #fff;
  border: 1px solid var(--border);
  min-width: 0;
}
.account-cell span {
  display: block;
  font-size: 11px;
  color: var(--text-muted);
}
.account-cell strong {
  display: block;
  margin-top: 3px;
  font-size: 12.5px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.scope-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}
.scope-chip {
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--surface-soft);
  border: 1px solid var(--border);
  font-size: 11px;
  color: var(--text-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.hero-actions {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.hero-hint {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.6;
}
.section-block {
  margin-bottom: 22px;
}
.block-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 13px;
}
.block-head h2 {
  margin: 0;
  font-size: 18px;
  letter-spacing: -0.01em;
}
.capability-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.capability-card {
  padding: 18px;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.cap-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.cap-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 11px;
}
.cap-icon.draft_review {
  background: var(--brand-soft);
  color: var(--brand-dark);
}
.cap-icon.test_notify {
  background: var(--feishu-soft);
  color: var(--feishu);
}
.cap-icon.bitable_sync {
  background: var(--purple-soft);
  color: #6d28d9;
}
.capability-card h3 {
  margin: 13px 0 6px;
  font-size: 16px;
}
.cap-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-secondary);
  flex: 1;
}
.cap-hint {
  margin: 10px 0 14px;
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--text-muted);
}
.flow-card {
  padding: 20px;
  margin-bottom: 22px;
}
.flow-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.flow-steps li {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  min-width: 0;
}
.flow-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid var(--border);
  font-size: 12px;
  font-weight: 700;
  color: var(--feishu);
}
.flow-steps strong {
  display: block;
  margin-top: 9px;
  font-size: 13.5px;
}
.flow-steps p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-secondary);
}
.oauth-details {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
  font-size: 13px;
}
.oauth-details summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--text-secondary);
}
.oauth-details dl {
  margin: 12px 0 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 18px;
}
.oauth-details dt {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-bottom: 2px;
}
.oauth-details dd {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.activity-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
.activity-card {
  padding: 20px;
  min-width: 0;
}
.activity-list {
  display: flex;
  flex-direction: column;
  max-height: 430px;
  overflow-y: auto;
  padding-right: 4px;
}
.activity-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 0;
  border-top: 1px solid var(--border);
}
.activity-row:first-child {
  border-top: none;
  padding-top: 0;
}
.activity-row .badge {
  flex-shrink: 0;
  margin-top: 1px;
}
.activity-main {
  min-width: 0;
  flex: 1;
}
.activity-main strong {
  display: block;
  font-size: 12.5px;
  font-weight: 550;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.activity-main span {
  display: block;
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--text-muted);
}
@media (max-width: 1020px) {
  .capability-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .flow-steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .activity-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .hero-main {
    flex-direction: column;
    gap: 12px;
  }
  .account-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .oauth-details dl {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 520px) {
  .account-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .flow-steps {
    grid-template-columns: minmax(0, 1fr);
  }
  .hero-actions .btn {
    width: 100%;
  }
}
</style>
