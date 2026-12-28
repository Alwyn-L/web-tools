<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { saveSettings, state } from '../store/appStore.js'
import { MODE_LABEL } from '../utils/format.js'

const form = reactive({
  scheduleTime: '07:30',
  autoPushDraft: true,
  notifyFeishu: false,
  hot: 40,
  practical: 40,
  emotion: 20,
  sources: []
})
const saveError = ref('')
const savedSnapshot = ref('')

function snapshotOf(data) {
  return JSON.stringify({
    scheduleTime: data.scheduleTime,
    autoPushDraft: data.autoPushDraft,
    notifyFeishu: data.notifyFeishu,
    topicWeights: data.topicWeights,
    sources: data.sources
  })
}

function syncForm() {
  const settings = state.settingsPayload?.settings
  if (!settings) return
  form.scheduleTime = settings.scheduleTime
  form.autoPushDraft = settings.autoPushDraft
  form.notifyFeishu = settings.notifyFeishu
  form.hot = settings.topicWeights.hot
  form.practical = settings.topicWeights.practical
  form.emotion = settings.topicWeights.emotion
  form.sources = (settings.sources || []).map((item) => ({ ...item }))
  savedSnapshot.value = snapshotOf(settings)
  saveError.value = ''
}

watch(
  () => state.settingsPayload,
  () => syncForm(),
  { immediate: true }
)

const runtime = computed(() => state.settingsPayload?.runtime || {})
const commands = computed(() => state.settingsPayload?.commands || {})

const weightSum = computed(() => Number(form.hot || 0) + Number(form.practical || 0) + Number(form.emotion || 0))

const formError = computed(() => {
  if (!/^\d{2}:\d{2}$/.test(form.scheduleTime)) return '定时时间格式必须为 HH:mm'
  for (const [label, value] of [
    ['热点', form.hot],
    ['干货', form.practical],
    ['情绪', form.emotion]
  ]) {
    const num = Number(value)
    if (!Number.isInteger(num) || num < 0 || num > 100) return `${label}权重必须是 0–100 的整数`
  }
  if (weightSum.value !== 100) return `选题权重之和必须等于 100，当前为 ${weightSum.value}`
  return ''
})

const dirty = computed(() => {
  if (!state.settingsPayload?.settings) return false
  return (
    snapshotOf({
      scheduleTime: form.scheduleTime,
      autoPushDraft: form.autoPushDraft,
      notifyFeishu: form.notifyFeishu,
      topicWeights: { hot: Number(form.hot), practical: Number(form.practical), emotion: Number(form.emotion) },
      sources: form.sources
    }) !== savedSnapshot.value
  )
})

const checklist = computed(() => {
  const feishu = runtime.value.feishu || {}
  const wechat = runtime.value.wechat || {}
  const llm = runtime.value.llm || {}
  return [
    {
      label: '飞书 OAuth 凭证与回调',
      status: feishu.mode === 'live' ? (feishu.appIdMasked ? 'ok' : 'warn') : 'info',
      detail:
        feishu.mode === 'live'
          ? feishu.appIdMasked
            ? `实时模式，AppID ${feishu.appIdMasked}；请确认开发者后台已配置回调地址 ${feishu.redirectUri}`
            : '实时模式缺少 FEISHU_APP_ID / FEISHU_APP_SECRET'
          : '演示模式：使用本地模拟授权页，配置 FEISHU_APP_ID / FEISHU_APP_SECRET 后自动切换实时模式'
    },
    {
      label: '公众号草稿箱权限',
      status: wechat.mode === 'live' ? (wechat.configured ? 'ok' : 'warn') : 'info',
      detail:
        wechat.mode === 'live'
          ? wechat.configured
            ? `实时模式，AppID ${wechat.appIdMasked}；请确认公众号为认证号并已开通草稿箱接口`
            : '实时模式缺少 WECHAT_APP_ID / WECHAT_APP_SECRET'
          : '演示模式：草稿仅保存在本地 store.json，不调用微信接口'
    },
    {
      label: '服务器 IP 白名单',
      status: wechat.mode === 'live' ? 'warn' : 'info',
      detail:
        wechat.mode === 'live'
          ? '需将服务器公网 IP 加入公众平台 → 设置与开发 → 基本配置 → IP 白名单，否则获取 access_token 报 40164'
          : '切换实时模式后，需把公网 IP 加入公众号 IP 白名单'
    },
    {
      label: '封面素材（实时推送）',
      status: wechat.mode === 'live' ? (wechat.coverConfigured ? 'ok' : 'warn') : 'info',
      detail: wechat.coverConfigured
        ? '已配置 WECHAT_COVER_URL，实时推送时会下载并上传为公众号封面素材'
        : '站内封面为 SVG 预览；实时推送需配置 WECHAT_COVER_URL（jpg/png）或接入文生图服务'
    },
    {
      label: 'AI 写作模型',
      status: llm.mode === 'live' ? 'ok' : 'info',
      detail:
        llm.mode === 'live'
          ? `实时模式：${llm.model}（${llm.apiBase}），失败时自动回退模板写作`
          : '演示模板写作：无需外部密钥，输出结构与实时模型一致'
    },
    {
      label: '人工审核与发表确认',
      status: 'info',
      detail:
        '强制流程：只写草稿不自动群发；飞书审核 + 公众号后台手动发表 + 回到本项目标记已发表（群发每日 1 次，需原创校验）'
    }
  ]
})

