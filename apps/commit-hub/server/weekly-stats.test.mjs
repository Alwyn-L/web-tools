import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildWeeklyStats,
  endOfNaturalWeek,
  formatDate,
  startOfNaturalWeek
} from './weekly-stats.js'

const USER = {
  name: '张三',
  username: 'zhangsan',
  emails: ['zhangsan@example.com'],
  source: 'config'
}

function makeCommit(overrides = {}) {
  return {
    projectId: 'tms',
    projectName: 'TMS',
    hash: 'abcdef1234567890',
    shortHash: 'abcdef12',
    title: 'feat: 示例提交',
    message: 'feat: 示例提交',
    authorName: '张三',
    authorEmail: 'zhangsan@example.com',
    committedAt: '2026-12-23T10:00:00+08:00',
    stats: { additions: 10, deletions: 2, total: 12 },
    ...overrides
  }
}

test('自然周边界：周一 00:00:00 至 周日 23:59:59，跨年正确划分', () => {
  const newYearWeek = startOfNaturalWeek('2027-01-01T12:00:00+08:00')
  assert.equal(formatDate(newYearWeek), '2026-12-28')
  assert.equal(formatDate(endOfNaturalWeek(newYearWeek)), '2027-01-03')

  const sunday = startOfNaturalWeek('2026-12-27T23:59:59+08:00')
  assert.equal(formatDate(sunday), '2026-12-21')
  assert.equal(formatDate(endOfNaturalWeek(sunday)), '2026-12-27')

  const monday = startOfNaturalWeek('2026-12-28T00:00:00+08:00')
  assert.equal(formatDate(monday), '2026-12-28')
})

test('跨月周：11/30 周一至 12/06 周日归属同一周，12/07 进入新周', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'a1',
        committedAt: '2026-11-30T00:00:00+08:00',
        stats: { additions: 5, deletions: 1 }
      }),
      makeCommit({
        hash: 'a2',
        committedAt: '2026-12-06T23:59:59+08:00',
        stats: { additions: 3, deletions: 0 }
      }),
      makeCommit({
        hash: 'a3',
        committedAt: '2026-12-07T00:00:00+08:00',
        stats: { additions: 2, deletions: 2 }
      })
    ],
    USER,
    { now: '2026-12-09T12:00:00+08:00' }
  )
  assert.equal(stats.weeks.length, 2)
  assert.equal(stats.weeks[0].rangeLabel, '2026-11-30 ~ 2026-12-06')
  assert.equal(stats.weeks[0].commitCount, 2)
  assert.equal(stats.weeks[1].rangeLabel, '2026-12-07 ~ 2026-12-13')
  assert.equal(stats.weeks[1].commitCount, 1)
})

test('跨年周：2026-12-31 与 2027-01-02 同属 2026-12-28 ~ 2027-01-03', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'b1',
        committedAt: '2027-01-04T09:00:00+08:00',
        stats: { additions: 1, deletions: 0 }
      }),
      makeCommit({
        hash: 'b2',
        committedAt: '2026-12-31T10:00:00+08:00',
        stats: { additions: 8, deletions: 2 }
      }),
      makeCommit({
        hash: 'b3',
        committedAt: '2027-01-02T23:30:00+08:00',
        stats: { additions: 4, deletions: 1 }
      })
    ],
    USER,
    { now: '2027-01-05T12:00:00+08:00' }
  )
  assert.equal(stats.weeks.length, 2)
  assert.equal(stats.weeks[0].rangeLabel, '2026-12-28 ~ 2027-01-03')
  assert.equal(stats.weeks[0].commitCount, 2)
  assert.equal(stats.weeks[0].additions, 12)
  assert.equal(stats.weeks[0].deletions, 3)
  assert.equal(stats.weeks[1].rangeLabel, '2027-01-04 ~ 2027-01-10')
  assert.equal(stats.weeks[1].commitCount, 1)
})

