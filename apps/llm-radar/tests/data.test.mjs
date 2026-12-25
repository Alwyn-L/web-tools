import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { rankByBenchmark } from '../src/utils/llm.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(currentDir, '../public/data')
const snapshot = JSON.parse(
  fs.readFileSync(path.join(dataDir, 'llm-data.json'), 'utf8')
)
const news = JSON.parse(fs.readFileSync(path.join(dataDir, 'news.json'), 'utf8'))

test('基础快照结构完整：基准、层级、公司、模型字段齐全', () => {
  assert.equal(snapshot.meta.snapshot, '2026-12-25')
  assert.ok(snapshot.meta.version.startsWith('2026.12'))
  assert.ok(snapshot.meta.verifiedAt)
  assert.ok(snapshot.meta.disclaimer.includes('2026-12-25'))
  assert.ok(Array.isArray(snapshot.meta.sources) && snapshot.meta.sources.length >= 10)
  for (const source of snapshot.meta.sources) {
    assert.ok(source.label, '数据来源缺少名称')
    assert.ok(
      /^https:\/\//.test(source.url),
      `数据来源链接非法：${source.url}`
    )
  }
  const benchmarkIds = snapshot.benchmarks.map((item) => item.id)
  assert.deepEqual(benchmarkIds, [
    'aa-index',
    'terminal-bench-41',
    'frontier-code-20',
    'terminal-bench-science-01',
    'vals-index'
  ])
  for (const benchmark of snapshot.benchmarks) {
    assert.ok(benchmark.name && benchmark.fullName && benchmark.category)
    assert.ok(benchmark.description && benchmark.evalDate && benchmark.source)
    assert.ok(/^https:\/\//.test(benchmark.sourceUrl))
    assert.equal(benchmark.maxScore, 100)
  }
  assert.deepEqual(
    snapshot.capabilityTiers.map((tier) => tier.id),
    ['S', 'A', 'B']
  )
})

test('公司数据：严格按中国、美国分组，核心模型信息完整', () => {
  const companies = snapshot.companies
  assert.equal(companies.length, 11)
  assert.equal(companies.filter((item) => item.country === 'CN').length, 6)
  assert.equal(companies.filter((item) => item.country === 'US').length, 5)
  const ids = new Set()
  for (const company of companies) {
    assert.ok(!ids.has(company.id), `公司 ID 重复：${company.id}`)
    ids.add(company.id)
    assert.ok(company.name && company.englishName && company.intro)
    assert.ok(company.highlights.length >= 2)
    assert.ok(company.coreModels.length >= 2)
    for (const model of company.coreModels) {
      assert.ok(model.name && model.type && model.note)
      assert.equal(typeof model.openSource, 'boolean')
    }
    assert.ok(company.website.startsWith('https://'))
  }
  const names = companies.map((item) => item.englishName).join(' | ')
  assert.ok(!names.includes('Llama 4 Maverick'), '不应再使用旧版 Llama 4 代表模型')
})

test('模型数据：全部关联到有效公司，最新型号、测评分数与能力层级一致', () => {
  const companyIds = new Set(snapshot.companies.map((item) => item.id))
  const benchmarkIds = snapshot.benchmarks.map((item) => item.id)
  const benchmarkIdSet = new Set(benchmarkIds)
  const modelIds = new Set()
  const evaluatedByCompany = new Map()
  assert.equal(snapshot.models.length, snapshot.companies.length)

  for (const model of snapshot.models) {
    assert.ok(!modelIds.has(model.id), `模型 ID 重复：${model.id}`)
    modelIds.add(model.id)
    assert.ok(companyIds.has(model.companyId), `未知公司：${model.companyId}`)
    evaluatedByCompany.set(
      model.companyId,
      (evaluatedByCompany.get(model.companyId) || 0) + 1
    )
    assert.ok(model.releaseDate && model.contextWindow && model.modelType)
    assert.equal(typeof model.openSource, 'boolean')
    assert.ok(model.scores && typeof model.scores === 'object')

    for (const [benchmarkId, score] of Object.entries(model.scores)) {
      assert.ok(benchmarkIdSet.has(benchmarkId), `${model.name} 引用未知基准：${benchmarkId}`)
      assert.equal(typeof score, 'number', `${model.name} 的 ${benchmarkId} 分数类型错误`)
      assert.ok(score >= 0 && score <= 100, `${model.name} 的 ${benchmarkId} 分数越界`)
    }
    if (model.scoreNotes) {
      for (const [benchmarkId, note] of Object.entries(model.scoreNotes)) {
        assert.ok(benchmarkIdSet.has(benchmarkId), `${model.name} 备注引用未知基准：${benchmarkId}`)
        assert.equal(typeof note, 'string')
        assert.ok(note.length > 0)
      }
    }

    const score = model.capability.score
    const expectedTier = score >= 90 ? 'S' : score >= 85 ? 'A' : 'B'
    assert.equal(
      model.capability.tier,
      expectedTier,
      `${model.name} 综合评分 ${score} 与层级 ${model.capability.tier} 不一致`
    )
    assert.ok(model.capability.strengths.length >= 2)
    assert.ok(model.capability.scenarios.length >= 2)
    assert.ok(model.capability.summary)
  }

  for (const companyId of companyIds) {
    assert.equal(
      evaluatedByCompany.get(companyId),
      1,
      `${companyId} 应有且仅有 1 款代表评测模型`
    )
  }

  // 最新公开型号核验：防止回退到过时快照
  const modelNames = snapshot.models.map((item) => item.name)
  for (const expectedName of [
    'DeepSeek-V4.1-Flash-1214',
    'Qwen4-Max',
    'Seed 2.2 Turbo',
    'GLM-5.4',
    'Kimi K3.1 Pro',
    'ERNIE 5.5 Flash Preview',
    'Claude Opus 5.6',
    'GPT-6.3 Astra',
    'Gemini 4 Neon',
    'Muse Ember 1.1',
    'Grok 4.6'
  ]) {
    assert.ok(modelNames.includes(expectedName), `缺少最新代表模型：${expectedName}`)
  }

  // 允许未公开基准的模型存在（如 Seed 2.2 Turbo），但不能伪造分数
  const seed = snapshot.models.find((item) => item.id === 'seed-2-2-turbo')
  assert.deepEqual(seed.scores, {})

  const tierCounts = snapshot.capabilityTiers.map(
    (tier) => snapshot.models.filter((m) => m.capability.tier === tier.id).length
  )
  assert.deepEqual(tierCounts, [4, 5, 2])
})

test('测评排名准确性：各基准榜首、参与数量与排序符合最新公开数据', () => {
  const expectations = {
    'aa-index': { leader: 'Claude Opus 5.6', score: 65.0, count: 9 },
    'terminal-bench-41': { leader: 'Claude Opus 5.6', score: 73.0, count: 9 },
    'frontier-code-20': { leader: 'Claude Opus 5.6', score: 51.0, count: 8 },
    'terminal-bench-science-01': {
      leader: 'Claude Opus 5.6',
      score: 79.3,
      count: 9
    },
    'vals-index': { leader: 'GPT-6.3 Astra', score: 71.74, count: 6 }
  }
  for (const [benchmarkId, expected] of Object.entries(expectations)) {
    const ranking = rankByBenchmark(snapshot.models, benchmarkId)
    assert.equal(ranking.length, expected.count, `${benchmarkId} 参与数量不符`)
    assert.equal(ranking[0].name, expected.leader, `${benchmarkId} 榜首不符`)
    assert.equal(ranking[0].score, expected.score)
    assert.equal(ranking[0].rank, 1)
    assert.equal(ranking[0].gapToLeader, 0)
    for (let i = 1; i < ranking.length; i += 1) {
      assert.ok(ranking[i - 1].score >= ranking[i].score, `${benchmarkId} 未按降序排列`)
      assert.equal(ranking[i].rank, i + 1)
    }
    const leader = ranking[0]
    const last = ranking[ranking.length - 1]
    assert.ok(leader.score > last.score)
  }

  const tb = rankByBenchmark(snapshot.models, 'terminal-bench-41')
  assert.deepEqual(
    tb.slice(0, 5).map((item) => item.name),
    [
      'Claude Opus 5.6',
      'Kimi K3.1 Pro',
      'GPT-6.3 Astra',
      'Gemini 4 Neon',
      'DeepSeek-V4.1-Flash-1214'
    ]
  )
  const fc = rankByBenchmark(snapshot.models, 'frontier-code-20')
  assert.deepEqual(
    fc.slice(0, 3).map((item) => item.name),
    ['Claude Opus 5.6', 'GPT-6.3 Astra', 'Gemini 4 Neon']
  )
  const vals = rankByBenchmark(snapshot.models, 'vals-index')
  assert.deepEqual(
    vals.slice(0, 3).map((item) => item.name),
    ['GPT-6.3 Astra', 'Claude Opus 5.6', 'Gemini 4 Neon']
  )
})

test('行业动态数据：覆盖最新事件、字段完整、按发布时间倒序且公司关联有效', () => {
  const companyIds = new Set(snapshot.companies.map((item) => item.id))
  assert.ok(news.updatedAt)
  assert.ok(news.items.length >= 12)
  const ids = new Set()
  let previous = Infinity
  for (const item of news.items) {
    assert.ok(!ids.has(item.id), `动态 ID 重复：${item.id}`)
    ids.add(item.id)
    assert.ok(item.title && item.summary && item.publishedAt && item.source)
    assert.ok(item.category)
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(item.publishedAt))
    if (item.companyId) {
      assert.ok(companyIds.has(item.companyId), `动态关联未知公司：${item.companyId}`)
    }
    const time = new Date(item.publishedAt).getTime()
    assert.ok(time <= previous, '行业动态未按发布时间倒序排列')
    previous = time
  }
  const titles = news.items.map((item) => item.title).join(' | ')
  for (const keyword of ['Claude Opus 5.6', 'GPT-6.3 Astra', 'DeepSeek-V4.1-Flash-1214', 'Seed 2.2 Turbo', 'Gemini 4 Neon']) {
    assert.ok(titles.includes(keyword), `行业动态缺少最新关键事件：${keyword}`)
  }
  const latest = news.items[0].publishedAt
  assert.ok(latest >= '2026-12-20', '行业动态首条不是最新事件')
})