const statusText = { ok: '已就绪', warn: '需配置', info: '说明' }

async function handleSave() {
  saveError.value = ''
  if (formError.value) {
    saveError.value = formError.value
    return
  }
  const result = await saveSettings({
    scheduleTime: form.scheduleTime,
    autoPushDraft: Boolean(form.autoPushDraft),
    notifyFeishu: Boolean(form.notifyFeishu),
    topicWeights: {
      hot: Number(form.hot),
      practical: Number(form.practical),
      emotion: Number(form.emotion)
    },
    sources: form.sources.map((item) => ({
      id: item.id,
      name: item.name,
      type: item.type,
      url: item.url,
      enabled: Boolean(item.enabled)
    }))
  })
  if (!result.ok) {
    saveError.value = result.message
  }
}

function resetForm() {
  syncForm()
}
</script>

<template>
  <div class="container page">
    <section class="page-head">
      <div>
        <p class="eyebrow">调度 · 权重 · 部署</p>
        <h1>设置与运行配置</h1>
        <p class="page-desc">配置每日定时、选题权重与内容来源；查看运行模式、配置检查清单与 Windows 部署命令。</p>
      </div>
    </section>

    <div class="settings-grid">
      <section class="card settings-card">
        <div class="section-head">
          <div>
            <h2>每日自动更新设置</h2>
            <p class="section-sub">保存后立即生效；定时任务按 Asia/Shanghai 时区在后台每 20 秒检查一次。</p>
          </div>
          <span v-if="dirty" class="badge amber">有未保存修改</span>
        </div>

        <div class="form-grid">
          <label class="field">
            <span class="field-label">每日定时时间</span>
            <input v-model="form.scheduleTime" type="time" class="input" aria-label="每日定时时间" />
            <span class="field-hint">建议 07:30 前后，方便人工在早高峰前审稿。</span>
          </label>

          <div class="field toggle-field">
            <div>
              <span class="field-label">自动推送公众号草稿箱</span>
              <span class="field-hint">开启后流水线生成草稿会立即调用草稿箱接口；关闭后需在草稿箱手动推送。</span>
            </div>
            <label class="switch">
              <input v-model="form.autoPushDraft" type="checkbox" aria-label="自动推送公众号草稿箱" />
              <span class="switch-track"></span>
            </label>
          </div>

          <div class="field toggle-field">
            <div>
              <span class="field-label">生成后自动发送飞书审核</span>
              <span class="field-hint">需先链接飞书账号；未授权时会跳过通知，不阻断草稿生成。</span>
            </div>
            <label class="switch">
              <input v-model="form.notifyFeishu" type="checkbox" aria-label="生成后自动发送飞书审核" />
              <span class="switch-track"></span>
            </label>
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-head">
            <div>
              <h3>选题权重</h3>
              <p class="section-sub">三项之和必须等于 100；权重越高，该类选题的加权分越高。</p>
            </div>
            <span class="badge" :class="weightSum === 100 ? 'green' : 'red'">当前合计 {{ weightSum }}%</span>
          </div>
          <div class="weight-inputs">
            <label class="field">
              <span class="field-label">热点解读（%）</span>
              <input v-model.number="form.hot" type="number" min="0" max="100" step="1" class="input" />
            </label>
            <label class="field">
              <span class="field-label">干货避坑（%）</span>
              <input v-model.number="form.practical" type="number" min="0" max="100" step="1" class="input" />
            </label>
            <label class="field">
              <span class="field-label">情绪共鸣（%）</span>
              <input v-model.number="form.emotion" type="number" min="0" max="100" step="1" class="input" />
            </label>
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-head">
            <div>
              <h3>内容来源</h3>
              <p class="section-sub">控制选题收集阶段启用的来源；演示模式下选题来自内置选题池与已收集快照。</p>
            </div>
          </div>
          <div class="source-list">
            <label v-for="source in form.sources" :key="source.id" class="source-row">
              <input v-model="source.enabled" type="checkbox" />
              <span class="source-main">
                <strong>{{ source.name }}</strong>
                <small>{{ source.type }} · {{ source.url || '内置精选，无外部抓取地址' }}</small>
              </span>
              <span class="badge" :class="source.enabled ? 'green' : 'neutral'">{{ source.enabled ? '已启用' : '已停用' }}</span>
            </label>
          </div>
        </div>

        <div v-if="saveError || formError" class="form-error" role="alert">{{ saveError || formError }}</div>

        <div class="form-actions">
          <button type="button" class="btn btn-ghost" :disabled="state.busy.saveSettings || !dirty" @click="resetForm">
            重置修改
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="state.busy.saveSettings || Boolean(formError) || !dirty"
            @click="handleSave"
          >
            <span v-if="state.busy.saveSettings" class="spinner" aria-hidden="true"></span>
            {{ state.busy.saveSettings ? '保存中…' : '保存设置' }}
          </button>
        </div>
      </section>

      <div class="settings-side">
        <section class="card settings-card">
          <div class="section-head">
            <div>
              <h2>运行模式</h2>
              <p class="section-sub">未配置真实凭证时自动使用演示模式，便于本地完整验证流程。</p>
            </div>
          </div>
          <div class="runtime-list">
            <div class="runtime-item">
              <div class="runtime-top">
                <strong>AI 写作</strong>
                <span class="badge" :class="runtime.llm?.mode === 'live' ? 'green' : 'neutral'">
                  {{ MODE_LABEL[runtime.llm?.mode] || '演示模式' }}
                </span>
              </div>
              <p class="runtime-desc">{{ runtime.llm?.model }} · {{ runtime.llm?.apiBase }}</p>
            </div>
            <div class="runtime-item">
              <div class="runtime-top">
                <strong>微信公众号</strong>
                <span class="badge" :class="runtime.wechat?.mode === 'live' ? 'green' : 'neutral'">
                  {{ MODE_LABEL[runtime.wechat?.mode] || '演示模式' }}
                </span>
              </div>
              <p class="runtime-desc">
                AppID：{{ runtime.wechat?.appIdMasked || '未配置' }} · 作者：{{ runtime.wechat?.author }} · 封面素材：{{
                  runtime.wechat?.coverConfigured ? '已配置' : '未配置'
                }}
              </p>
            </div>
            <div class="runtime-item">
              <div class="runtime-top">
                <strong>飞书 OAuth</strong>
                <span class="badge" :class="runtime.feishu?.mode === 'live' ? 'green' : 'neutral'">
                  {{ MODE_LABEL[runtime.feishu?.mode] || '演示模式' }}
                </span>
              </div>
              <p class="runtime-desc">
                AppID：{{ runtime.feishu?.appIdMasked || '未配置（使用模拟授权页）' }} · 回调：{{
                  runtime.feishu?.redirectUri
                }}
              </p>
              <p class="runtime-desc">Scopes：{{ (runtime.feishu?.scopes || []).join(' ') }}</p>
            </div>
          </div>
        </section>

        <section class="card settings-card">
          <div class="section-head">
            <div>
              <h2>配置检查清单</h2>
              <p class="section-sub">按清单逐项确认后再切换到实时模式。</p>
            </div>
          </div>
          <ul class="check-list">
            <li v-for="item in checklist" :key="item.label" :class="item.status">
              <span class="check-badge">{{ statusText[item.status] }}</span>
              <div>
                <strong>{{ item.label }}</strong>
                <p>{{ item.detail }}</p>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <section class="card settings-card deploy-card">
      <div class="section-head">
        <div>
          <h2>Windows 部署与定时任务</h2>
          <p class="section-sub">开发、构建、常驻运行与每天定时触发的可直接执行命令（在仓库根目录执行）。</p>
        </div>
      </div>
      <div class="deploy-grid">
        <div class="deploy-item">
          <h3>本地开发</h3>
          <pre><code>npm install
