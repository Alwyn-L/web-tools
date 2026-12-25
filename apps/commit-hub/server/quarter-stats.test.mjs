import test from 'node:test'
import assert from 'node:assert/strict'
import { buildQuarterStats } from './quarter-stats.js'

const me = {
  id: 1,
  username: 'zhangsan',
  name: '张三',
  emails: ['zhangsan@example.com'],
  source: 'gitlab'
}

function commit(overrides) {
  return {
    projectId: overrides.projectId ?? 'p1',
    projectName: overrides.projectName ?? '项目一',
    hash: overrides.hash || Math.random().toString(16).slice(2),
    shortHash: overrides.shortHash || 'abc12345',
    title: overrides.title || '功能提交',
    authorName: overrides.authorName || '张三',
    authorEmail: overrides.authorEmail || 'zhangsan@example.com',
    committedAt: overrides.committedAt,
    additions: overrides.additions ?? 10,
    deletions: overrides.deletions ?? 2,
    webUrl: '',
    stats: overrides.stats
  }
}

test('季度边界：Q1 末与 Q2 初、Q4 年末归属正确', () => {
  const commits = [
    commit({ committedAt: '2026-03-31T23:59:59.999+08:00', title: 'Q1 最后一条' }),
    commit({ committedAt: '2026-04-01T00:00:00.000+08:00', title: 'Q2 第一条' }),
    commit({ committedAt: '2026-12-31T23:59:59.999+08:00', title: 'Q4 最后一条' }),
    commit({ committedAt: '2025-12-31T23:59:59.999+08:00', title: '去年提交' })
  ]
  const result = buildQuarterStats(commits, me, { year: 2026, scope: 'mine' })
  const map = Object.fromEntries(result.quarters.map((q) => [q.label, q]))
  assert.deepEqual(
    result.quarters.map((q) => q.label),
    ['Q4', 'Q3', 'Q2', 'Q1']
  )
  assert.equal(map.Q1.commitCount, 1)
  assert.equal(map.Q2.commitCount, 1)
  assert.equal(map.Q3.commitCount, 0)
  assert.equal(map.Q4.commitCount, 1)
  assert.equal(map.Q3.isBlank, true)
  assert.equal(map.Q1.projects[0].commits[0].title, 'Q1 最后一条')
  assert.equal(map.Q4.projects[0].commits[0].title, 'Q4 最后一条')
  assert.equal(result.summary.totalCommits, 3)
  assert.equal(result.summary.activeQuarters, 3)
})

test('按项目分组汇总数量与代码量，并输出月份分布', () => {
  const commits = [
    commit({
      projectId: 'p1',
      projectName: 'TMS',
      committedAt: '2026-01-10T10:00:00+08:00',
      additions: 100,
      deletions: 10,
      title: 'TMS 功能 A'
    }),
    commit({
      projectId: 'p2',
      projectName: 'MMS',
      committedAt: '2026-02-15T10:00:00+08:00',
      additions: 50,
      deletions: 5,
      title: 'MMS 功能 B'
    }),
    commit({
      projectId: 'p1',
      projectName: 'TMS',
      committedAt: '2026-03-20T10:00:00+08:00',
      additions: 20,
      deletions: 3,
      title: 'TMS 功能 C'
    })
  ]
  const result = buildQuarterStats(commits, me, { year: 2026, scope: 'mine' })
  const q1 = result.quarters.find((q) => q.label === 'Q1')
  assert.equal(q1.commitCount, 3)
  assert.equal(q1.additions, 170)
  assert.equal(q1.deletions, 18)
  assert.equal(q1.totalChanged, 188)
  assert.equal(q1.projectCount, 2)
  assert.equal(q1.projects[0].projectName, 'TMS')
  assert.equal(q1.projects[0].commitCount, 2)
  assert.equal(q1.projects[1].projectName, 'MMS')
  assert.equal(q1.projects[0].commitCount + q1.projects[1].commitCount, 3)
  assert.deepEqual(
    q1.months.map((month) => `${month.label}:${month.commitCount}`),
    ['1月:1', '2月:1', '3月:1']
  )
  assert.equal(result.summary.projects[0].commitCount, 2)
})

