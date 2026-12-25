import test from 'node:test'
import assert from 'node:assert/strict'
import {
  averageBenchmarkScore,
  formatDateTime,
  formatDisplayDate,
  formatScore,
  getCountryMeta,
  groupByTier,
  normalizeNewsPayload,
  radarPoint,
  radarPolygon,
  rankByBenchmark,
  rankByCapability,
  summarizeCountry
} from '../src/utils/llm.js'

const benchmarks = [
  { id: 'mmlu' },
  { id: 'gsm8k' },
  { id: 'humaneval' },
  { id: 'math500' },
  { id: 'gpqa' }
]

const models = [
  {
    id: 'a',
    name: 'Model A',
    companyId: 'c1',
    country: 'CN',
    scores: { mmlu: 88, gsm8k: 95, humaneval: 90, math500: 96, gpqa: 80 },
    capability: { score: 91, tier: 'S' }
  },
  {
    id: 'b',
    name: 'Model B',
    companyId: 'c2',
    country: 'US',
    scores: { mmlu: 90, gsm8k: 95, humaneval: 92, math500: 98, gpqa: 86 },
    capability: { score: 95, tier: 'S' }
  },
  {
    id: 'c',
    name: 'Model C',
    companyId: 'c3',
    country: 'CN',
    scores: { mmlu: 86, gsm8k: 92, humaneval: 84, math500: 91, gpqa: 69 },
    capability: { score: 82, tier: 'B' }
  }
]

test('getCountryMeta：返回正确国家元数据并提供兜底', () => {
  assert.equal(getCountryMeta('CN').label, '中国')
  assert.equal(getCountryMeta('US').label, '美国')
  assert.equal(getCountryMeta('CN').className, 'is-cn')
  assert.equal(getCountryMeta('UNKNOWN').code, 'CN')
})

test('rankByBenchmark：按得分降序排名、计算与榜首差并排除缺分模型', () => {
  const ranking = rankByBenchmark(models, 'mmlu')
  assert.deepEqual(
    ranking.map((item) => [item.rank, item.name, item.score]),
    [
      [1, 'Model B', 90],
      [2, 'Model A', 88],
      [3, 'Model C', 86]
    ]
  )
  assert.equal(ranking[0].gapToLeader, 0)
  assert.equal(ranking[1].gapToLeader, 2)
  assert.equal(ranking[2].gapToLeader, 4)

  const withMissing = [...models, { id: 'd', name: 'No Score', scores: {} }]
  assert.equal(rankByBenchmark(withMissing, 'mmlu').length, 3)
})

test('rankByCapability 与 groupByTier：按综合评分排序并分组', () => {
  const ranked = rankByCapability(models)
  assert.deepEqual(
    ranked.map((item) => item.name),
    ['Model B', 'Model A', 'Model C']
  )
  const groups = groupByTier(models, [
    { id: 'S', name: '旗舰' },
    { id: 'A', name: '进阶' },
    { id: 'B', name: '专精' }
  ])
  assert.equal(groups[0].count, 2)
  assert.equal(groups[1].count, 0)
  assert.equal(groups[2].count, 1)
  assert.equal(groups[0].models[0].name, 'Model B')
})

test('averageBenchmarkScore 与 summarizeCountry 正确聚合', () => {
  assert.equal(averageBenchmarkScore(models[0], benchmarks), 89.8)
  assert.equal(averageBenchmarkScore({ scores: {} }, benchmarks), null)
  assert.equal(averageBenchmarkScore({ scores: { mmlu: null } }, benchmarks), null)
  const companies = [
    { id: 'c1', country: 'CN' },
    { id: 'c2', country: 'US' },
    { id: 'c3', country: 'CN' }
  ]
  const cnSummary = summarizeCountry(companies, models, 'CN', benchmarks)
  assert.equal(cnSummary.companyCount, 2)
  assert.equal(cnSummary.modelCount, 2)
  assert.equal(cnSummary.avgCapability, 86.5)
  assert.equal(cnSummary.topModel.name, 'Model A')

  // 未公开任何基准成绩的模型：综合评分正常参与，基准均分不计入
  const withMissing = [
    ...models,
    {
      id: 'd',
      name: 'No Score',
      companyId: 'c1',
      country: 'CN',
      scores: {},
      capability: { score: 84, tier: 'B' }
    }
  ]
  const cnSummaryWithMissing = summarizeCountry(companies, withMissing, 'CN', benchmarks)
  assert.equal(cnSummaryWithMissing.modelCount, 3)
  assert.equal(cnSummaryWithMissing.scoredModelCount, 2)
  assert.equal(cnSummaryWithMissing.avgBenchmark, 87.1)
})

test('normalizeNewsPayload：过滤非法项并按发布时间倒序', () => {
  const normalized = normalizeNewsPayload({
    source: '测试源',
    updatedAt: '2026-12-25T10:00:00+08:00',
    items: [
      { id: 'old', title: '旧闻', publishedAt: '2026-12-01' },
      { id: 'new', title: '新闻', publishedAt: '2026-12-20', source: 'A' },
      { id: '', title: '无效' },
      { id: 'bad', title: '' }
    ]
  })
  assert.equal(normalized.source, '测试源')
  assert.equal(normalized.items.length, 2)
  assert.equal(normalized.items[0].id, 'new')
  assert.equal(normalized.items[1].id, 'old')
})

test('雷达图坐标：顶点位于顶部，多边形点数量正确', () => {
  const top = radarPoint(0, 5, 1, 200, 150, 100)
  assert.equal(top.x, 200)
  assert.equal(top.y, 50)
  const center = radarPoint(2, 5, 0, 200, 150, 100)
  assert.equal(center.x, 200)
  assert.equal(center.y, 150)

  const polygon = radarPolygon([80, 90, 70, 60, 85], 100, 200, 150, 100)
  const pairs = polygon.split(' ')
  assert.equal(pairs.length, 5)
  for (const pair of pairs) {
    const [x, y] = pair.split(',').map(Number)
    assert.ok(Number.isFinite(x) && Number.isFinite(y))
  }
  assert.equal(radarPolygon([], 100, 200, 150, 100), '')
})

test('日期格式化：输出稳定格式', () => {
  const date = new Date(2026, 11, 25, 9, 5, 7)
  assert.equal(formatDateTime(date), '2026-12-25 09:05')
  assert.equal(formatDisplayDate('2026-12-25'), '2026.12.25')
  assert.equal(formatDisplayDate(''), '—')
  assert.equal(formatScore(97), '97.0')
  assert.equal(formatScore(90.4), '90.4')
  assert.equal(formatScore(undefined), '—')
})
