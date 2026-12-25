import {
  commitMatchesUser,
  formatDate,
  isMergeBranchCommit,
  normalizeUserMatcher,
  toValidDate
} from './weekly-stats.js'

function safeNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function publicUser(matcher) {
  if (!matcher) {
    return null
  }
  return {
    id: matcher.id,
    username: matcher.username,
    name: matcher.name,
    emails: matcher.emails,
    source: matcher.source,
    matchBy: matcher.matchBy
  }
}

function quarterRange(year, quarter) {
  const start = new Date(year, (quarter - 1) * 3, 1, 0, 0, 0, 0)
  const end = new Date(year, quarter * 3, 0, 23, 59, 59, 999)
  return { start, end }
}

function normalizeCommit(commit) {
  const additions = safeNumber(commit.stats?.additions ?? commit.additions)
  const deletions = safeNumber(commit.stats?.deletions ?? commit.deletions)
  const projectId = commit.projectId || 'unknown'
  return {
    hash: commit.hash || '',
    shortHash: commit.shortHash || String(commit.hash || '').slice(0, 8),
    title:
      commit.title ||
      String(commit.message || '').split('\n')[0] ||
      '(无提交说明)',
    message: commit.message || '',
    authorName: commit.authorName || '',
    authorEmail: commit.authorEmail || '',
    committedAt: commit.committedAt,
    webUrl: commit.webUrl || '',
    additions,
    deletions,
    projectId,
    projectName: commit.projectName || projectId
  }
}

/**
 * 按自然年 / 季度汇总提交记录。
 * 每个季度固定输出 4 个季度（Q4 → Q1 倒序），包含各项目明细与月度分布。
 */
export function buildQuarterStats(rawCommits, rawUser, options = {}) {
  const scope = options.scope === 'all' ? 'all' : 'mine'
  const matcher = normalizeUserMatcher(rawUser)
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentQuarter = Math.floor(now.getMonth() / 3) + 1

  const scoped = []
  for (const commit of rawCommits || []) {
    if (isMergeBranchCommit(commit)) {
      continue
    }
    if (scope === 'mine') {
      if (!matcher || matcher.matchBy === 'none') {
        continue
      }
      if (!commitMatchesUser(commit, matcher)) {
        continue
      }
    }
    const date = toValidDate(commit.committedAt)
    if (!date) {
      continue
    }
    scoped.push({ commit, date })
  }

  const yearSet = new Set(scoped.map((item) => item.date.getFullYear()))
  yearSet.add(currentYear)
  const requestedYear = Number(options.year)
  if (Number.isFinite(requestedYear) && requestedYear > 2000) {
    yearSet.add(Math.floor(requestedYear))
  }
  const years = [...yearSet].sort((a, b) => b - a)
  const year = Number.isFinite(requestedYear) && requestedYear > 2000
    ? Math.floor(requestedYear)
    : years[0]

  const yearItems = scoped.filter((item) => item.date.getFullYear() === year)
  const quarters = []
  const allProjects = new Map()
  let totalCommits = 0
  let totalAdditions = 0
  let totalDeletions = 0

  for (const quarter of [4, 3, 2, 1]) {
    const { start, end } = quarterRange(year, quarter)
    const items = yearItems
      .filter((item) => item.date >= start && item.date <= end)
      .sort((a, b) => a.date.getTime() - b.date.getTime())

    const projectMap = new Map()
    const monthBuckets = new Map()
    const dayKeys = new Set()
    let additions = 0
    let deletions = 0

    for (const { commit, date } of items) {
      const record = normalizeCommit(commit)
      additions += record.additions
      deletions += record.deletions
      dayKeys.add(formatDate(date))

      const monthKey = `${year}-${String(date.getMonth() + 1).padStart(2, '0')}`
      const monthStat = monthBuckets.get(monthKey) || {
        month: monthKey,
        label: `${date.getMonth() + 1}月`,
        commitCount: 0,
        additions: 0,
        deletions: 0
      }
      monthStat.commitCount += 1
      monthStat.additions += record.additions
      monthStat.deletions += record.deletions
      monthBuckets.set(monthKey, monthStat)

      const projectStat = projectMap.get(record.projectId) || {
        projectId: record.projectId,
        projectName: record.projectName,
        commitCount: 0,
        additions: 0,
        deletions: 0,
        totalChanged: 0,
        commits: []
      }
      projectStat.commitCount += 1
      projectStat.additions += record.additions
      projectStat.deletions += record.deletions
      projectStat.totalChanged += record.additions + record.deletions
      projectStat.commits.push(record)
      projectMap.set(record.projectId, projectStat)

      const total = allProjects.get(record.projectId) || {
        projectId: record.projectId,
        projectName: record.projectName,
        commitCount: 0,
        additions: 0,
        deletions: 0,
        totalChanged: 0
      }
      total.commitCount += 1
      total.additions += record.additions
      total.deletions += record.deletions
      total.totalChanged += record.additions + record.deletions
      allProjects.set(record.projectId, total)
    }

    totalCommits += items.length
    totalAdditions += additions
    totalDeletions += deletions

    const projects = [...projectMap.values()]
      .map((project) => ({
        ...project,
        commits: project.commits.sort(
          (a, b) =>
            new Date(a.committedAt).getTime() -
            new Date(b.committedAt).getTime()
        )
      }))
      .sort(
        (a, b) =>
          b.commitCount - a.commitCount ||
          a.projectName.localeCompare(b.projectName, 'zh-CN')
      )

    const months = [0, 1, 2].map((offset) => {
      const monthDate = new Date(year, (quarter - 1) * 3 + offset, 1)
      const monthKey = `${year}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`
      const stat = monthBuckets.get(monthKey) || {
        commitCount: 0,
        additions: 0,
        deletions: 0
      }
      return {
        month: monthKey,
        label: `${monthDate.getMonth() + 1}月`,
        commitCount: stat.commitCount,
        additions: stat.additions,
        deletions: stat.deletions
      }
    })

    const startLabel = formatDate(start)
    const endLabel = formatDate(end)
    quarters.push({
      key: `${year}-Q${quarter}`,
      year,
      quarter,
      label: `Q${quarter}`,
      title: `${year}年 Q${quarter}`,
      quarterStart: startLabel,
      quarterEnd: endLabel,
      rangeLabel: `${startLabel.replace(/-/g, '/')} ~ ${endLabel.replace(/-/g, '/')}`,
      isCurrentQuarter: year === currentYear && quarter === currentQuarter,
      isFuture: start.getTime() > now.getTime(),
      isBlank: items.length === 0,
      commitCount: items.length,
      additions,
      deletions,
      totalChanged: additions + deletions,
      activeDays: dayKeys.size,
      activeMonths: months.filter((month) => month.commitCount > 0).length,
      projectCount: projects.length,
      months,
      projects
    })
  }

  const activeQuarters = quarters.filter((quarter) => quarter.commitCount > 0)
    .length

  return {
    user: publicUser(matcher),
    scope,
    year,
    years,
    summary: {
      year,
      totalCommits,
      additions: totalAdditions,
      deletions: totalDeletions,
      totalChanged: totalAdditions + totalDeletions,
      totalQuarters: 4,
      activeQuarters,
      blankQuarters: 4 - activeQuarters,
      projectCount: allProjects.size,
      projects: [...allProjects.values()].sort(
        (a, b) =>
          b.commitCount - a.commitCount ||
          a.projectName.localeCompare(b.projectName, 'zh-CN')
      )
    },
    quarters
  }
}