test('账号过滤：mine 仅统计当前账号，all 统计所有作者', () => {
  const commits = [
    commit({ committedAt: '2026-05-01T10:00:00+08:00', title: '我的提交' }),
    commit({
      committedAt: '2026-05-02T10:00:00+08:00',
      title: '他人提交',
      authorName: '李四',
      authorEmail: 'lisi@example.com'
    })
  ]
  const mine = buildQuarterStats(commits, me, { year: 2026, scope: 'mine' })
  assert.equal(mine.summary.totalCommits, 1)
  assert.equal(mine.quarters.find((q) => q.label === 'Q2').projects[0].commits[0].title, '我的提交')

  const all = buildQuarterStats(commits, me, { year: 2026, scope: 'all' })
  assert.equal(all.summary.totalCommits, 2)
  assert.equal(all.quarters.find((q) => q.label === 'Q2').commitCount, 2)
})

test('未识别账号时 mine 返回空季度，all 仍可统计', () => {
  const commits = [commit({ committedAt: '2026-08-01T10:00:00+08:00' })]
  const mine = buildQuarterStats(commits, null, { year: 2026, scope: 'mine' })
  assert.equal(mine.summary.totalCommits, 0)
  assert.equal(mine.quarters.length, 4)
  assert.equal(mine.quarters.every((q) => q.isBlank), true)

  const all = buildQuarterStats(commits, null, { year: 2026, scope: 'all' })
  assert.equal(all.summary.totalCommits, 1)
})

test('年份列表与默认年份：按提交年份倒序，并包含当前年份', () => {
  const commits = [
    commit({ committedAt: '2024-02-01T10:00:00+08:00' }),
    commit({ committedAt: '2026-02-01T10:00:00+08:00' }),
    commit({ committedAt: '2025-02-01T10:00:00+08:00' })
  ]
  const result = buildQuarterStats(commits, me, { scope: 'mine' })
  assert.equal(result.year, new Date().getFullYear())
  assert.deepEqual(
    [...result.years].sort((a, b) => b - a),
    result.years
  )
  assert.ok(result.years.includes(2024))
  assert.ok(result.years.includes(2025))
  assert.ok(result.years.includes(2026))
})

test('季度统计过滤 Merge branch 分支合并提交', () => {
  const commits = [
    commit({
      hash: 'merge-q1',
      title: "Merge branch 'feature/q1' into 'master'",
      message: "Merge branch 'feature/q1' into 'master'",
      committedAt: '2026-02-10T10:00:00+08:00',
      additions: 1000,
      deletions: 200
    }),
    commit({
      hash: 'normal-q1',
      title: 'feat: Q1 正常功能提交',
      committedAt: '2026-02-11T10:00:00+08:00',
      additions: 30,
      deletions: 4
    }),
    commit({
      hash: 'merge-q4',
      title: 'Merge remote-tracking branch origin/release',
      message: 'Merge remote-tracking branch origin/release',
      authorName: '李四',
      authorEmail: 'lisi@example.com',
      committedAt: '2026-11-05T10:00:00+08:00',
      additions: 800,
      deletions: 90
    })
  ]
  const mine = buildQuarterStats(commits, me, { year: 2026, scope: 'mine' })
  const q1 = mine.quarters.find((q) => q.label === 'Q1')
  assert.equal(mine.summary.totalCommits, 1)
  assert.equal(q1.commitCount, 1)
  assert.equal(q1.additions, 30)
  assert.equal(q1.projects[0].commits[0].title, 'feat: Q1 正常功能提交')

  const all = buildQuarterStats(commits, me, { year: 2026, scope: 'all' })
  assert.equal(all.summary.totalCommits, 1)
  assert.equal(all.quarters.find((q) => q.label === 'Q4').commitCount, 0)
  assert.equal(all.quarters.find((q) => q.label === 'Q4').isBlank, true)
})
