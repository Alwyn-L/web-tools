const WEEKDAY_LABELS = [
  '周一',
  '周二',
  '周三',
  '周四',
  '周五',
  '周六',
  '周日'
]

export function toValidDate(value) {
  if (value == null) {
    return null
  }
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function startOfNaturalWeek(value) {
  const date = toValidDate(value)
  if (!date) {
    return null
  }
  const day = date.getDay()
  const offset = day === 0 ? -6 : 1 - day
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + offset,
    0,
    0,
    0,
    0
  )
}

export function endOfNaturalWeek(value) {
  const start = startOfNaturalWeek(value)
  if (!start) {
    return null
  }
  return new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 6,
    23,
    59,
    59,
    999
  )
}

export function formatDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function normalizeEmailList(values) {
  const set = new Set()
  for (const value of values) {
    const email = String(value || '').trim().toLowerCase()
    if (email) {
      set.add(email)
    }
  }
  return [...set]
}

export function normalizeUserMatcher(user) {
  if (!user) {
    return null
  }
  const rawEmails = []
  if (Array.isArray(user.emails)) {
    rawEmails.push(...user.emails)
  }
  if (user.email) {
    rawEmails.push(user.email)
  }
  const emails = normalizeEmailList(rawEmails)
  const name = String(user.name || user.username || '').trim()
  const username = String(user.username || '').trim()
  const names = normalizeEmailList([name, username])
  const matchBy = emails.length > 0 ? 'email' : names.length > 0 ? 'name' : 'none'

  return {
    id: user.id ?? null,
    username,
    name,
    emails,
    names,
    source: user.source || 'unknown',
    matchBy
  }
}

export function isMergeBranchCommit(commit) {
  const candidates = [
    commit?.title,
    String(commit?.message || '').split('\n')[0]
  ]
  return candidates.some((line) =>
    /^Merge\s+(?:remote-tracking\s+)?branch\b/i.test(String(line || '').trim())
  )
}

export function commitMatchesUser(commit, user) {
  const matcher = normalizeUserMatcher(user)
  if (!commit || !matcher || matcher.matchBy === 'none') {
    return false
  }
  if (matcher.matchBy === 'email') {
    const commitEmail = String(commit.authorEmail || '')
      .trim()
      .toLowerCase()
    return Boolean(commitEmail) && matcher.emails.includes(commitEmail)
  }
  const commitName = String(commit.authorName || '')
    .trim()
    .toLowerCase()
  return Boolean(commitName) && matcher.names.includes(commitName)
}

function emptySummary() {
  return {
    totalCommits: 0,
    additions: 0,
    deletions: 0,
    totalChanged: 0,
    totalWeeks: 0,
    activeWeeks: 0,
    blankWeeks: 0,
    currentWeekCommits: 0,
    firstWeekStart: null,
    lastWeekEnd: null,
    projects: []
  }
}

function safeNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

