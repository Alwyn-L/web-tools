/**
 * 数据接口层：
 * - 默认读取 public/data 下的静态快照 JSON，便于任意静态托管部署；
 * - 可通过环境变量 VITE_NEWS_API_URL 指向真实的行业资讯接口（需返回 { items: [...] } 结构并允许跨域）；
 * - 所有请求附带时间戳绕过浏览器缓存，确保手动刷新拉取到最新数据。
 */

const BASE_URL = import.meta.env.BASE_URL || '/'

function joinLocalPath(path) {
  const base = BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`
  return `${base}${String(path).replace(/^\/+/, '')}`
}

function withCacheBust(url) {
  const separator = url.includes('?') ? '&' : '?'
  return `${url}${separator}_ts=${Date.now()}`
}

export function getSnapshotEndpoint() {
  return joinLocalPath('data/llm-data.json')
}

export function getNewsEndpoint() {
  const remote = import.meta.env.VITE_NEWS_API_URL
  return remote ? String(remote) : joinLocalPath('data/news.json')
}

async function fetchJson(url, { timeout = 12000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(withCacheBust(url), {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    })
    if (!response.ok) {
      throw new Error(`服务响应异常（HTTP ${response.status}）`)
    }
    try {
      return await response.json()
    } catch {
      throw new Error('数据格式异常，无法解析 JSON 内容')
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('请求超时，请检查网络后重试')
    }
    throw error instanceof Error ? error : new Error('网络请求失败')
  } finally {
    clearTimeout(timer)
  }
}

/** 拉取公司、模型、基准与层级基础数据 */
export async function fetchSnapshot() {
  const data = await fetchJson(getSnapshotEndpoint())
  if (!data || !Array.isArray(data.companies) || !Array.isArray(data.models)) {
    throw new Error('基础数据快照缺失或字段不完整')
  }
  if (!Array.isArray(data.benchmarks) || !Array.isArray(data.capabilityTiers)) {
    throw new Error('评测基准或能力层级配置缺失')
  }
  return data
}

/** 拉取最新行业动态 */
export async function fetchIndustryNews() {
  const data = await fetchJson(getNewsEndpoint())
  if (!data || !Array.isArray(data.items)) {
    throw new Error('行业动态接口返回格式不正确')
  }
  return data
}
