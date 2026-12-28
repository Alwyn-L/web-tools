import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TOPIC_SEED,
  buildTitleCandidates,
  computeNextRun,
  isScheduleDue,
  mergeSeedTopics,
  pickBestTitle,
  renderCoverSvg,
  renderWechatHtml,
  scoreTitle,
  scoreTopic,
  selectTopic,
  shanghaiClock,
  shanghaiDateKey,
  validateWeights
} from './content.js'

test('validateWeights 校验整数且总和为 100', () => {
  assert.deepEqual(validateWeights({ hot: 40, practical: 40, emotion: 20 }), {
    hot: 40,
    practical: 40,
    emotion: 20
  })
  assert.throws(() => validateWeights({ hot: 50, practical: 40, emotion: 0 }), /必须等于 100/)
  assert.throws(() => validateWeights({ hot: -1, practical: 81, emotion: 20 }), /0–100/)
  assert.throws(() => validateWeights({ hot: 40.5, practical: 39.5, emotion: 20 }), /整数/)
})

test('selectTopic 按权重加权分挑选且排除已用选题', () => {
  const hot = { id: 'a', title: '热点A', category: 'hot', baseScore: 90, publishedAt: '2026-12-25', used: false }
  const practical = {
    id: 'b',
    title: '干货B',
    category: 'practical',
    baseScore: 90,
    publishedAt: '2026-12-24',
    used: false
  }
  const weightsHot = { hot: 70, practical: 10, emotion: 20 }
  assert.equal(selectTopic([hot, practical], weightsHot).topic.id, 'a')
  const weightsPractical = { hot: 10, practical: 70, emotion: 20 }
  assert.equal(selectTopic([hot, practical], weightsPractical).topic.id, 'b')
  assert.equal(scoreTopic(hot, weightsHot) > scoreTopic(practical, weightsHot), true)
  assert.equal(selectTopic([{ ...hot, used: true }], weightsHot), null)
})

test('mergeSeedTopics 幂等补齐内置选题池', () => {
  const first = mergeSeedTopics([])
  assert.equal(first.added, TOPIC_SEED.length)
  const second = mergeSeedTopics(first.topics)
  assert.equal(second.added, 0)
  assert.equal(second.topics.length, TOPIC_SEED.length)
})

test('标题候选 10 个且评分结果可解释', () => {
  const topic = TOPIC_SEED[0]
  const candidates = buildTitleCandidates(topic)
  assert.equal(candidates.length, 10)
  for (const item of candidates) {
    assert.ok(item.score >= 0 && item.score <= 100)
    assert.ok(item.reasons.length > 0)
    assert.ok(item.text.length <= 64)
  }
  const best = pickBestTitle(candidates)
  assert.ok(candidates.every((item) => item.score <= best.score))
  const shortScore = scoreTitle('很短')
  const richScore = scoreTitle('2026 实测：5 个免费 AI 工具，让普通人每天少干 2 小时')
  assert.ok(richScore.score > shortScore.score)
})

test('公众号 HTML 与封面 SVG 会转义外部文本', () => {
  const html = renderWechatHtml({
    title: '<script>alert(1)</script>',
    digest: '摘要 & 说明',
    topic: { category: 'hot', source: '测试来源' },
    sections: [{ heading: '小节', paragraphs: ['段落 <b>加粗</b>'] }],
    cta: '欢迎在看'
  })
  assert.equal(html.includes('<script>'), false)
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(html.includes('inline') === false)
  assert.ok(html.includes('style="'))
  const svg = renderCoverSvg({ title: '<b>标题</b>', category: 'practical', source: '来源' })
  assert.ok(svg.startsWith('<svg'))
  assert.ok(svg.includes('&lt;b&gt;'))
  assert.ok(svg.includes('干货避坑'))
})

test('定时计算基于 Asia/Shanghai 且同日只触发一次', () => {
  assert.equal(shanghaiDateKey(new Date('2026-12-24T23:00:00.000Z')), '2026-12-25')
  assert.equal(shanghaiClock(new Date('2026-12-24T23:00:00.000Z')), '07:00')
  assert.equal(computeNextRun('07:30', new Date('2026-12-24T23:00:00.000Z')), '2026-12-24T23:30:00.000Z')
  assert.equal(computeNextRun('07:30', new Date('2026-12-25T00:00:00.000Z')), '2026-12-25T23:30:00.000Z')
  const dueAt = new Date('2026-12-24T23:30:00.000Z')
  assert.equal(isScheduleDue('07:30', dueAt, null), true)
  assert.equal(isScheduleDue('07:30', dueAt, '2026-12-25'), false)
  assert.equal(isScheduleDue('07:30', new Date('2026-12-24T23:31:00.000Z'), null), false)
  assert.throws(() => computeNextRun('25:00'), /超出范围/)
})
