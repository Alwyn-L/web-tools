import { reactive } from 'vue'
import { api } from '../services/api.js'

const PENDING_KEY = 'wa_pending_feishu_action'

export const state = reactive({
  booting: true,
  bootError: '',
  overview: null,
  feishu: null,
  topics: [],
  topicWeights: { hot: 40, practical: 40, emotion: 20 },
  topicStrategy: {},
  drafts: [],
  runs: [],
  audits: [],
  actions: [],
  settingsPayload: null,
  busy: {
    run: false,
    refreshTopics: false,
    pushDraft: '',
    authorize: false,
    saveSettings: false,
    refreshAll: false
  },
  toasts: [],
  authModal: {
    open: false,
    feature: '',
    featureLabel: '',
    description: '',
    draftId: null,
    reason: '',
    loading: false,
    error: ''
  },
  confirm: {
    open: false,
    title: '',
    message: '',
    confirmText: '确认',
    cancelText: '再想想',
    tone: 'primary',
    loading: false,
    error: '',
    action: null
  }
})

let toastSeq = 0

export function showToast(message, type = 'info', duration = 3600) {
  const id = ++toastSeq
  state.toasts.push({ id, message, type })
  if (state.toasts.length > 5) {
    state.toasts.shift()
  }
  window.setTimeout(() => dismissToast(id), duration)
  return id
}

export function dismissToast(id) {
  const index = state.toasts.findIndex((item) => item.id === id)
  if (index >= 0) {
    state.toasts.splice(index, 1)
  }
}

export async function loadFeishu() {
  const status = await api.get('/api/feishu/status')
  state.feishu = status
  if (state.overview) {
    state.overview.feishu = status
  }
  return status
}

export async function loadOverview() {
  const data = await api.get('/api/overview')
  state.overview = data
  state.feishu = data.feishu
  return data
}

export async function loadTopics() {
  const data = await api.get('/api/topics')
  state.topics = data.topics || []
  state.topicWeights = data.weights || { hot: 40, practical: 40, emotion: 20 }
  state.topicStrategy = data.strategy || {}
  return data
}

export async function loadDrafts() {
  const data = await api.get('/api/drafts')
  state.drafts = data.drafts || []
  return state.drafts
}

export async function loadRuns() {
  const data = await api.get('/api/runs')
  state.runs = data.runs || []
  return state.runs
}

export async function loadAudits() {
  const data = await api.get('/api/feishu/audits')
  state.audits = data.audits || []
  state.actions = data.actions || []
  return data
}

export async function loadSettings() {
  const data = await api.get('/api/settings')
  state.settingsPayload = data
  return data
}

export async function loadAll() {
  state.booting = true
  state.bootError = ''
  try {
    await Promise.all([loadOverview(), loadTopics(), loadDrafts(), loadRuns(), loadAudits(), loadSettings()])
  } catch (err) {
    state.bootError = err.message || '初始化数据失败'
  } finally {
    state.booting = false
  }
}

export async function refreshAllData() {
  if (state.busy.refreshAll) return
  state.busy.refreshAll = true
  try {
    await Promise.all([loadOverview(), loadTopics(), loadDrafts(), loadRuns(), loadAudits(), loadSettings()])
    showToast('数据已刷新', 'success', 2200)
  } catch (err) {
    showToast(err.message || '刷新数据失败', 'error')
  } finally {
    state.busy.refreshAll = false
  }
}

/* ------------------------------ 飞书授权弹窗 ------------------------------ */

function capabilityMeta(feature) {
  if (feature === 'connect') {
    return { label: '连接飞书账号', description: '授权后绑定飞书身份，用于审批、消息通知与多维表格协作' }
  }
  const found = state.feishu?.capabilities?.find((item) => item.id === feature)
  return found || { label: '飞书相关功能', description: '该功能需要授权链接飞书账号后使用' }
}

export function openFeishuAuthModal({ feature = 'draft_review', draftId = null, reason = '' } = {}) {
  const meta = capabilityMeta(feature)
  state.authModal = {
    open: true,
    feature,
    featureLabel: meta.label,
    description: meta.description,
    draftId,
    reason,
    loading: false,
    error: ''
  }
}

export function closeFeishuAuthModal() {
  if (state.authModal.loading) return
  state.authModal.open = false
  state.authModal.error = ''
}

export function clearPendingAction() {
  try {
    window.sessionStorage.removeItem(PENDING_KEY)
  } catch {
    // 忽略 sessionStorage 不可用
  }
}

function savePendingAction(pending) {
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    // 忽略 sessionStorage 不可用
  }
}

function takePendingAction() {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY)
    window.sessionStorage.removeItem(PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    clearPendingAction()
    return null
  }
}