test('账号过滤：仅保留邮箱绑定的当前用户提交，排除其他用户与同名不同邮箱', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({ hash: 'c1', authorEmail: 'zhangsan@example.com' }),
      makeCommit({ hash: 'c2', authorEmail: 'lisi@example.com', authorName: '李四' }),
      makeCommit({ hash: 'c3', authorEmail: 'zhangsan@other.com', authorName: '张三' }),
      makeCommit({ hash: 'c4', authorEmail: 'ZHANGSAN@EXAMPLE.COM' })
    ],
    USER,
    { now: '2026-12-24T12:00:00+08:00' }
  )
  assert.equal(stats.user.matchBy, 'email')
  assert.equal(stats.summary.totalCommits, 2)
  assert.equal(stats.weeks.length, 1)
  assert.equal(stats.weeks[0].commitCount, 2)
  assert.equal(stats.weeks[0].projects[0].commits.length, 2)
})

test('账号过滤：未绑定邮箱时按姓名精确匹配', () => {
  const nameOnlyUser = { name: '张三', emails: [] }
  const stats = buildWeeklyStats(
    [
      makeCommit({ hash: 'd1', authorName: '张三' }),
      makeCommit({ hash: 'd2', authorName: '李四' })
    ],
    nameOnlyUser,
    { now: '2026-12-24T12:00:00+08:00' }
  )
  assert.equal(stats.user.matchBy, 'name')
  assert.equal(stats.summary.totalCommits, 1)
})

test('空白周：无提交的周也按时间顺序补齐，并带完整 7 天零分布', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'e1',
        committedAt: '2026-12-08T10:00:00+08:00',
        stats: { additions: 6, deletions: 1 }
      }),
      makeCommit({
        hash: 'e2',
        committedAt: '2026-12-29T11:00:00+08:00',
        stats: { additions: 9, deletions: 3 }
      })
    ],
    USER,
    { now: '2026-12-30T12:00:00+08:00' }
  )
  assert.equal(stats.weeks.length, 4)
  assert.deepEqual(
    stats.weeks.map((week) => week.rangeLabel),
    [
      '2026-12-07 ~ 2026-12-13',
      '2026-12-14 ~ 2026-12-20',
      '2026-12-21 ~ 2026-12-27',
      '2026-12-28 ~ 2027-01-03'
    ]
  )
  assert.equal(stats.summary.totalWeeks, 4)
  assert.equal(stats.summary.activeWeeks, 2)
  assert.equal(stats.summary.blankWeeks, 2)
  const blankWeek = stats.weeks[1]
  assert.equal(blankWeek.isBlank, true)
  assert.equal(blankWeek.commitCount, 0)
  assert.equal(blankWeek.daily.length, 7)
  assert.ok(blankWeek.daily.every((day) => day.commitCount === 0))
  assert.equal(blankWeek.projects.length, 0)
})

test('每周统计维度：提交数、每日分布、代码量增减与项目分组正确', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'f1',
        projectId: 'tms',
        projectName: 'TMS',
        committedAt: '2026-12-21T09:00:00+08:00',
        stats: { additions: 100, deletions: 10 }
      }),
      makeCommit({
        hash: 'f2',
        projectId: 'tms',
        projectName: 'TMS',
        committedAt: '2026-12-23T14:00:00+08:00',
        stats: { additions: 20, deletions: 5 }
      }),
      makeCommit({
        hash: 'f3',
        projectId: 'mms',
        projectName: 'MMS',
        committedAt: '2026-12-23T16:00:00+08:00',
        stats: { additions: 30, deletions: 7 }
      })
    ],
    USER,
    { now: '2026-12-24T12:00:00+08:00' }
  )
  const week = stats.weeks[0]
  assert.equal(week.rangeLabel, '2026-12-21 ~ 2026-12-27')
  assert.equal(week.commitCount, 3)
  assert.equal(week.additions, 150)
  assert.equal(week.deletions, 22)
  assert.equal(week.totalChanged, 172)
  assert.equal(week.activeDays, 2)
  assert.equal(week.daily[0].weekdayLabel, '周一')
  assert.equal(week.daily[0].commitCount, 1)
  assert.equal(week.daily[1].commitCount, 0)
  assert.equal(week.daily[2].weekdayLabel, '周三')
  assert.equal(week.daily[2].commitCount, 2)
  assert.equal(week.daily[2].additions, 50)
  assert.equal(week.daily[2].deletions, 12)
  assert.equal(week.daily[6].weekdayLabel, '周日')
  assert.equal(week.projects.length, 2)
  assert.equal(week.projects[0].projectName, 'TMS')
  assert.equal(week.projects[0].commitCount, 2)
  assert.equal(week.projects[1].projectName, 'MMS')
  assert.equal(week.projects[1].additions, 30)
  assert.equal(stats.summary.projects.length, 2)
  assert.equal(stats.summary.totalCommits, 3)
})

