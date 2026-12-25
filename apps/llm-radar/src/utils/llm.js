/**
 * LLM Radar 纯函数工具：国家元数据、榜单排序、层级分组、雷达图坐标与时间格式化
 */

export const COUNTRY_META = {
  CN: {
    code: 'CN',
    label: '中国',
    english: 'China',
    accent: '#e0455a',
    soft: 'rgba(224, 69, 90, 0.1)',
    className: 'is-cn'
  },
  US: {
    code: 'US',
    label: '美国',
    english: 'United States',
    accent: '#2563eb',
    soft: 'rgba(37, 99, 235, 0.1)',
    className: 'is-us'
  }
}

export function getCountryMeta(code) {
  return COUNTRY_META[code] || COUNTRY_META.CN
}

/** 统一将基准分展示为 1 位小数（如 97 → 97.0） */
export function formatScore(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number.toFixed(1) : '—'
}

/** 归一化并排序行业动态（按发布时间倒序） */
export function normalizeNewsPayload(payload) {
  const items = Array.isArray(payload?.items) ? payload.items : []
  const normalized = items
    .filter((item) => item && item.id && item.title)
    .map((item) => ({
      id: String(item.id),
      title: String(item.title),
      summary: String(item.summary || ''),
      publishedAt: String(item.publishedAt || ''),
      source: String(item.source || '行业公开信息'),
      category: String(item.category || '行业动态'),
      companyId: item.companyId || null
    }))
    .sort((a, b) => {
      const dateDiff = new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
      if (dateDiff !== 0 && !Number.isNaN(dateDiff)) {
        return dateDiff
      }
      return a.id.localeCompare(b.id)
    })
  return {
    source: String(payload?.source || '行业动态快照'),
    updatedAt: String(payload?.updatedAt || ''),
    items: normalized
  }
}

/**
 * 按指定评测基准对模型排名。
 * 返回带 rank、score、gapToLeader 的模型列表；缺少该基准分数的模型自动排除。
 */
export function rankByBenchmark(models, benchmarkId) {
  const valid = (Array.isArray(models) ? models : [])
    .map((model) => ({
      ...model,
      score: Number(model?.scores?.[benchmarkId])
    }))
    .filter((model) => Number.isFinite(model.score))
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score
      }
      return String(a.name).localeCompare(String(b.name), 'en')
    })
  const topScore = valid[0]?.score ?? 0
  return valid.map((model, index) => ({
    ...model,
    rank: index + 1,
    gapToLeader: Number((topScore - model.score).toFixed(1))
  }))
}

/** 按综合能力评分排名 */
export function rankByCapability(models) {
  return [...(Array.isArray(models) ? models : [])]
    .filter((model) => Number.isFinite(Number(model?.capability?.score)))
    .sort((a, b) => {
      const diff = Number(b.capability.score) - Number(a.capability.score)
      if (diff !== 0) {
        return diff
      }
      return String(a.name).localeCompare(String(b.name), 'en')
    })
    .map((model, index) => ({
      ...model,
      capabilityRank: index + 1
    }))
}

/** 按能力层级分组（保持 tiers 定义顺序，组内按综合评分倒序） */
export function groupByTier(models, tiers) {
  const ranked = rankByCapability(models)
  return (Array.isArray(tiers) ? tiers : []).map((tier) => ({
    ...tier,
    models: ranked.filter((model) => model.capability?.tier === tier.id),
    count: ranked.filter((model) => model.capability?.tier === tier.id).length
  }))
}

/**
 * 计算模型在全部基准上的平均分（保留 1 位小数）。
 * 模型没有任何已公开基准成绩时返回 null，避免与 0 分混淆。
 */
export function averageBenchmarkScore(model, benchmarks) {
  if (!model?.scores || !Array.isArray(benchmarks) || !benchmarks.length) {
    return null
  }
  const values = benchmarks
    .map((benchmark) => model.scores[benchmark.id])
    .filter((value) => typeof value === 'number' && Number.isFinite(value))
  if (!values.length) {
    return null
  }
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1))
}

/** 计算某国家组的汇总指标（基准均分仅统计有公开成绩的模型） */
export function summarizeCountry(companies, models, countryCode, benchmarks) {
  const countryCompanies = (companies || []).filter((item) => item.country === countryCode)
  const companyIds = new Set(countryCompanies.map((item) => item.id))
  const countryModels = (models || []).filter((model) => companyIds.has(model.companyId))
  const ranked = rankByCapability(countryModels)
  const avgCapability = ranked.length
    ? Number(
        (
          ranked.reduce((sum, model) => sum + Number(model.capability.score), 0) /
          ranked.length
        ).toFixed(1)
      )
    : 0
  const benchmarkAverages = ranked
    .map((model) => averageBenchmarkScore(model, benchmarks))
    .filter((value) => value !== null)
  const avgBenchmark = benchmarkAverages.length
    ? Number(
        (
          benchmarkAverages.reduce((sum, value) => sum + value, 0) /
          benchmarkAverages.length
        ).toFixed(1)
      )
    : 0
  return {
    companyCount: countryCompanies.length,
    modelCount: countryModels.length,
    avgCapability,
    avgBenchmark,
    scoredModelCount: benchmarkAverages.length,
    topModel: ranked[0] || null
  }
}

/** 极坐标转直角坐标：用于雷达图描点 */
export function radarPoint(index, total, ratio, cx, cy, radius) {
  const angle = -Math.PI / 2 + (Math.PI * 2 * index) / total
  const safeRatio = Math.min(Math.max(Number(ratio) || 0, 0), 1)
  return {
    x: Number((cx + radius * safeRatio * Math.cos(angle)).toFixed(2)),
    y: Number((cy + radius * safeRatio * Math.sin(angle)).toFixed(2))
  }
}

/** 根据各维度得分生成雷达图多边形 points 字符串 */
export function radarPolygon(values, maxScore, cx, cy, radius) {
  const list = Array.isArray(values) ? values : []
  if (!list.length) {
    return ''
  }
  const safeMax = Number(maxScore) > 0 ? Number(maxScore) : 100
  return list
    .map((value, index) => {
      const point = radarPoint(index, list.length, Number(value) / safeMax, cx, cy, radius)
      return `${point.x},${point.y}`
    })
    .join(' ')
}

/** 格式化日期时间（如 2026-12-25 10:00） */
export function formatDateTime(value) {
  if (!value) {
    return '—'
  }
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    return String(value)
  }
  const pad = (num) => String(num).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 格式化时间（时:分:秒） */
export function formatClock(value) {
  if (!value) {
    return '—'
  }
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    return String(value)
  }
  const pad = (num) => String(num).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** 格式化日期（YYYY-MM-DD 转为 YYYY.MM.DD 展示） */
export function formatDisplayDate(value) {
  if (!value) {
    return '—'
  }
  return String(value).replace(/-/g, '.')
}