npm run dev:wechat-agent</code></pre>
          <p>启动后访问 <code>http://127.0.0.1:8901</code>，Vite 中间件同时提供 <code>/api/*</code>。</p>
        </div>
        <div class="deploy-item">
          <h3>构建与生产运行</h3>
          <pre><code>npm run build -w @web-tools/wechat-agent
npm run start:wechat-agent</code></pre>
          <p>独立 Node 服务提供 <code>dist/</code> 静态资源与 API，日志写入 <code>apps/wechat-agent/data/logs/app.log</code>。</p>
        </div>
        <div class="deploy-item">
          <h3>每日定时任务（任务计划程序）</h3>
          <pre><code>powershell -ExecutionPolicy Bypass -File apps/wechat-agent/scripts/install-task.ps1
powershell -ExecutionPolicy Bypass -File apps/wechat-agent/scripts/uninstall-task.ps1</code></pre>
          <p>注册每天 07:30 触发的 Windows 任务；脚本会自动检查服务并在未运行时启动，再调用生成接口。</p>
        </div>
        <div class="deploy-item">
          <h3>测试与验收</h3>
          <pre><code>npm run test -w @web-tools/wechat-agent
npm run build -w @web-tools/wechat-agent</code></pre>
          <p>覆盖 OAuth state 单次消费/过期、取消链接、权限守卫、公众号错误码映射、选题权重与接口闭环。</p>
        </div>
      </div>
      <div class="env-table">
        <h3>关键环境变量</h3>
        <div class="env-grid">
          <code>FEISHU_APP_ID / FEISHU_APP_SECRET</code>
          <span>配置后飞书自动切换为实时 OAuth；否则使用模拟授权页</span>
          <code>FEISHU_REDIRECT_URI</code>
          <span>飞书开发者后台配置的回调地址，需与请求一致</span>
          <code>FEISHU_SCOPES</code>
          <span>默认 auth:user.id:read contact:user.base:readonly offline_access；同步多维表格需追加 bitable:app</span>
          <code>FEISHU_APPROVAL_CODE</code>
          <span>可选；配置后草稿审核走飞书审批实例，默认发送消息卡片</span>
          <code>FEISHU_BITABLE_APP_TOKEN / FEISHU_BITABLE_TABLE_ID</code>
          <span>可选；多维表格同步目标</span>
          <code>WECHAT_APP_ID / WECHAT_APP_SECRET</code>
          <span>配置后公众号切换为实时模式；需认证公众号 + IP 白名单</span>
          <code>WECHAT_COVER_URL</code>
          <span>实时推送公众号封面素材（jpg/png）</span>
          <code>LLM_API_KEY / LLM_MODEL / LLM_API_BASE</code>
          <span>可选；配置后使用 OpenAI 兼容接口生成正文，失败自动回退模板</span>
          <code>FEISHU_TOKEN_KEY</code>
          <span>令牌加密密钥（AES-256-GCM），生产环境必须修改</span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.settings-side {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.settings-card {
  padding: 20px;
  min-width: 0;
}
.form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.field-hint {
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}
.input {
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--border-strong);
  background: #fff;
  font: inherit;
  font-size: 14px;
  color: var(--text);
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.input:focus {
  outline: none;
  border-color: var(--brand);
  box-shadow: 0 0 0 3px rgba(31, 157, 116, 0.14);
}
.toggle-field {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px 14px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
}
.toggle-field .field-hint {
  display: block;
  margin-top: 3px;
}
.switch {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  cursor: pointer;
}
.switch input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.switch-track {
  width: 44px;
  height: 26px;
  border-radius: 999px;
  background: #cbd4e1;
  transition: background 0.2s ease;
  position: relative;
  display: inline-block;
}
.switch-track::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.25);
  transition: transform 0.2s ease;
}
.switch input:checked + .switch-track {
  background: var(--brand);
}
.switch input:checked + .switch-track::after {
  transform: translateX(18px);
}
.switch input:focus-visible + .switch-track {
  box-shadow: 0 0 0 3px rgba(31, 157, 116, 0.25);
}
.form-section {
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--border);
}
.form-section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 12px;
}
.form-section-head h3 {
  margin: 0;
  font-size: 15px;
}
.weight-inputs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.source-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.source-row {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 10px 12px;
  border-radius: 11px;
  border: 1px solid var(--border);
  background: #fff;
  cursor: pointer;
}
.source-row input {
  width: 16px;
  height: 16px;
  accent-color: var(--brand);
  flex-shrink: 0;
}
.source-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.source-main strong {
  font-size: 13px;
}
.source-main small {
  font-size: 11.5px;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.form-error {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13px;
  line-height: 1.6;
}
.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.runtime-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.runtime-item {
  padding: 12px 13px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
}
.runtime-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.runtime-top strong {
  font-size: 13.5px;
}
.runtime-desc {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-secondary);
  overflow-wrap: anywhere;
}
.check-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.check-list li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.check-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 650;
  margin-top: 1px;
}
.check-list li.ok .check-badge {
  background: var(--brand-soft);
  color: var(--brand-dark);
}
.check-list li.warn .check-badge {
  background: var(--amber-soft);
  color: var(--amber);
}
.check-list li.info .check-badge {
  background: var(--surface-soft);
  color: var(--text-secondary);
  border: 1px solid var(--border);
}
.check-list strong {
  display: block;
  font-size: 13px;
  line-height: 1.5;
}
.check-list p {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-secondary);
  overflow-wrap: anywhere;
}
.deploy-card {
  margin-top: 18px;
}
.deploy-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.deploy-item {
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface-soft);
  min-width: 0;
}
.deploy-item h3,
.env-table h3 {
  margin: 0 0 8px;
  font-size: 14px;
}
.deploy-item pre {
  margin: 0 0 8px;
  padding: 11px 12px;
  border-radius: 10px;
  background: #101828;
  color: #e6edf7;
  font-size: 12px;
  line-height: 1.7;
  overflow-x: auto;
  white-space: pre;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.deploy-item p {
  margin: 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-secondary);
}
.deploy-item code,
.env-grid code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
}
.deploy-item p code {
  padding: 1px 5px;
  border-radius: 5px;
  background: #e9eef6;
}
.env-table {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.env-grid {
  display: grid;
  grid-template-columns: minmax(220px, 0.9fr) minmax(0, 1.6fr);
  gap: 7px 14px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-secondary);
}
.env-grid code {
  color: var(--text);
  font-weight: 600;
  overflow-wrap: anywhere;
}
@media (max-width: 1080px) {
  .settings-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .weight-inputs {
    grid-template-columns: minmax(0, 1fr);
  }
  .deploy-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .env-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }
  .env-grid span {
    margin-bottom: 8px;
  }
  .toggle-field {
    align-items: flex-start;
  }
  .form-actions .btn {
    flex: 1;
  }
}
</style>