test('过滤 Merge branch 分支合并提交，普通提交保留', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'm1',
        title: "Merge branch 'feature/quarter' into 'master'",
        message: "Merge branch 'feature/quarter' into 'master'\n\nSee merge request",
        committedAt: '2026-12-21T09:00:00+08:00',
        stats: { additions: 500, deletions: 100 }
      }),
      makeCommit({
        hash: 'm2',
        title: 'Merge remote-tracking branch origin/master',
        message: 'Merge remote-tracking branch origin/master',
        committedAt: '2026-12-22T09:00:00+08:00',
        stats: { additions: 300, deletions: 50 }
      }),
      makeCommit({
        hash: 'n1',
        title: 'feat: 合并分支后的业务功能',
        message: 'feat: 合并分支后的业务功能',
        committedAt: '2026-12-23T09:00:00+08:00',
        stats: { additions: 20, deletions: 3 }
      })
    ],
    USER,
    { now: '2026-12-24T12:00:00+08:00' }
  )
  assert.equal(stats.summary.totalCommits, 1)
  assert.equal(stats.summary.additions, 20)
  assert.equal(stats.summary.deletions, 3)
  const week = stats.weeks[0]
  assert.equal(week.commitCount, 1)
  assert.equal(week.projects[0].commits[0].title, 'feat: 合并分支后的业务功能')
})

test('当前周无提交时仍保留本周卡片，并标记为当前周空白周', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'g1',
        committedAt: '2026-12-23T10:00:00+08:00',
        stats: { additions: 8, deletions: 2 }
      })
    ],
    USER,
    { now: '2026-12-28T10:00:00+08:00' }
  )
  assert.equal(stats.weeks.length, 2)
  const currentWeek = stats.weeks[1]
  assert.equal(currentWeek.rangeLabel, '2026-12-28 ~ 2027-01-03')
  assert.equal(currentWeek.isCurrentWeek, true)
  assert.equal(currentWeek.isBlank, true)
  assert.equal(currentWeek.commitCount, 0)
  assert.equal(currentWeek.daily.length, 7)
  assert.ok(currentWeek.daily.every((day) => day.commitCount === 0))
  assert.equal(stats.summary.currentWeekCommits, 0)
  assert.equal(stats.summary.totalCommits, 1)
  assert.equal(stats.summary.activeWeeks, 1)
  assert.equal(stats.summary.blankWeeks, 1)
})

test('当前周已有提交时不会重复追加周卡片', () => {
  const stats = buildWeeklyStats(
    [
      makeCommit({
        hash: 'h1',
        committedAt: '2026-12-28T09:30:00+08:00',
        stats: { additions: 5, deletions: 1 }
      })
    ],
    USER,
    { now: '2026-12-28T10:00:00+08:00' }
  )
  assert.equal(stats.weeks.length, 1)
  const currentWeek = stats.weeks[0]
  assert.equal(currentWeek.rangeLabel, '2026-12-28 ~ 2027-01-03')
  assert.equal(currentWeek.isCurrentWeek, true)
  assert.equal(currentWeek.isBlank, false)
  assert.equal(currentWeek.commitCount, 1)
  assert.equal(stats.summary.currentWeekCommits, 1)
})