export function buildWeeklyStats(rawCommits, rawUser, options = {}) {
  const matcher = normalizeUserMatcher(rawUser)
  const summary = emptySummary()

  if (!matcher || matcher.matchBy === 'none') {
    return {
      user: matcher ? publicUser(matcher) : null,
      summary,
      weeks: []
    }
  }

  const now = toValidDate(options.now) || new Date()
  const currentMonday = startOfNaturalWeek(now)
  const currentWeekKey = formatDate(currentMonday)
  const weekBuckets = new Map()
  const allProjects = new Map()
  let totalAdditions = 0
  let totalDeletions = 0
  let totalCommits = 0
  let currentWeekCommits = 0

  for (const commit of rawCommits || []) {
    if (isMergeBranchCommit(commit)) {
      continue
    }
    if (!commitMatchesUser(commit, matcher)) {
      continue
    }
    const date = toValidDate(commit.committedAt)
    if (!date) {
      continue
    }
    const monday = startOfNaturalWeek(date)
    const key = formatDate(monday)
    if (key === currentWeekKey) {
      currentWeekCommits += 1
    }
    if (!weekBuckets.has(key)) {
      weekBuckets.set(key, { monday, items: [] })
    }
    weekBuckets.get(key).items.push({ commit, date })

    const additions = safeNumber(commit.stats?.additions)
    const deletions = safeNumber(commit.stats?.deletions)
    totalAdditions += additions
    totalDeletions += deletions
    totalCommits += 1

    const projectId = commit.projectId || 'unknown'
    const projectName = commit.projectName || projectId
    const projectTotal = allProjects.get(projectId) || {
      projectId,
      projectName,
      commitCount: 0,
      additions: 0,
      deletions: 0,
      totalChanged: 0
    }
    projectTotal.commitCount += 1
    projectTotal.additions += additions
    projectTotal.deletions += deletions
    projectTotal.totalChanged += additions + deletions
    allProjects.set(projectId, projectTotal)
  }

  summary.currentWeekCommits = currentWeekCommits
  summary.totalCommits = totalCommits
  summary.additions = totalAdditions
  summary.deletions = totalDeletions
  summary.totalChanged = totalAdditions + totalDeletions

  if (weekBuckets.size === 0) {
    return { user: publicUser(matcher), summary, weeks: [] }
  }

  const sortedKeys = [...weekBuckets.keys()].sort()
  const firstMonday = weekBuckets.get(sortedKeys[0]).monday
  const lastCommittedMonday = weekBuckets.get(sortedKeys[sortedKeys.length - 1]).monday
  const lastMonday =
    currentMonday.getTime() > lastCommittedMonday.getTime()
      ? currentMonday
      : lastCommittedMonday
  const weeks = []

  for (
    let monday = new Date(
      firstMonday.getFullYear(),
      firstMonday.getMonth(),
      firstMonday.getDate()
    );
    monday.getTime() <= lastMonday.getTime();
    monday = addDays(monday, 7)
  ) {
    const weekStart = formatDate(monday)
    const sunday = addDays(monday, 6)
    const weekEnd = formatDate(sunday)
    const items = weekBuckets.get(weekStart)?.items || []
    const dayBuckets = new Map()
    const projectsMap = new Map()
    let weekAdditions = 0
    let weekDeletions = 0

    for (const { commit, date } of items) {
      const additions = safeNumber(commit.stats?.additions)
      const deletions = safeNumber(commit.stats?.deletions)
      weekAdditions += additions
      weekDeletions += deletions

      const dayKey = formatDate(date)
      const dayStat = dayBuckets.get(dayKey) || {
        commitCount: 0,
        additions: 0,
        deletions: 0
      }
      dayStat.commitCount += 1
      dayStat.additions += additions
      dayStat.deletions += deletions
      dayBuckets.set(dayKey, dayStat)

      const projectId = commit.projectId || 'unknown'
      const projectName = commit.projectName || projectId
      const projectStat = projectsMap.get(projectId) || {
        projectId,
        projectName,
        commitCount: 0,
        additions: 0,
        deletions: 0,
        totalChanged: 0,
        commits: []
      }
      projectStat.commitCount += 1
      projectStat.additions += additions
      projectStat.deletions += deletions
      projectStat.totalChanged += additions + deletions
      projectStat.commits.push({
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
        projectName
      })
      projectsMap.set(projectId, projectStat)
    }

    const daily = []
    for (let index = 0; index < 7; index += 1) {
      const dayDate = addDays(monday, index)
      const dayKey = formatDate(dayDate)
      const dayStat = dayBuckets.get(dayKey) || {
        commitCount: 0,
        additions: 0,
        deletions: 0
      }
      daily.push({
        date: dayKey,
        weekday: index + 1,
        weekdayLabel: WEEKDAY_LABELS[index],
        commitCount: dayStat.commitCount,
        additions: dayStat.additions,
        deletions: dayStat.deletions
      })
    }

    const projects = [...projectsMap.values()]
      .map((project) => ({
        ...project,
        commits: project.commits.sort(
          (a, b) =>
            new Date(a.committedAt).getTime() - new Date(b.committedAt).getTime()
        )
      }))
      .sort(
        (a, b) =>
          b.commitCount - a.commitCount ||
          a.projectName.localeCompare(b.projectName, 'zh-CN')
      )

    weeks.push({
      weekStart,
      weekEnd,
      rangeLabel: `${weekStart} ~ ${weekEnd}`,
      mondayLabel: `${weekStart}（周一）`,
      sundayLabel: `${weekEnd}（周日）`,
      isCurrentWeek: weekStart === currentWeekKey,
      isBlank: items.length === 0,
      commitCount: items.length,
      additions: weekAdditions,
      deletions: weekDeletions,
      totalChanged: weekAdditions + weekDeletions,
      activeDays: daily.filter((day) => day.commitCount > 0).length,
      daily,
      projects
    })
  }

  const activeWeeks = weeks.filter((week) => week.commitCount > 0).length
  summary.totalWeeks = weeks.length
  summary.activeWeeks = activeWeeks
  summary.blankWeeks = weeks.length - activeWeeks
  summary.firstWeekStart = weeks[0]?.weekStart || null
  summary.lastWeekEnd = weeks[weeks.length - 1]?.weekEnd || null
  summary.projects = [...allProjects.values()].sort(
    (a, b) =>
      b.commitCount - a.commitCount ||
      a.projectName.localeCompare(b.projectName, 'zh-CN')
  )

  return {
    user: publicUser(matcher),
    summary,
    weeks
  }
}

function publicUser(matcher) {
  return {
    id: matcher.id,
    username: matcher.username,
    name: matcher.name,
    emails: matcher.emails,
    source: matcher.source,
    matchBy: matcher.matchBy
  }
}
