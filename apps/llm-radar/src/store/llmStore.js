import { reactive } from 'vue'
import { fetchIndustryNews, fetchSnapshot } from '../services/llmApi.js'
import { normalizeNewsPayload } from '../utils/llm.js'

/**
 * 全局响应式状态（轻量单例 store）：
 * 管理基础数据加载、行业动态手动刷新、刷新状态与全局操作反馈。
 */
export const state = reactive({
  loading: true,
  error: '',
  meta: null,
  companies: [],
  models: [],
  benchmarks: [],
  capabilityTiers: [],
  news: [],
  newsSource: '',
  newsUpdatedAt: '',
  initialLoadedAt: null,
  lastRefreshedAt: null,
  refreshCount: 0,
  refreshing: false,
  toast: null,
  lastRefreshAdded: 0
})

let toastTimer = null
let toastId = 0

export function showToast(message, type = 'success', duration = 3400) {
  toastId += 1
  state.toast = { id: toastId, message, type }
  if (toastTimer) {
    clearTimeout(toastTimer)
  }
  toastTimer = setTimeout(() => {
    state.toast = null
    toastTimer = null
  }, duration)
}

export function dismissToast() {
  state.toast = null
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** 初始加载：并行获取基础快照与行业动态 */
export async function loadAll() {
  state.loading = true
  state.error = ''
  try {
    const [snapshot, newsPayload] = await Promise.all([
      fetchSnapshot(),
      fetchIndustryNews()
    ])
    const news = normalizeNewsPayload(newsPayload)
    state.meta = snapshot.meta || null
    state.companies = snapshot.companies || []
    state.models = snapshot.models || []
    state.benchmarks = snapshot.benchmarks || []
    state.capabilityTiers = snapshot.capabilityTiers || []
    state.news = news.items
    state.newsSource = news.source
    state.newsUpdatedAt = news.updatedAt
    state.initialLoadedAt = new Date()
  } catch (error) {
    state.error = error?.message || '数据加载失败，请稍后重试'
  } finally {
    state.loading = false
  }
}

/**
 * 手动刷新最新行业动态：
 * - 刷新期间 refreshing=true，页面按钮、进度条与提示条展示加载状态；
 * - 至少保留 minDuration 毫秒加载反馈，避免一闪而过；
 * - 完成后更新列表、记录刷新时间并弹出结果反馈（新增数量 / 已是最新 / 失败原因）。
 */
export async function refreshNews({ minDuration = 650 } = {}) {
  if (state.refreshing) {
    return { ok: false, skipped: true }
  }
  state.refreshing = true
  const startedAt = Date.now()
  const previousIds = new Set(state.news.map((item) => item.id))
  try {
    const payload = await fetchIndustryNews()
    const normalized = normalizeNewsPayload(payload)
    const elapsed = Date.now() - startedAt
    if (elapsed < minDuration) {
      await wait(minDuration - elapsed)
    }
    const addedCount = normalized.items.filter(
      (item) => !previousIds.has(item.id)
    ).length
    state.news = normalized.items
    state.newsSource = normalized.source
    state.newsUpdatedAt = normalized.updatedAt
    state.lastRefreshedAt = new Date()
    state.refreshCount += 1
    state.lastRefreshAdded = addedCount
    if (addedCount > 0) {
      showToast(
        `刷新成功：新增 ${addedCount} 条动态，当前共 ${normalized.items.length} 条`,
        'success'
      )
    } else {
      showToast(
        `刷新成功：已是最新，共 ${normalized.items.length} 条行业动态`,
        'success'
      )
    }
    return { ok: true, added: addedCount, total: normalized.items.length }
  } catch (error) {
    const elapsed = Date.now() - startedAt
    if (elapsed < Math.min(minDuration, 400)) {
      await wait(Math.min(minDuration, 400) - elapsed)
    }
    const message = error?.message || '未知错误'
    showToast(`刷新失败：${message}`, 'error', 4200)
    return { ok: false, error: message }
  } finally {
    state.refreshing = false
  }
}