function currentHashPath() {
  const hash = window.location.hash.replace(/^#/, '')
  const pathOnly = hash.split('?')[0]
  return pathOnly && pathOnly.startsWith('/') ? pathOnly : '/feishu'
}

export async function goAuthorizeFromModal() {
  if (state.authModal.loading) return
  state.authModal.loading = true
  state.authModal.error = ''
  const feature = state.authModal.feature || 'draft_review'
  const redirectPath = currentHashPath()
  try {
    savePendingAction({
      feature,
      draftId: state.authModal.draftId || null,
      redirectPath
    })
    const data = await api.get(
      `/api/feishu/authorize-url?feature=${encodeURIComponent(feature)}&redirectPath=${encodeURIComponent(redirectPath)}`
    )
    state.authModal.open = false
    window.location.assign(data.url)
  } catch (err) {
    state.authModal.loading = false
    state.authModal.error = err.message || '获取授权链接失败，请稍后重试'
  }
}

export async function startDirectConnect() {
  if (state.busy.authorize) return
  state.busy.authorize = true
  try {
    clearPendingAction()
    const data = await api.get('/api/feishu/authorize-url?feature=connect&redirectPath=%2Ffeishu')
    window.location.assign(data.url)
  } catch (err) {
    state.busy.authorize = false
    showToast(err.message || '获取授权链接失败，请稍后重试', 'error')
  }
}

export async function runFeishuAction(feature, { draftId = null, silent = false } = {}) {
  if (!state.feishu?.linked) {
    openFeishuAuthModal({ feature, draftId, reason: 'unlinked' })
    return false
  }
  try {
    const data = await api.post(`/api/feishu/actions/${feature}`, draftId ? { draftId } : {})
    if (!silent) {
      showToast(data.action.detail || '飞书操作已完成', 'success', 4600)
    }
    await Promise.all([loadFeishu(), loadDrafts(), loadAudits(), loadOverview()].map((promise) => promise.catch(() => {})))
    return true
  } catch (err) {
    if (err.code === 'FEISHU_AUTH_REQUIRED' || err.code === 'FEISHU_TOKEN_EXPIRED') {
      await loadFeishu().catch(() => {})
      openFeishuAuthModal({
        feature,
        draftId,
        reason: err.code === 'FEISHU_TOKEN_EXPIRED' ? 'expired' : 'unauthorized'
      })
      return false
    }
    showToast(err.message || '飞书操作失败，请稍后重试', 'error', 5200)
    return false
  }
}

export async function handleFeishuReturn(router, route) {
  const result = route.query.feishu
  if (!result) return
  state.busy.authorize = false
  await Promise.all([loadFeishu().catch(() => {}), loadOverview().catch(() => {})])
  if (result === 'linked') {
    const name = state.feishu?.account?.name
    showToast(name ? `飞书授权成功，已绑定账号「${name}」` : '飞书授权成功', 'success', 4200)
    const pending = takePendingAction()
    if (pending?.feature) {
      const ok = await runFeishuAction(pending.feature, { draftId: pending.draftId || null })
      if (!ok) {
        showToast('授权已生效，但上次操作未自动完成，请在当前页面重试', 'warning', 4600)
      }
    }
  } else if (result === 'denied') {
    clearPendingAction()
    showToast('已取消飞书授权，功能尚未启用', 'info', 3800)
  } else {
    clearPendingAction()
    const reasonMap = {
      state_invalid: '授权请求已失效，请返回应用重新发起授权',
      exchange_failed: '飞书令牌换取失败，请稍后重试',
      live_not_configured: '当前未配置真实飞书凭证，请通过演示授权页完成授权'
    }
    showToast(reasonMap[route.query.reason] || '飞书授权失败，请重试', 'error', 5200)
  }
  const nextQuery = { ...route.query }
  delete nextQuery.feishu
  delete nextQuery.reason
  router.replace({ path: route.path, query: nextQuery })
  await Promise.all([loadDrafts(), loadAudits(), loadOverview()].map((promise) => promise.catch(() => {})))
}

/* ------------------------------ 确认弹窗 ------------------------------ */

export function openConfirmDialog({ title, message, confirmText = '确认', cancelText = '再想想', tone = 'primary', action }) {
  state.confirm = {
    open: true,
    title,
    message,
    confirmText,
    cancelText,
    tone,
    loading: false,
    error: '',
    action
  }
}

export function closeConfirmDialog() {
  if (state.confirm.loading) return
  state.confirm.open = false
  state.confirm.action = null
  state.confirm.error = ''
}

export async function confirmDialogAction() {
  const action = state.confirm.action
  if (!action || state.confirm.loading) return
  state.confirm.loading = true
  state.confirm.error = ''
  try {
    await action()
    state.confirm.open = false
    state.confirm.action = null
  } catch (err) {
    state.confirm.error = err.message || '操作失败，请重试'
  } finally {
    state.confirm.loading = false
  }
}

export function requestUnlinkFeishu() {
  openConfirmDialog({
    title: '取消飞书链接？',
    message:
      '取消后将无法使用飞书审批、消息通知与多维表格同步；本地授权令牌会立即清除，并调用飞书接口撤销远程令牌。再次使用飞书功能时会提示重新授权，历史审计记录仍会保留。',
    confirmText: '确认取消链接',
    cancelText: '再想想',
    tone: 'danger',
    action: async () => {
      const data = await api.post('/api/feishu/unlink', {})
      await Promise.all([loadFeishu(), loadAudits(), loadOverview(), loadDrafts()].map((promise) => promise.catch(() => {})))
      if (data.unlink.revokePending) {
        showToast('本地已取消链接；飞书侧令牌撤销失败，已加入补偿队列后台重试', 'warning', 5600)
      } else {
        showToast('已取消飞书链接，再次使用飞书功能需重新授权', 'success', 4400)
      }
    }
  })
}

/* ------------------------------ Agent / 草稿动作 ------------------------------ */

export async function runAgent(topicId = null) {
  if (state.busy.run) return null
  state.busy.run = true
  try {
    const data = await api.post('/api/agent/run', topicId ? { topicId } : {})
    const { run, draft } = data
    if (run.status === 'success') {
      showToast(
        draft ? `已生成草稿《${draft.title}》，标题评分 ${draft.titleScore} 分` : '内容生成完成',
        'success',
        4600
      )
    } else {
      showToast(`生成失败：${run.error || '请查看流水线步骤'}`, 'error', 5600)
    }
    await Promise.all([loadOverview(), loadDrafts(), loadRuns(), loadTopics()].map((promise) => promise.catch(() => {})))
    return data
  } catch (err) {
    showToast(err.message || '触发运行失败', 'error')
    return null
  } finally {
    state.busy.run = false
  }
}

export async function pushDraftToWechat(draftId) {
  if (state.busy.pushDraft) return null
  state.busy.pushDraft = draftId
  try {
    const data = await api.post(`/api/drafts/${draftId}/push-wechat`, {})
    const warning = data.draft.wechat?.warning
    showToast(
      warning || '已写入公众号草稿箱，请到公众号后台人工审核后发表',
      data.draft.wechat?.mode === 'mock' ? 'info' : 'success',
      5400
    )
    await Promise.all([loadDrafts(), loadOverview()])
    return data.draft
  } catch (err) {
    showToast(err.message || '推送公众号草稿箱失败', 'error', 5800)
    return null
  } finally {
    state.busy.pushDraft = ''
  }
}

export function requestMarkPublished(draft) {
  openConfirmDialog({
    title: '确认已手动发表？',
    message: `请确认你已在公众号后台完成《${draft.title}》的审核与发表。标记只更新本地状态，不会调用微信接口，也不会触发群发。`,
    confirmText: '标记为已发表',
    cancelText: '先不标记',
    tone: 'primary',
    action: async () => {
      await api.post(`/api/drafts/${draft.id}/mark-published`, {})
      await Promise.all([loadDrafts(), loadOverview()])
      showToast('已标记为手动发表', 'success', 3200)
    }
  })
}

export async function refreshTopicsAction() {
  if (state.busy.refreshTopics) return
  state.busy.refreshTopics = true
  try {
    const data = await api.post('/api/topics/refresh', {})
    showToast(
      data.added > 0 ? `已补充 ${data.added} 个新选题` : `选题库已是最新（共 ${data.total} 个）`,
      'success',
      3200
    )
    await Promise.all([loadTopics(), loadOverview()])
  } catch (err) {
    showToast(err.message || '刷新选题库失败', 'error')
  } finally {
    state.busy.refreshTopics = false
  }
}

export async function saveSettings(patch) {
  if (state.busy.saveSettings) return { ok: false, message: '正在保存，请稍候' }
  state.busy.saveSettings = true
  try {
    const data = await api.put('/api/settings', patch)
    state.settingsPayload = data
    state.topicWeights = { ...data.settings.topicWeights }
    showToast('设置已保存', 'success', 3000)
    await Promise.all([loadOverview(), loadTopics()].map((promise) => promise.catch(() => {})))
    return { ok: true, data }
  } catch (err) {
    return { ok: false, message: err.message || '保存设置失败' }
  } finally {
    state.busy.saveSettings = false
  }
}
