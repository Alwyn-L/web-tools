<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from './components/Icon.vue'
import { commitsApi } from './api.js'

const PROJECT_COLORS = [
  '#4169f5',
  '#0ea5a4',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#10b981',
  '#6366f1',
  '#f97316',
  '#14b8a6',
  '#e11d48'
]

const RANGE_OPTIONS = [
  { value: 'all', label: '全部时间' },
  { value: 'today', label: '今天' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' }
]

function defaultMeta() {
  return {
    configured: false,
    hasGitlabUrl: false,
    hasToken: false,
    gitlabUrl: '',
    pollIntervalSeconds: 300,
    maxPagesPerProject: 5,
    projectCount: 0,
    configPath: 'apps/commit-hub/config/gitlab.json',
    syncing: false,
    lastSyncedAt: null,
    totalCommits: 0
  }
}

function emptyStatsSummary() {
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

function emptyQuarterSummary() {
  return {
    year: new Date().getFullYear(),
    totalCommits: 0,
    additions: 0,
    deletions: 0,
    totalChanged: 0,
    totalQuarters: 4,
    activeQuarters: 0,
    blankQuarters: 4,
    projectCount: 0,
    projects: []
  }
}

const data = ref({ projects: [], commits: [], meta: defaultMeta() })
const loading = ref(true)
const syncing = ref(false)
const searchQuery = ref('')
const selectedProjectId = ref('')
const selectedAuthor = ref('')
const timeRange = ref('all')
const visibleLimit = ref(50)
const expandedKeys = ref(new Set())
const activeView = ref('stats')
const statsData = ref({
  user: null,
  summary: emptyStatsSummary(),
  weeks: [],
  message: ''
})
const statsLoading = ref(true)
const statsLoaded = ref(false)
const statsError = ref('')
const expandedWeeks = ref(new Set())
const quarterData = ref({
  user: null,
  scope: 'mine',
  year: new Date().getFullYear(),
  years: [],
  summary: emptyQuarterSummary(),
  quarters: [],
  message: ''
})
const quarterLoading = ref(true)
const quarterLoaded = ref(false)
const quarterError = ref('')
const quarterYear = ref('')
const quarterScope = ref('mine')
const expandedQuarters = ref(new Set())
const toast = ref(null)
const authenticated = ref(false)
const authChecking = ref(true)
const loginPassword = ref('')
const loginError = ref('')
const loginSubmitting = ref(false)
const loginInput = ref(null)
let toastTimer = null
let refreshTimer = null

const projects = computed(() => data.value.projects || [])
const commits = computed(() => data.value.commits || [])
const meta = computed(() => data.value.meta || defaultMeta())
const syncingNow = computed(() => syncing.value || Boolean(meta.value.syncing))
const projectById = computed(
  () => new Map(projects.value.map((project) => [project.id, project]))
)
const currentProject = computed(
  () => projectById.value.get(selectedProjectId.value) || null
)
const currentUser = computed(() => statsData.value.user || null)
const statsSummary = computed(
  () => statsData.value.summary || emptyStatsSummary()
)
const statsWeeks = computed(() =>
  [...(statsData.value.weeks || [])].sort((a, b) =>
    String(b.weekStart).localeCompare(String(a.weekStart))
  )
)
const quarterUser = computed(() => quarterData.value.user || null)
const quarterSummary = computed(
  () => quarterData.value.summary || emptyQuarterSummary()
)
const quarterList = computed(() => quarterData.value.quarters || [])
const quarterYears = computed(() => {
  const years = quarterData.value.years || []
  const current = quarterData.value.year
  return current && !years.includes(current) ? [current, ...years] : years
})
const quarterScopeLabel = computed(() =>
  quarterScope.value === 'all' ? '全部账号' : '当前账号'
)
const myCommits = computed(() => {
  const user = currentUser.value
  if (!user) {
    return []
  }
  if (user.matchBy === 'email') {
    const emails = new Set(
      (user.emails || [])
        .map((email) => String(email || '').trim().toLowerCase())
        .filter(Boolean)
    )
    return commits.value.filter((commit) => {
      const email = String(commit.authorEmail || '').trim().toLowerCase()
      return Boolean(email) && emails.has(email)
    })
  }
  if (user.matchBy === 'name') {
    const names = new Set(
      [user.name, user.username]
        .map((name) => String(name || '').trim().toLowerCase())
        .filter(Boolean)
    )
    return commits.value.filter((commit) => {
      const author = String(commit.authorName || '').trim().toLowerCase()
      return Boolean(author) && names.has(author)
    })
  }
  return []
})
const myProjectList = computed(() => {
  const counter = new Map()
  for (const commit of myCommits.value) {
    counter.set(commit.projectId, (counter.get(commit.projectId) || 0) + 1)
  }
  return projects.value
    .filter((project) => counter.has(project.id))
    .map((project) => ({ ...project, commitCount: counter.get(project.id) }))
})
const currentUserPrimaryEmail = computed(
  () => currentUser.value?.emails?.[0] || ''
)
const currentUserRuleText = computed(() => {
  if (!currentUser.value) {
    return ''
  }
  if (currentUser.value.matchBy === 'email') {
    return `按绑定邮箱匹配：${currentUser.value.emails.join('、')}`
  }
  if (currentUser.value.matchBy === 'name') {
    const name = currentUser.value.name || currentUser.value.username
    return `按姓名匹配：${name}`
  }
  return '未绑定有效的账号标识'
})
const statsSubtitle = computed(() => {
  if (statsError.value) {
    return '统计加载失败'
  }
  if (currentUser.value) {
    const displayName =
      currentUser.value.name || currentUser.value.username || '当前账号'
    const emailPart = currentUserPrimaryEmail.value
      ? `（${currentUserPrimaryEmail.value}）`
      : ''
    return `当前登录账号：${displayName}${emailPart} · 仅统计该账号的提交记录`
  }
  return '仅统计当前登录账号的提交记录'
})
const topTitle = computed(() => {
  if (activeView.value === 'stats') {
    return '我的提交周统计'
  }
  if (activeView.value === 'quarters') {
    return '季度提交总结'
  }
  return currentProject.value ? currentProject.value.name : '全部项目'
})
const topSubtitle = computed(() => {
  if (activeView.value === 'stats') {
    return statsSubtitle.value
  }
  if (activeView.value === 'quarters') {
    const year = quarterData.value.year || new Date().getFullYear()
    const accountPart =
      quarterScope.value === 'all'
        ? '全部账号'
        : quarterUser.value
          ? `${quarterUser.value.name || quarterUser.value.username}（${quarterUser.value.emails?.[0] || quarterUser.value.username}）`
          : '未识别当前账号'
    return `${year} 年 · ${accountPart} · 按季度汇总所有项目提交，用于季度末开发功能总结`
  }
  const accountPart = currentUser.value
    ? `仅显示当前账号 ${currentUser.value.name || currentUser.value.username} 的提交记录`
    : '未识别当前账号，请配置 GitLab Token 或 config.currentUser'
  if (currentProject.value) {
    return `${currentProject.value.path || currentProject.value.id} · ${accountPart}`
  }
  return accountPart
})

const authors = computed(() => {
  const counter = new Map()
  for (const commit of myCommits.value) {
    const name = commit.authorName || '未知作者'
    counter.set(name, (counter.get(name) || 0) + 1)
  }
  return [...counter.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
})

const stats = computed(() => {
  const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000
  const weekCount = myCommits.value.filter(
    (commit) => new Date(commit.committedAt).getTime() >= weekStart
  ).length
  return {
    total: myCommits.value.length,
    projects: myProjectList.value.length,
    week: weekCount,
    authors: authors.value.length
  }
})

const keyword = computed(() => searchQuery.value.trim().toLowerCase())
const rangeStart = computed(() => {
  const now = new Date()
  if (timeRange.value === 'today') {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  }
  if (timeRange.value === '7d') {
    return Date.now() - 7 * 24 * 60 * 60 * 1000
  }
  if (timeRange.value === '30d') {
    return Date.now() - 30 * 24 * 60 * 60 * 1000
  }
  return 0
})

const filteredCommits = computed(() =>
  myCommits.value.filter((commit) => {
    if (selectedProjectId.value && commit.projectId !== selectedProjectId.value) {
      return false
    }
    if (selectedAuthor.value && commit.authorName !== selectedAuthor.value) {
      return false
    }
    if (
      rangeStart.value &&
      new Date(commit.committedAt).getTime() < rangeStart.value
    ) {
      return false
    }
    if (keyword.value) {
      const haystack = [
        commit.title,
        commit.message,
        commit.hash,
        commit.shortHash,
        commit.authorName,
        commit.projectName,
        commit.projectId
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(keyword.value)) {
        return false
      }
    }
    return true
  })
)

const displayedCommits = computed(() =>
  filteredCommits.value.slice(0, visibleLimit.value)
)

const groupedCommits = computed(() => {
  const groups = new Map()
  for (const commit of displayedCommits.value) {
    const key = dateKey(commit.committedAt)
    if (!groups.has(key)) {
      groups.set(key, [])
    }
    groups.get(key).push(commit)
  }
  return [...groups.entries()].map(([key, items]) => ({
    key,
    label: formatDayLabel(key),
    items
  }))
})

const hasMore = computed(() => filteredCommits.value.length > visibleLimit.value)
const filtersActive = computed(
  () =>
    Boolean(keyword.value) ||
    Boolean(selectedAuthor.value) ||
    timeRange.value !== 'all' ||
    Boolean(selectedProjectId.value)
)

watch([searchQuery, selectedAuthor, timeRange, selectedProjectId], () => {
  visibleLimit.value = 50
})

function colorFor(value) {
  const text = String(value || '')
  let hash = 0
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0
  }
  return PROJECT_COLORS[hash % PROJECT_COLORS.length]
}

function projectLabel(commit) {
  const project = projectById.value.get(commit.projectId)
  return project?.name || commit.projectName || commit.projectId
}

function projectPath(projectId) {
  return projectById.value.get(projectId)?.path || projectId
}

function initials(name) {
  const text = String(name || '?').trim()
  if (!text) {
    return '?'
  }
  if (/[\u4e00-\u9fff]/.test(text)) {
    return text.slice(0, 1)
  }
  const parts = text.split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?'
}

function formatDateTime(iso) {
  if (!iso) {
    return '—'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return String(iso)
  }
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatTimeOnly(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  })
}

function dateKey(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return '未知日期'
  }
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDayLabel(key) {
  if (key === '未知日期') {
    return key
  }
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const today = new Date()
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ).getTime()
  const target = date.getTime()
  const weekdays = [
    '星期日',
    '星期一',
    '星期二',
    '星期三',
    '星期四',
    '星期五',
    '星期六'
  ]
  const label = `${month}月${day}日 ${weekdays[date.getDay()]}`
  if (target === todayStart) {
    return `今天 · ${label}`
  }
  if (target === todayStart - 24 * 60 * 60 * 1000) {
    return `昨天 · ${label}`
  }
  if (year === today.getFullYear()) {
    return label
  }
  return `${year}年${label}`
}

function formatWeekDate(dateKeyValue) {
  return String(dateKeyValue || '').replace(/-/g, '/')
}

function formatMonthDay(dateKeyValue) {
  const parts = String(dateKeyValue || '').split('-')
  if (parts.length < 3) {
    return dateKeyValue || ''
  }
  return `${parts[1]}/${parts[2]}`
}

function dayBarHeight(day, week) {
  if (!day.commitCount) {
    return '0%'
  }
  const max = Math.max(1, ...week.daily.map((item) => item.commitCount))
  return `${Math.max(14, Math.round((day.commitCount / max) * 100))}%`
}

function toggleWeek(weekStart) {
  const next = new Set(expandedWeeks.value)
  if (next.has(weekStart)) {
    next.delete(weekStart)
  } else {
    next.add(weekStart)
  }
  expandedWeeks.value = next
}

function isWeekExpanded(weekStart) {
  return expandedWeeks.value.has(weekStart)
}

function toggleQuarter(key) {
  const next = new Set(expandedQuarters.value)
  if (next.has(key)) {
    next.delete(key)
  } else {
    next.add(key)
  }
  expandedQuarters.value = next
}

function isQuarterExpanded(key) {
  return expandedQuarters.value.has(key)
}

function defaultExpandedQuarters(quarters) {
  const current = quarters.find(
    (quarter) => quarter.isCurrentQuarter && quarter.commitCount > 0
  )
  const firstActive = quarters.find((quarter) => quarter.commitCount > 0)
  const target = current || firstActive
  return new Set(target ? [target.key] : [])
}

function switchView(view) {
  if (activeView.value === view) {
    return
  }
  activeView.value = view
  if (view === 'stats') {
    loadStats({ silent: true })
  }
  if (view === 'quarters' && (!quarterLoaded.value || quarterError.value)) {
    loadQuarters()
  }
}

function showToast(message, type = 'success') {
  toast.value = { message, type }
  if (toastTimer) {
    clearTimeout(toastTimer)
  }
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 3200)
}

function stopRefreshTimer() {
  if (refreshTimer) {
    clearInterval(refreshTimer)
    refreshTimer = null
  }
}

function startRefreshTimer() {
  stopRefreshTimer()
  refreshTimer = setInterval(() => {
    if (
      authenticated.value &&
      document.visibilityState === 'visible' &&
      !syncing.value
    ) {
      loadData({ silent: true })
      if (activeView.value === 'stats') {
        loadStats({ silent: true })
      }
      if (activeView.value === 'quarters') {
        loadQuarters({ silent: true })
      }
    }
  }, 30000)
}

function resetDashboardState() {
  data.value = { projects: [], commits: [], meta: defaultMeta() }
  statsData.value = {
    user: null,
    summary: emptyStatsSummary(),
    weeks: [],
    message: ''
  }
  quarterData.value = {
    user: null,
    scope: 'mine',
    year: new Date().getFullYear(),
    years: [],
    summary: emptyQuarterSummary(),
    quarters: [],
    message: ''
  }
  loading.value = true
  statsLoading.value = true
  quarterLoading.value = true
  statsLoaded.value = false
  quarterLoaded.value = false
  statsError.value = ''
  quarterError.value = ''
  expandedWeeks.value = new Set()
  expandedQuarters.value = new Set()
  expandedKeys.value = new Set()
  selectedProjectId.value = ''
  activeView.value = 'stats'
  quarterScope.value = 'mine'
  quarterYear.value = ''
}

function showLogin(message = '') {
  stopRefreshTimer()
  authenticated.value = false
  authChecking.value = false
  resetDashboardState()
  loginPassword.value = ''
  loginError.value = message
  nextTick(() => loginInput.value?.focus())
}

function handleUnauthorized(err) {
  if (err?.status !== 401) {
    return false
  }
  showLogin('登录已失效，请重新输入访问密码')
  return true
}

async function loadInitialDashboard() {
  statsLoaded.value = false
  quarterLoaded.value = false
  loading.value = true
  statsLoading.value = true
  quarterLoading.value = true
  await Promise.all([loadData(), loadStats(), loadQuarters()])
  startRefreshTimer()
}

async function checkAuth() {
  authChecking.value = true
  loginError.value = ''
  try {
    const result = await commitsApi.getAuthStatus()
    if (result?.authenticated) {
      authenticated.value = true
      authChecking.value = false
      await loadInitialDashboard()
      return
    }
    authenticated.value = false
    authChecking.value = false
    resetDashboardState()
    loginError.value =
      result?.configured === false
        ? '服务尚未配置访问密码，请在 apps/commit-hub/config/gitlab.json 中设置 password，或配置环境变量 COMMIT_HUB_PASSWORD。'
        : ''
  } catch (err) {
    authenticated.value = false
    authChecking.value = false
    resetDashboardState()
    loginError.value = err.message || '无法连接提交汇总服务'
  }
  nextTick(() => loginInput.value?.focus())
}

async function submitLogin() {
  if (loginSubmitting.value) {
    return
  }
  if (!loginPassword.value) {
    loginError.value = '请输入访问密码'
    nextTick(() => loginInput.value?.focus())
    return
  }
  loginSubmitting.value = true
  loginError.value = ''
  try {
    await commitsApi.login(loginPassword.value)
    loginPassword.value = ''
    authenticated.value = true
    authChecking.value = false
    await loadInitialDashboard()
  } catch (err) {
    loginError.value = err.message || '登录失败，请重试'
    loginPassword.value = ''
    nextTick(() => loginInput.value?.focus())
  } finally {
    loginSubmitting.value = false
  }
}

async function logout() {
  stopRefreshTimer()
  try {
    await commitsApi.logout()
  } catch {
    // 即使退出接口异常也回到登录页
  }
  showLogin('')
}

async function loadData({ silent = false } = {}) {
  if (!silent) {
    loading.value = true
  }
  try {
    const result = await commitsApi.getData()
    data.value = result
    if (
      selectedProjectId.value &&
      !result.projects.some((project) => project.id === selectedProjectId.value)
    ) {
      selectedProjectId.value = ''
    }
    return true
  } catch (err) {
    if (handleUnauthorized(err)) {
      return false
    }
    if (!silent) {
      showToast(err.message, 'error')
    }
    return false
  } finally {
    if (!silent) {
      loading.value = false
    }
  }
}

async function loadStats({ silent = false } = {}) {
  if (!silent) {
    statsLoading.value = true
  }
  try {
    const result = await commitsApi.getStats()
    statsData.value = {
      ...result,
      summary: result.summary || emptyStatsSummary(),
      weeks: result.weeks || []
    }
    statsError.value = ''
    return true
  } catch (err) {
    if (handleUnauthorized(err)) {
      return false
    }
    statsError.value = err.message || '加载统计数据失败'
    if (!silent) {
      showToast(statsError.value, 'error')
    }
    return false
  } finally {
    statsLoading.value = false
    statsLoaded.value = true
  }
}

async function loadQuarters({ silent = false, resetExpand = false } = {}) {
  if (!silent) {
    quarterLoading.value = true
  }
  try {
    const result = await commitsApi.getQuarters({
      year: quarterYear.value,
      scope: quarterScope.value
    })
    const quarters = result.quarters || []
    quarterData.value = {
      ...result,
      summary: result.summary || emptyQuarterSummary(),
      quarters
    }
    if (result.year) {
      quarterYear.value = String(result.year)
    }
    if (resetExpand || !expandedQuarters.value.size) {
      expandedQuarters.value = defaultExpandedQuarters(quarters)
    }
    quarterError.value = ''
    return true
  } catch (err) {
    if (handleUnauthorized(err)) {
      return false
    }
    quarterError.value = err.message || '加载季度统计失败'
    if (!silent) {
      showToast(quarterError.value, 'error')
    }
    return false
  } finally {
    quarterLoading.value = false
    quarterLoaded.value = true
  }
}

function changeQuarterYear(event) {
  const value = String(event?.target?.value || '')
  if (!value || value === quarterYear.value) {
    return
  }
  quarterYear.value = value
  loadQuarters({ resetExpand: true })
}

function setQuarterScope(scope) {
  if (scope === quarterScope.value) {
    return
  }
  quarterScope.value = scope
  loadQuarters({ resetExpand: true })
}

async function copyQuarterSummary(quarter) {
  const lines = [
    `${quarter.title}（${quarter.rangeLabel}）`,
    `共 ${quarter.commitCount} 次提交，新增 ${quarter.additions} 行，删除 ${quarter.deletions} 行，活跃 ${quarter.activeDays} 天，涉及 ${quarter.projectCount} 个项目`
  ]
  for (const project of quarter.projects) {
    lines.push('', `【${project.projectName}】${project.commitCount} 条提交`)
    for (const commit of project.commits) {
      lines.push(`- ${commit.title} (${commit.shortHash})`)
    }
  }
  const text = lines.join('\n')
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      throw new Error('clipboard unavailable')
    }
    showToast(`已复制 ${quarter.title} 季度总结`)
  } catch {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
      showToast(`已复制 ${quarter.title} 季度总结`)
    } catch {
      showToast('复制失败，请手动复制', 'error')
    }
  }
}

async function refreshData() {
  const results = await Promise.all([
    loadData(),
    loadStats(),
    loadQuarters({ silent: true })
  ])
  if (results.every(Boolean)) {
    showToast('数据已刷新')
  }
}

async function syncNow() {
  if (syncingNow.value) {
    return
  }
  syncing.value = true
  try {
    const result = await commitsApi.sync()
    await loadData({ silent: true })
    await loadStats({ silent: true })
    await loadQuarters({ silent: true })
    loading.value = false
    statsLoading.value = false
    quarterLoading.value = false
    if (result.failed) {
      const firstError =
        result.projects.find((project) => project.error)?.error || ''
      showToast(
        `同步完成：新增 ${result.added} 条，${result.failed} 个项目失败${
          firstError ? `（${firstError}）` : ''
        }`,
        'error'
      )
    } else {
      showToast(`同步完成：新增 ${result.added} 条，更新 ${result.updated} 条`)
    }
  } catch (err) {
    if (!handleUnauthorized(err)) {
      showToast(err.message, 'error')
    }
  } finally {
    syncing.value = false
  }
}

function selectProject(projectId) {
  selectedProjectId.value = projectId
}

function toggleCommit(commit) {
  const key = `${commit.projectId}::${commit.hash}`
  const next = new Set(expandedKeys.value)
  if (next.has(key)) {
    next.delete(key)
  } else {
    next.add(key)
  }
  expandedKeys.value = next
}

function isExpanded(commit) {
  return expandedKeys.value.has(`${commit.projectId}::${commit.hash}`)
}

function clearFilters() {
  searchQuery.value = ''
  selectedAuthor.value = ''
  timeRange.value = 'all'
  selectedProjectId.value = ''
}

onMounted(() => {
  checkAuth()
})

onBeforeUnmount(() => {
  if (toastTimer) {
    clearTimeout(toastTimer)
  }
  stopRefreshTimer()
})
</script>

<template>
  <div v-if="!authenticated" class="login-page">
    <div class="login-card">
      <div class="login-brand">
        <div class="brand-mark">
          <Icon name="git" :size="24" />
        </div>
        <div class="brand-text">
          <h1>Commit Hub</h1>
          <p>项目提交汇总中心</p>
        </div>
      </div>

      <div v-if="authChecking" class="login-checking">
        <span class="spinner"></span>
        <span>正在验证访问权限…</span>
      </div>

      <form v-else class="login-form" @submit.prevent="submitLogin">
        <div class="login-heading">
          <h2>请输入访问密码</h2>
          <p>验证通过后才能查看项目、提交记录和统计数据</p>
        </div>

        <label class="login-field" for="commit-hub-password">
          <span class="login-field-label">访问密码</span>
          <div class="login-input-wrap">
            <Icon name="lock" :size="16" class="login-input-icon" />
            <input
              id="commit-hub-password"
              ref="loginInput"
              v-model="loginPassword"
              class="login-input"
              type="password"
              placeholder="请输入访问密码"
              autocomplete="current-password"
              :disabled="loginSubmitting"
            />
          </div>
        </label>

        <div v-if="loginError" class="login-error" role="alert">
          <Icon name="alert" :size="15" />
          <span>{{ loginError }}</span>
        </div>

        <button
          class="btn btn-primary login-submit"
          type="submit"
          :disabled="loginSubmitting"
        >
          <span>{{ loginSubmitting ? '验证中…' : '进入系统' }}</span>
        </button>
      </form>

      <p class="login-tip">仅授权成员可访问，登录状态保留 7 天</p>
    </div>
  </div>

  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">
          <Icon name="git" :size="21" />
        </div>
        <div class="brand-text">
          <h1>Commit Hub</h1>
          <p>项目提交汇总中心</p>
        </div>
      </div>

      <div class="view-switch">
        <button
          class="view-tab"
          :class="{ active: activeView === 'stats' }"
          type="button"
          @click="switchView('stats')"
        >
          <Icon name="chart" :size="15" />
          <span>周统计</span>
        </button>
        <button
          class="view-tab"
          :class="{ active: activeView === 'quarters' }"
          type="button"
          @click="switchView('quarters')"
        >
          <Icon name="clock" :size="15" />
          <span>季度总结</span>
        </button>
        <button
          class="view-tab"
          :class="{ active: activeView === 'commits' }"
          type="button"
          @click="switchView('commits')"
        >
          <Icon name="commit" :size="15" />
          <span>提交记录</span>
        </button>
      </div>

      <template v-if="activeView === 'stats' || activeView === 'quarters'">
        <div class="account-card">
          <div class="account-avatar">
            {{ initials(currentUser?.name || currentUser?.username) }}
          </div>
          <div class="account-info">
            <strong>{{
              currentUser
                ? currentUser.name || currentUser.username
                : '未识别当前账号'
            }}</strong>
            <span v-if="currentUserPrimaryEmail">{{
              currentUserPrimaryEmail
            }}</span>
            <span v-else-if="currentUser?.username"
              >@{{ currentUser.username }}</span
            >
            <span v-else class="muted">等待绑定登录账号</span>
            <div v-if="currentUser" class="account-tags">
              <span class="account-tag">
                {{ currentUser.source === 'gitlab' ? 'GitLab 账号' : '配置绑定' }}
              </span>
              <span class="account-tag">
                {{ currentUser.matchBy === 'email' ? '邮箱匹配' : '姓名匹配' }}
              </span>
            </div>
          </div>
        </div>

        <div class="sidebar-label">
          <span>项目分布（我的提交）</span>
          <span class="project-total">{{ statsSummary.projects.length }}</span>
        </div>

        <nav class="project-list">
          <div
            v-for="project in statsSummary.projects"
            :key="project.projectId"
            class="project-item static"
            :title="`${project.projectName}：${project.commitCount} 次提交`"
          >
            <span
              class="project-dot"
              :style="{ background: colorFor(project.projectId) }"
            ></span>
            <span class="project-name">{{ project.projectName }}</span>
            <span class="project-count">{{ project.commitCount }}</span>
          </div>
          <div
            v-if="!statsSummary.projects.length"
            class="sidebar-empty"
          >
            暂无本账号提交数据
          </div>
        </nav>
      </template>

      <template v-else>
        <div class="sidebar-label">
          <span>项目列表</span>
          <span class="project-total">{{ projects.length }}</span>
        </div>

        <nav class="project-list">
          <button
            class="project-item"
            :class="{ active: selectedProjectId === '' }"
            type="button"
            @click="selectProject('')"
          >
            <span class="project-dot all"></span>
            <span class="project-name">全部项目</span>
            <span class="project-count">{{ stats.total }}</span>
          </button>

          <button
            v-for="project in myProjectList"
            :key="project.id"
            class="project-item"
            :class="{ active: selectedProjectId === project.id }"
            type="button"
            :title="project.path"
            @click="selectProject(project.id)"
          >
            <span
              class="project-dot"
              :style="{ background: colorFor(project.id) }"
            ></span>
            <span class="project-name">{{ project.name }}</span>
            <span
              v-if="project.lastError"
              class="project-error-dot"
              :title="project.lastError"
            ></span>
            <span class="project-count">{{ project.commitCount }}</span>
          </button>

          <div v-if="!myProjectList.length" class="sidebar-empty">
            {{ currentUser ? '本账号暂无项目提交' : '未能识别当前账号' }}
          </div>
        </nav>
      </template>

      <footer class="sidebar-footer">
        <div class="config-row">
          <span class="status-dot" :class="{ ok: meta.configured }"></span>
          <span>{{ meta.configured ? 'GitLab 已配置' : '等待配置 GitLab' }}</span>
        </div>
        <div v-if="meta.gitlabUrl" class="footer-line">
          {{ meta.gitlabUrl }}
        </div>
        <div class="footer-line">
          轮询间隔：{{ meta.pollIntervalSeconds }} 秒
        </div>
        <div class="footer-line">
          上次同步：{{ formatDateTime(meta.lastSyncedAt) }}
        </div>
        <button class="logout-btn" type="button" @click="logout">
          <Icon name="logout" :size="14" />
          <span>退出登录</span>
        </button>
      </footer>
    </aside>

    <main class="workspace">
      <header class="topbar">
        <div class="topbar-heading">
          <h2>{{ topTitle }}</h2>
          <p>{{ topSubtitle }}</p>
        </div>
        <div class="topbar-actions">
          <button
            class="icon-btn"
            type="button"
            title="刷新页面数据"
            :disabled="loading || statsLoading"
            @click="refreshData"
          >
            <Icon
              name="refresh"
              :size="16"
              :class="{ spinning: loading || statsLoading }"
            />
          </button>
          <button
            class="btn btn-primary"
            type="button"
            :disabled="syncingNow"
            @click="syncNow"
          >
            <Icon name="refresh" :size="15" :class="{ spinning: syncingNow }" />
            <span>{{ syncingNow ? '同步中…' : '立即同步 GitLab' }}</span>
          </button>
        </div>
      </header>

      <div class="content-scroll">
        <div class="content-inner">
          <template v-if="activeView === 'stats'">
            <div
              v-if="statsLoading && !statsLoaded"
              class="page-loading"
            >
              <span class="spinner"></span>
              <span>正在统计当前账号提交记录…</span>
            </div>

            <div v-else-if="statsError" class="setup-card">
              <div class="setup-icon error-icon">
                <Icon name="alert" :size="30" />
              </div>
              <h3>统计数据加载失败</h3>
              <p class="setup-desc">{{ statsError }}</p>
              <button class="btn btn-primary" type="button" @click="loadStats()">
                <Icon name="refresh" :size="15" />
                <span>重新加载</span>
              </button>
            </div>

            <div v-else-if="!currentUser" class="setup-card">
              <div class="setup-icon">
                <Icon name="users" :size="30" />
              </div>
              <h3>绑定当前登录账号后查看周统计</h3>
              <p class="setup-desc">
                {{
                  statsData.message ||
                  '尚未识别当前登录账号。配置后只会统计该账号的提交记录，自动排除其他用户。'
                }}
              </p>
              <div class="setup-steps">
                <div class="setup-step">
                  <span class="step-index">1</span>
                  <div>
                    <strong>方式一：使用 GitLab Token 自动识别（推荐）</strong>
                    <p>
                      在
                      <code>apps/commit-hub/config/gitlab.json</code>
                      中配置 <code>gitlabUrl</code> 与 <code>token</code>，系统会调用
                      GitLab <code>/api/v4/user</code> 获取当前登录账号，并按绑定邮箱过滤提交。
                    </p>
                  </div>
                </div>
                <div class="setup-step">
                  <span class="step-index">2</span>
                  <div>
                    <strong>方式二：显式绑定账号信息</strong>
                    <p>适用于 Token 邮箱与 Git 提交邮箱不一致的情况，可在配置文件中增加：</p>
                    <pre class="setup-code">"currentUser": {
  "name": "你的名字",
  "emails": ["you@example.com", "you@corp.com"]
}</pre>
                  </div>
                </div>
                <div class="setup-step">
                  <span class="step-index">3</span>
                  <div>
                    <strong>保存并同步</strong>
                    <p>
                      保存配置后刷新页面，点击右上角「立即同步 GitLab」拉取提交，再回到「周统计」查看结果。
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <template v-else>
              <div class="account-banner">
                <div class="account-banner-left">
                  <span class="account-avatar large">
                    {{ initials(currentUser.name || currentUser.username) }}
                  </span>
                  <div class="account-banner-text">
                    <h3>{{ currentUser.name || currentUser.username }}</h3>
                    <p>{{ currentUserRuleText }}</p>
                  </div>
                </div>
                <div class="account-banner-meta">
                  <span>统计范围：当前账号全部项目的提交</span>
                  <span v-if="statsSummary.firstWeekStart">
                    周区间：{{ formatWeekDate(statsSummary.firstWeekStart) }} ~
                    {{ formatWeekDate(statsSummary.lastWeekEnd) }}
                  </span>
                  <span v-else>暂无提交时间区间</span>
                </div>
              </div>

              <div class="stats-grid">
                <div class="stat-card">
                  <div class="stat-icon blue">
                    <Icon name="commit" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">我的总提交</span>
                    <strong class="stat-value">{{
                      statsSummary.totalCommits
                    }}</strong>
                  </div>
                </div>
                <div class="stat-card">
                  <div class="stat-icon teal">
                    <Icon name="chart" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">活跃周数</span>
                    <strong class="stat-value">{{
                      statsSummary.activeWeeks
                    }}</strong>
                    <span class="stat-sub"
                      >共 {{ statsSummary.totalWeeks }} 周 · 空白
                      {{ statsSummary.blankWeeks }} 周</span
                    >
                  </div>
                </div>
                <div class="stat-card">
                  <div class="stat-icon purple">
                    <Icon name="clock" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">本周提交</span>
                    <strong class="stat-value">{{
                      statsSummary.currentWeekCommits
                    }}</strong>
                    <span class="stat-sub">当前自然周（周一至周日）</span>
                  </div>
                </div>
                <div class="stat-card">
                  <div class="stat-icon orange">
                    <Icon name="git" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">代码量（增 / 删）</span>
                    <strong class="stat-value change-value">
                      <span class="add">+{{ statsSummary.additions }}</span>
                      <span class="del">-{{ statsSummary.deletions }}</span>
                    </strong>
                    <span class="stat-sub"
                      >总变更 {{ statsSummary.totalChanged }} 行</span
                    >
                  </div>
                </div>
              </div>

              <div v-if="!statsWeeks.length" class="empty-state">
                <div class="empty-art">
                  <Icon name="commit" :size="32" />
                </div>
                <h3>当前账号暂无提交记录</h3>
                <p>
                  已绑定账号
                  {{ currentUser.name || currentUser.username }}，但暂未匹配到该账号的
                  Commit。可先同步 GitLab 数据，或检查绑定邮箱是否与提交邮箱一致。
                </p>
                <button
                  class="btn btn-primary"
                  type="button"
                  :disabled="syncingNow"
                  @click="syncNow"
                >
                  <Icon
                    name="refresh"
                    :size="15"
                    :class="{ spinning: syncingNow }"
                  />
                  <span>{{ syncingNow ? '同步中…' : '立即同步 GitLab' }}</span>
                </button>
              </div>

              <template v-else>
                <div class="weeks-header">
                  <div>
                    <h3>按自然周统计</h3>
                    <p>
                      每周为周一 00:00:00 至周日 23:59:59，按时间倒序排列（最近的在前面），自动补齐空白周
                    </p>
                  </div>
                  <span class="weeks-total">共 {{ statsWeeks.length }} 周</span>
                </div>

                <div class="weeks-list">
                  <section
                    v-for="week in statsWeeks"
                    :key="week.weekStart"
                    class="week-card"
                    :class="{
                      'is-blank': week.isBlank,
                      'is-current': week.isCurrentWeek
                    }"
                  >
                    <div class="week-head">
                      <div class="week-title-wrap">
                        <div class="week-range-row">
                          <h3>
                            {{ formatWeekDate(week.weekStart) }}（周一） ~
                            {{ formatWeekDate(week.weekEnd) }}（周日）
                          </h3>
                          <span v-if="week.isCurrentWeek" class="week-badge current"
                            >本周</span
                          >
                          <span v-if="week.isBlank" class="week-badge blank"
                            >空白周</span
                          >
                        </div>
                        <div class="week-mini-stats">
                          <span
                            ><strong>{{ week.commitCount }}</strong> 次提交</span
                          >
                          <span class="add">+{{ week.additions }} 新增</span>
                          <span class="del">-{{ week.deletions }} 删除</span>
                          <span>共变更 {{ week.totalChanged }} 行</span>
                          <span v-if="week.commitCount"
                            >活跃 {{ week.activeDays }} 天</span
                          >
                        </div>
                      </div>
                      <button
                        v-if="week.commitCount"
                        class="btn btn-ghost btn-sm"
                        type="button"
                        @click="toggleWeek(week.weekStart)"
                      >
                        <Icon
                          name="chevron"
                          :size="14"
                          :class="{
                            'expanded-icon': isWeekExpanded(week.weekStart)
                          }"
                        />
                        <span>{{
                          isWeekExpanded(week.weekStart) ? '收起明细' : '提交明细'
                        }}</span>
                      </button>
                    </div>

                    <div class="week-body">
                      <div class="week-section">
                        <div class="section-title">每日提交分布</div>
                        <div class="daily-grid">
                          <div
                            v-for="day in week.daily"
                            :key="day.date"
                            class="day-cell"
                            :class="{ active: day.commitCount > 0 }"
                          >
                            <div class="day-cell-head">
                              <span class="day-weekday">{{
                                day.weekdayLabel
                              }}</span>
                              <span class="day-date">{{
                                formatMonthDay(day.date)
                              }}</span>
                            </div>
                            <div class="day-bar-track">
                              <div
                                class="day-bar-fill"
                                :style="{ height: dayBarHeight(day, week) }"
                              ></div>
                            </div>
                            <div class="day-count">{{ day.commitCount }} 次</div>
                            <div class="day-change">
                              <span class="add">+{{ day.additions }}</span>
                              <span class="del">-{{ day.deletions }}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div v-if="week.projects.length" class="week-section">
                        <div class="section-title">项目分布</div>
                        <div class="project-breakdown">
                          <div
                            v-for="project in week.projects"
                            :key="project.projectId"
                            class="project-row"
                          >
                            <span
                              class="project-dot"
                              :style="{
                                background: colorFor(project.projectId)
                              }"
                            ></span>
                            <span class="project-row-name">{{
                              project.projectName
                            }}</span>
                            <span class="project-row-count"
                              >{{ project.commitCount }} 次提交</span
                            >
                            <span class="project-row-change">
                              <span class="add"
                                >+{{ project.additions }}</span
                              >
                              <span class="del"
                                >-{{ project.deletions }}</span
                              >
                            </span>
                          </div>
                        </div>
                      </div>
                      <div v-else class="week-empty-note">
                        {{
                          week.isCurrentWeek
                            ? '本周无本账号提交记录'
                            : '该周无本账号提交记录'
                        }}
                      </div>

                      <div v-if="week.projects.length" class="week-section">
                        <div class="section-title">本周提交内容（按项目）</div>
                        <div class="week-text-groups">
                          <div
                            v-for="project in week.projects"
                            :key="project.projectId"
                            class="week-text-group"
                          >
                            <div class="week-text-project">
                              <span
                                class="project-dot"
                                :style="{
                                  background: colorFor(project.projectId)
                                }"
                              ></span>
                              <strong>{{ project.projectName }}</strong>
                              <span class="week-text-count"
                                >{{ project.commitCount }} 条</span
                              >
                            </div>
                            <ol class="week-text-list">
                              <li
                                v-for="commit in project.commits"
                                :key="commit.hash"
                              >
                                {{ commit.title }}
                              </li>
                            </ol>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div
                      v-if="
                        week.commitCount && isWeekExpanded(week.weekStart)
                      "
                      class="week-detail"
                    >
                      <div
                        v-for="project in week.projects"
                        :key="project.projectId"
                        class="detail-project"
                      >
                        <div class="detail-project-head">
                          <span
                            class="project-dot"
                            :style="{
                              background: colorFor(project.projectId)
                            }"
                          ></span>
                          <strong>{{ project.projectName }}</strong>
                          <span>{{ project.commitCount }} 次提交</span>
                        </div>
                        <div class="detail-commit-list">
                          <div
                            v-for="commit in project.commits"
                            :key="commit.hash"
                            class="detail-commit-row"
                          >
                            <div class="detail-commit-main">
                              <span class="detail-commit-time">{{
                                formatDateTime(commit.committedAt)
                              }}</span>
                              <span class="detail-commit-title">{{
                                commit.title
                              }}</span>
                              <span class="commit-hash">{{
                                commit.shortHash
                              }}</span>
                            </div>
                            <div class="detail-commit-side">
                              <span class="stats-change">
                                <span class="add">+{{ commit.additions }}</span>
                                <span class="del">-{{ commit.deletions }}</span>
                              </span>
                              <a
                                v-if="commit.webUrl"
                                class="commit-link"
                                :href="commit.webUrl"
                                target="_blank"
                                rel="noopener"
                              >
                                查看提交
                                <Icon name="external" :size="12" />
                              </a>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                </div>
              </template>
            </template>
          </template>

          <template v-else-if="activeView === 'quarters'">
            <div v-if="quarterLoading && !quarterLoaded" class="page-loading">
              <span class="spinner"></span>
              <span>正在统计季度提交记录…</span>
            </div>

            <div v-else-if="quarterError" class="setup-card">
              <div class="setup-icon error-icon">
                <Icon name="alert" :size="30" />
              </div>
              <h3>季度统计加载失败</h3>
              <p class="setup-desc">{{ quarterError }}</p>
              <button
                class="btn btn-primary"
                type="button"
                @click="loadQuarters()"
              >
                <Icon name="refresh" :size="15" />
                <span>重新加载</span>
              </button>
            </div>

            <div
              v-else-if="quarterScope === 'mine' && !quarterUser"
              class="setup-card"
            >
              <div class="setup-icon">
                <Icon name="users" :size="30" />
              </div>
              <h3>绑定当前登录账号后查看季度总结</h3>
              <p class="setup-desc">
                {{
                  quarterData.message ||
                  '尚未识别当前登录账号，请配置 GitLab Token 或 config.currentUser；也可以切换为查看全部账号的季度提交。'
                }}
              </p>
              <button
                class="btn btn-primary"
                type="button"
                @click="setQuarterScope('all')"
              >
                <Icon name="users" :size="15" />
                <span>查看全部账号</span>
              </button>
            </div>

            <template v-else>
              <div class="quarter-toolbar">
                <div class="quarter-toolbar-group">
                  <span class="quarter-toolbar-label">统计年份</span>
                  <select
                    class="year-select"
                    :value="quarterData.year"
                    @change="changeQuarterYear"
                  >
                    <option
                      v-for="year in quarterYears"
                      :key="year"
                      :value="year"
                    >
                      {{ year }} 年
                    </option>
                  </select>
                </div>
                <div class="quarter-toolbar-group">
                  <span class="quarter-toolbar-label">统计范围</span>
                  <div class="segmented">
                    <button
                      type="button"
                      class="segment-btn"
                      :class="{ active: quarterScope === 'mine' }"
                      @click="setQuarterScope('mine')"
                    >
                      仅我的提交
                    </button>
                    <button
                      type="button"
                      class="segment-btn"
                      :class="{ active: quarterScope === 'all' }"
                      @click="setQuarterScope('all')"
                    >
                      全部账号
                    </button>
                  </div>
                </div>
                <div class="quarter-toolbar-tip">
                  <Icon name="clock" :size="14" />
                  <span>
                    按自然季度（Q1 1–3 月 / Q2 4–6 月 / Q3 7–9 月 / Q4 10–12 月）汇总所有项目提交，按季度倒序排列
                  </span>
                </div>
              </div>

              <div class="account-banner">
                <div class="account-banner-left">
                  <span class="account-avatar large">
                    {{
                      quarterScope === 'all'
                        ? '全'
                        : initials(quarterUser?.name || quarterUser?.username)
                    }}
                  </span>
                  <div class="account-banner-text">
                    <h3>
                      {{
                        quarterScope === 'all'
                          ? '全部账号'
                          : quarterUser?.name || quarterUser?.username
                      }}
                    </h3>
                    <p>
                      {{
                        quarterScope === 'all'
                          ? '汇总所有作者的提交记录，用于团队季度功能盘点'
                          : currentUserRuleText
                      }}
                    </p>
                  </div>
                </div>
                <div class="account-banner-meta">
                  <span>
                    统计年度：{{ quarterData.year }} 年（共
                    {{ quarterSummary.totalQuarters }} 个季度）
                  </span>
                  <span>
                    活跃季度 {{ quarterSummary.activeQuarters }} 个 · 空白季度
                    {{ quarterSummary.blankQuarters }} 个
                  </span>
                </div>
              </div>

              <div class="stats-grid">
                <div class="stat-card">
                  <div class="stat-icon blue">
                    <Icon name="commit" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">年度总提交</span>
                    <strong class="stat-value">{{
                      quarterSummary.totalCommits
                    }}</strong>
                    <span class="stat-sub"
                      >{{ quarterScopeLabel }} · 全部项目</span
                    >
                  </div>
                </div>
                <div class="stat-card">
                  <div class="stat-icon teal">
                    <Icon name="chart" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">活跃季度</span>
                    <strong class="stat-value">{{
                      quarterSummary.activeQuarters
                    }}</strong>
                    <span class="stat-sub"
                      >共 {{ quarterSummary.totalQuarters }} 个季度 · 空白
                      {{ quarterSummary.blankQuarters }} 个</span
                    >
                  </div>
                </div>
                <div class="stat-card">
                  <div class="stat-icon purple">
                    <Icon name="projects" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">涉及项目</span>
                    <strong class="stat-value">{{
                      quarterSummary.projectCount
                    }}</strong>
                    <span class="stat-sub">按季度汇总所有项目</span>
                  </div>
                </div>
                <div class="stat-card">
                  <div class="stat-icon orange">
                    <Icon name="git" :size="18" />
                  </div>
                  <div>
                    <span class="stat-label">代码量（增 / 删）</span>
                    <strong class="stat-value change-value">
                      <span class="add">+{{ quarterSummary.additions }}</span>
                      <span class="del">-{{ quarterSummary.deletions }}</span>
                    </strong>
                    <span class="stat-sub"
                      >总变更 {{ quarterSummary.totalChanged }} 行</span
                    >
                  </div>
                </div>
              </div>

              <div class="weeks-header">
                <div>
                  <h3>{{ quarterData.year }} 年季度提交总览</h3>
                  <p>
                    每个季度汇总该季度所有项目的提交记录，可展开查看按项目分组的提交内容，支持一键复制季度总结
                  </p>
                </div>
                <span class="weeks-total">共 {{ quarterList.length }} 个季度</span>
              </div>

              <div class="weeks-list">
                <section
                  v-for="quarter in quarterList"
                  :key="quarter.key"
                  class="week-card quarter-card"
                  :class="{
                    'is-blank': quarter.isBlank,
                    'is-current': quarter.isCurrentQuarter
                  }"
                >
                  <div class="week-head">
                    <div class="week-title-wrap">
                      <div class="week-range-row">
                        <h3>
                          {{ quarter.title }}（{{ quarter.rangeLabel }}）
                        </h3>
                        <span
                          v-if="quarter.isCurrentQuarter"
                          class="week-badge current"
                          >本季度</span
                        >
                        <span v-if="quarter.isBlank" class="week-badge blank"
                          >空白季度</span
                        >
                        <span
                          v-if="quarter.isFuture"
                          class="week-badge blank"
                          >未开始</span
                        >
                      </div>
                      <div class="week-mini-stats">
                        <span
                          ><strong>{{ quarter.commitCount }}</strong>
                          次提交</span
                        >
                        <span class="add">+{{ quarter.additions }} 新增</span>
                        <span class="del">-{{ quarter.deletions }} 删除</span>
                        <span>共变更 {{ quarter.totalChanged }} 行</span>
                        <span v-if="quarter.commitCount"
                          >活跃 {{ quarter.activeDays }} 天</span
                        >
                        <span v-if="quarter.commitCount"
                          >{{ quarter.projectCount }} 个项目</span
                        >
                      </div>
                    </div>
                    <div v-if="quarter.commitCount" class="quarter-actions">
                      <button
                        class="btn btn-ghost btn-sm"
                        type="button"
                        title="复制本季度按项目分组的提交总结文本"
                        @click="copyQuarterSummary(quarter)"
                      >
                        <Icon name="check" :size="14" />
                        <span>复制总结</span>
                      </button>
                      <button
                        class="btn btn-ghost btn-sm"
                        type="button"
                        @click="toggleQuarter(quarter.key)"
                      >
                        <Icon
                          name="chevron"
                          :size="14"
                          :class="{
                            'expanded-icon': isQuarterExpanded(quarter.key)
                          }"
                        />
                        <span>{{
                          isQuarterExpanded(quarter.key) ? '收起内容' : '查看内容'
                        }}</span>
                      </button>
                    </div>
                  </div>

                  <div
                    v-if="
                      quarter.commitCount && isQuarterExpanded(quarter.key)
                    "
                    class="week-body"
                  >
                    <div class="week-section">
                      <div class="section-title">项目分布</div>
                      <div class="project-breakdown">
                        <div
                          v-for="project in quarter.projects"
                          :key="project.projectId"
                          class="project-row"
                        >
                          <span
                            class="project-dot"
                            :style="{
                              background: colorFor(project.projectId)
                            }"
                          ></span>
                          <span class="project-row-name">{{
                            project.projectName
                          }}</span>
                          <span class="project-row-count"
                            >{{ project.commitCount }} 次提交</span
                          >
                          <span class="project-row-change">
                            <span class="add">+{{ project.additions }}</span>
                            <span class="del">-{{ project.deletions }}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div class="week-section">
                      <div class="section-title">月度提交分布</div>
                      <div class="quarter-month-grid">
                        <div
                          v-for="month in quarter.months"
                          :key="month.month"
                          class="quarter-month-cell"
                          :class="{ active: month.commitCount > 0 }"
                        >
                          <div class="quarter-month-head">
                            <strong>{{ month.label }}</strong>
                            <span>{{ month.month }}</span>
                          </div>
                          <div class="quarter-month-count">
                            {{ month.commitCount }} 次提交
                          </div>
                          <div class="quarter-month-change">
                            <span class="add">+{{ month.additions }}</span>
                            <span class="del">-{{ month.deletions }}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div class="week-section">
                      <div class="section-title">本季度提交内容（按项目）</div>
                      <div class="week-text-groups">
                        <div
                          v-for="project in quarter.projects"
                          :key="project.projectId"
                          class="week-text-group"
                        >
                          <div class="week-text-project">
                            <span
                              class="project-dot"
                              :style="{
                                background: colorFor(project.projectId)
                              }"
                            ></span>
                            <strong>{{ project.projectName }}</strong>
                            <span class="week-text-count"
                              >{{ project.commitCount }} 条</span
                            >
                            <span class="quarter-project-change">
                              <span class="add">+{{ project.additions }}</span>
                              <span class="del">-{{ project.deletions }}</span>
                            </span>
                          </div>
                          <ol class="week-text-list">
                            <li
                              v-for="commit in project.commits"
                              :key="commit.hash"
                            >
                              {{ commit.title }}
                            </li>
                          </ol>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div v-else-if="quarter.isBlank" class="week-empty-note">
                    本季度无{{ quarterScope === 'all' ? '' : '本账号' }}提交记录
                  </div>
                </section>
              </div>
            </template>
          </template>

          <template v-else>
          <div
            v-if="loading && !commits.length && !projects.length"
            class="page-loading"
          >
            <span class="spinner"></span>
            <span>正在加载提交数据…</span>
          </div>

          <template v-else-if="!commits.length">
            <div v-if="!meta.configured" class="setup-card">
              <div class="setup-icon">
                <Icon name="git" :size="30" />
              </div>
              <h3>接入内网 GitLab，开始汇总提交记录</h3>
              <p class="setup-desc">
                当前尚未配置 GitLab 项目。完成配置后，服务会按轮询间隔自动拉取各项目
                Commit，也可以随时手动点击同步。
              </p>

              <div class="setup-steps">
                <div class="setup-step">
                  <span class="step-index">1</span>
                  <div>
                    <strong>准备配置文件</strong>
                    <p>
                      编辑
                      <code>apps/commit-hub/config/gitlab.json</code>
                      ，可参考
                      <code>config/gitlab.example.json</code>
                    </p>
                  </div>
                </div>
                <div class="setup-step">
                  <span class="step-index">2</span>
                  <div>
                    <strong>填入 GitLab 地址、Access Token 与项目列表</strong>
                    <pre class="setup-code">{
  "gitlabUrl": "http://gitlab.example.com",
  "token": "glpat-xxxxxxxxxxxx",
  "pollIntervalSeconds": 300,
  "maxPagesPerProject": 5,
  "projects": [
    { "id": "team-a/tms-backend", "name": "TMS 后端" },
    { "id": "team-b/mms-frontend", "name": "MMS 前端" }
  ]
}</pre>
                  </div>
                </div>
                <div class="setup-step">
                  <span class="step-index">3</span>
                  <div>
                    <strong>保存并同步</strong>
                    <p>
                      重启服务或点击右上角「立即同步 GitLab」，之后由定时任务自动更新；
                      也支持通过 <code>/api/commits/ingest</code> 接口主动推送提交记录。
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div v-else class="empty-state">
              <div class="empty-art">
                <Icon name="commit" :size="32" />
              </div>
              <h3>暂无提交记录</h3>
              <p>GitLab 已配置，点击下方按钮立即拉取各项目 Commit，或等待定时同步。</p>
              <button
                class="btn btn-primary"
                type="button"
                :disabled="syncingNow"
                @click="syncNow"
              >
                <Icon
                  name="refresh"
                  :size="15"
                  :class="{ spinning: syncingNow }"
                />
                <span>{{ syncingNow ? '同步中…' : '立即同步 GitLab' }}</span>
              </button>
            </div>
          </template>

          <template v-else>
            <div class="stats-grid">
              <div class="stat-card">
                <div class="stat-icon blue">
                  <Icon name="commit" :size="18" />
                </div>
                <div>
                  <span class="stat-label">总提交数</span>
                  <strong class="stat-value">{{ stats.total }}</strong>
                </div>
              </div>
              <div class="stat-card">
                <div class="stat-icon teal">
                  <Icon name="projects" :size="18" />
                </div>
                <div>
                  <span class="stat-label">项目数量</span>
                  <strong class="stat-value">{{ stats.projects }}</strong>
                </div>
              </div>
              <div class="stat-card">
                <div class="stat-icon purple">
                  <Icon name="chart" :size="18" />
                </div>
                <div>
                  <span class="stat-label">近 7 天提交</span>
                  <strong class="stat-value">{{ stats.week }}</strong>
                </div>
              </div>
              <div class="stat-card">
                <div class="stat-icon orange">
                  <Icon name="users" :size="18" />
                </div>
                <div>
                  <span class="stat-label">参与作者</span>
                  <strong class="stat-value">{{ stats.authors }}</strong>
                </div>
              </div>
            </div>

            <div class="filter-bar">
              <div class="search-box">
                <Icon name="search" :size="16" />
                <input
                  v-model="searchQuery"
                  type="text"
                  placeholder="搜索提交信息、作者或 commit hash"
                />
              </div>
              <select v-model="selectedAuthor" class="select-input">
                <option value="">全部作者</option>
                <option
                  v-for="author in authors"
                  :key="author.name"
                  :value="author.name"
                >
                  {{ author.name }}（{{ author.count }}）
                </option>
              </select>
              <div class="range-group">
                <button
                  v-for="option in RANGE_OPTIONS"
                  :key="option.value"
                  class="range-btn"
                  :class="{ active: timeRange === option.value }"
                  type="button"
                  @click="timeRange = option.value"
                >
                  {{ option.label }}
                </button>
              </div>
              <button
                v-if="filtersActive"
                class="btn btn-ghost btn-sm clear-btn"
                type="button"
                @click="clearFilters"
              >
                清除筛选
              </button>
            </div>

            <template v-if="filteredCommits.length">
              <div class="timeline">
                <section
                  v-for="group in groupedCommits"
                  :key="group.key"
                  class="day-group"
                >
                  <div class="day-header">
                    <span class="day-label">{{ group.label }}</span>
                    <span class="day-count">{{ group.items.length }} 次提交</span>
                  </div>

                  <div class="commit-list">
                    <article
                      v-for="commit in group.items"
                      :key="`${commit.projectId}::${commit.hash}`"
                      class="commit-card"
                      :class="{ expanded: isExpanded(commit) }"
                      @click="toggleCommit(commit)"
                    >
                      <div class="commit-main">
                        <span
                          class="project-pill"
                          :style="{ '--pill-color': colorFor(commit.projectId) }"
                        >
                          {{ projectLabel(commit) }}
                        </span>

                        <div class="commit-content">
                          <div class="commit-title-row">
                            <h3>{{ commit.title }}</h3>
                            <span class="commit-hash">{{ commit.shortHash }}</span>
                          </div>

                          <div class="commit-meta">
                            <span
                              class="author-avatar"
                              :style="{
                                background: colorFor(
                                  commit.authorName || commit.projectId
                                )
                              }"
                            >
                              {{ initials(commit.authorName) }}
                            </span>
                            <span class="author-name">{{
                              commit.authorName || '未知作者'
                            }}</span>
                            <span class="meta-dot">·</span>
                            <span class="commit-time">{{
                              formatTimeOnly(commit.committedAt)
                            }}</span>
                            <template
                              v-if="
                                commit.stats && commit.stats.total != null
                              "
                            >
                              <span class="meta-dot">·</span>
                              <span class="stats-change">
                                <span class="add"
                                  >+{{ commit.stats.additions ?? 0 }}</span
                                >
                                <span class="del"
                                  >-{{ commit.stats.deletions ?? 0 }}</span
                                >
                              </span>
                            </template>
                            <a
                              v-if="commit.webUrl"
                              class="commit-link"
                              :href="commit.webUrl"
                              target="_blank"
                              rel="noopener"
                              @click.stop
                            >
                              查看提交
                              <Icon name="external" :size="12" />
                            </a>
                          </div>
                        </div>

                        <button
                          class="expand-btn"
                          type="button"
                          :aria-label="isExpanded(commit) ? '收起详情' : '展开详情'"
                        >
                          <Icon name="chevron" :size="15" />
                        </button>
                      </div>

                      <div v-if="isExpanded(commit)" class="commit-detail">
                        <div class="detail-grid">
                          <div>
                            <span class="detail-label">完整 Hash</span>
                            <code class="detail-code">{{ commit.hash }}</code>
                          </div>
                          <div>
                            <span class="detail-label">所属项目</span>
                            <span>{{
                              projectLabel(commit)
                            }} · {{ projectPath(commit.projectId) }}</span>
                          </div>
                          <div>
                            <span class="detail-label">作者邮箱</span>
                            <span>{{ commit.authorEmail || '—' }}</span>
                          </div>
                          <div>
                            <span class="detail-label">数据来源</span>
                            <span>{{ commit.source || 'gitlab' }}</span>
                          </div>
                        </div>
                        <pre
                          v-if="commit.message && commit.message !== commit.title"
                          class="detail-message"
                        >{{ commit.message }}</pre>
                      </div>
                    </article>
                  </div>
                </section>

                <div v-if="hasMore" class="load-more">
                  <button
                    class="btn btn-ghost"
                    type="button"
                    @click="visibleLimit += 50"
                  >
                    加载更多提交（剩余
                    {{ filteredCommits.length - displayedCommits.length }} 条）
                  </button>
                </div>
              </div>
            </template>

            <div v-else class="empty-state small">
              <div class="empty-art">
                <Icon :name="currentUser ? 'search' : 'alert'" :size="28" />
              </div>
              <template v-if="currentUser">
                <h3>没有匹配的提交记录</h3>
                <p>尝试调整搜索关键字或筛选条件</p>
                <button
                  class="btn btn-ghost btn-sm"
                  type="button"
                  @click="clearFilters"
                >
                  清除筛选
                </button>
              </template>
              <template v-else>
                <h3>未能识别当前账号</h3>
                <p>
                  请配置 GitLab Token（自动获取账号）或 config.currentUser
                  后再查看个人提交记录。
                </p>
              </template>
            </div>
          </template>
          </template>
        </div>
      </div>
    </main>

    <transition name="toast">
      <div v-if="toast" class="toast" :class="toast.type">
        <Icon :name="toast.type === 'error' ? 'alert' : 'check'" :size="16" />
        <span>{{ toast.message }}</span>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  width: 100%;
  padding: 24px;
  background:
    radial-gradient(circle at 12% 18%, rgba(47, 111, 237, 0.16), transparent 42%),
    radial-gradient(circle at 88% 82%, rgba(93, 139, 255, 0.14), transparent 46%),
    #f2f5fa;
}

.login-card {
  width: 100%;
  max-width: 430px;
  padding: 32px;
  border: 1px solid #e3e9f2;
  border-radius: 20px;
  background: #ffffff;
  box-shadow: 0 22px 55px rgba(31, 51, 92, 0.13);
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 28px;
}

.login-brand .brand-mark {
  width: 44px;
  height: 44px;
  border-radius: 13px;
}

.login-brand h1 {
  margin: 0;
  color: #1f2a3d;
  font-size: 20px;
  font-weight: 700;
}

.login-brand p {
  margin: 2px 0 0;
  color: #8f9caf;
  font-size: 12px;
}

.login-heading h2 {
  margin: 0 0 6px;
  color: #1e293b;
  font-size: 20px;
  font-weight: 650;
}

.login-heading p {
  margin: 0 0 22px;
  color: #8f9caf;
  font-size: 13px;
  line-height: 1.6;
}

.login-field {
  display: block;
  margin-bottom: 16px;
}

.login-field-label {
  display: block;
  margin-bottom: 8px;
  color: #506077;
  font-size: 13px;
  font-weight: 600;
}

.login-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.login-input-icon {
  position: absolute;
  left: 14px;
  color: #94a1b3;
  pointer-events: none;
}

.login-input {
  width: 100%;
  height: 46px;
  padding: 0 14px 0 42px;
  border: 1px solid #dbe3ef;
  border-radius: 12px;
  background: #f9fbfe;
  color: #1e293b;
  font-size: 14px;
  font-family: inherit;
  outline: none;
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    box-shadow 0.16s ease;
}

.login-input:focus {
  border-color: #5584ff;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(47, 111, 237, 0.14);
}

.login-input:disabled {
  opacity: 0.65;
}

.login-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 16px;
  padding: 10px 12px;
  border: 1px solid #f4dada;
  border-radius: 10px;
  background: #fef5f5;
  color: #b93c3c;
  font-size: 12.5px;
  line-height: 1.5;
}

.login-submit {
  width: 100%;
  height: 46px;
  justify-content: center;
  border-radius: 12px;
  font-size: 14px;
}

.login-tip {
  margin: 16px 0 0;
  color: #a0adbf;
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}

.login-checking {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 26px 0 8px;
  color: #7d8ca1;
  font-size: 13px;
}

.app-shell {
  display: flex;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background: #f2f5fa;
}

/* 侧边栏 */
.sidebar {
  display: flex;
  flex-direction: column;
  width: 292px;
  flex-shrink: 0;
  padding: 20px 14px 14px;
  border-right: 1px solid #e4eaf2;
  background: rgba(252, 253, 255, 0.97);
  box-shadow: 2px 0 18px rgba(31, 51, 92, 0.04);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 6px 20px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, #2f6fed 0%, #5d8bff 100%);
  color: #ffffff;
  box-shadow: 0 6px 14px rgba(47, 111, 237, 0.25);
}

.brand-text h1 {
  margin: 0;
  color: #1f2a3d;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: 0.2px;
}

.brand-text p {
  margin: 3px 0 0;
  color: #8a97ab;
  font-size: 12px;
}

.sidebar-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px 8px;
  color: #95a1b3;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.8px;
}

.project-total {
  font-weight: 500;
  letter-spacing: 0;
  color: #a3aebe;
}

.project-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 2px 12px;
}

.project-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 38px;
  padding: 0 10px;
  margin-bottom: 4px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: #4b5a70;
  font-family: inherit;
  font-size: 13.5px;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    border-color 0.15s ease;
}

.project-item:hover {
  background: #f0f4fb;
  color: #243044;
}

.project-item.active {
  border-color: #dbe6ff;
  background: #eaf1ff;
  color: #2f5fe0;
  font-weight: 550;
}

.project-dot {
  width: 9px;
  height: 9px;
  flex-shrink: 0;
  border-radius: 50%;
}

.project-dot.all {
  background: linear-gradient(135deg, #4169f5, #8b5cf6);
}

.project-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-error-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #e5484d;
  box-shadow: 0 0 0 3px rgba(229, 72, 77, 0.14);
}

.project-count {
  flex-shrink: 0;
  min-width: 26px;
  padding: 1px 7px;
  border-radius: 999px;
  background: #f1f4f9;
  color: #7b899d;
  font-size: 11.5px;
  font-weight: 550;
  text-align: center;
}

.project-item.active .project-count {
  background: #ffffff;
  color: #3560e8;
}

.sidebar-empty {
  padding: 14px 10px;
  color: #a0adbf;
  font-size: 12.5px;
  line-height: 1.6;
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 8px 0;
  border-top: 1px solid #edf1f7;
  color: #94a1b3;
  font-size: 11.5px;
}

.config-row {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #7d8ca1;
  font-weight: 550;
}

.status-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #b7c2d2;
  box-shadow: 0 0 0 3px rgba(148, 163, 184, 0.13);
}

.status-dot.ok {
  background: #34c38f;
  box-shadow: 0 0 0 3px rgba(52, 195, 143, 0.14);
}

.footer-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #a0adbf;
  font-size: 11px;
}

.logout-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 32px;
  margin-top: 6px;
  border: 1px solid #e4eaf2;
  border-radius: 9px;
  background: #ffffff;
  color: #6b7b91;
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.logout-btn:hover {
  border-color: #cdd8e8;
  background: #f7f9fc;
  color: #2f4159;
}

/* 工作区 */
.workspace {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 17px 30px;
  border-bottom: 1px solid #e6ecf4;
  background: rgba(255, 255, 255, 0.78);
  backdrop-filter: blur(8px);
}

.topbar-heading {
  min-width: 0;
}

.topbar-heading h2 {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #1e293b;
  font-size: 18px;
  font-weight: 650;
}

.topbar-heading p {
  margin: 4px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #8f9caf;
  font-size: 12.5px;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
}

.content-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 26px 32px 40px;
}

.content-inner {
  max-width: 1080px;
  margin: 0 auto;
}

.page-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 100px 0;
  color: #8c99ab;
  font-size: 13.5px;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid #dbe4f2;
  border-top-color: #2f6fed;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

.spinning {
  animation: spin 0.9s linear infinite;
}

/* 统计卡片 */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 18px;
}

.stat-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px;
  border: 1px solid #e7edf6;
  border-radius: 15px;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(20, 40, 80, 0.03),
    0 8px 22px rgba(31, 51, 92, 0.04);
}

.stat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border-radius: 11px;
}

.stat-icon.blue {
  background: #eef3ff;
  color: #4169f5;
}

.stat-icon.teal {
  background: #e8f8f6;
  color: #0d9488;
}

.stat-icon.purple {
  background: #f2edff;
  color: #7c5ce5;
}

.stat-icon.orange {
  background: #fff4e6;
  color: #d97706;
}

.stat-label {
  display: block;
  margin-bottom: 3px;
  color: #8d9aae;
  font-size: 12px;
}

.stat-value {
  color: #1f2c40;
  font-size: 21px;
  font-weight: 650;
  line-height: 1.15;
}

/* 筛选栏 */
.filter-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 22px;
  padding: 12px;
  border: 1px solid #e6ecf4;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 4px 14px rgba(31, 51, 92, 0.03);
}

.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 230px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid #dfe6f0;
  border-radius: 10px;
  background: #fbfcfe;
  color: #93a0b3;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    background-color 0.16s ease;
}

.search-box:focus-within {
  border-color: #8fabff;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(65, 105, 245, 0.11);
}

.search-box input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: #2b3648;
  font-family: inherit;
  font-size: 13px;
}

.search-box input::placeholder {
  color: #a8b3c3;
}

.select-input {
  height: 36px;
  padding: 0 30px 0 11px;
  border: 1px solid #dfe6f0;
  border-radius: 10px;
  outline: none;
  background: #fbfcfe;
  color: #4b5a70;
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
}

.select-input:focus {
  border-color: #8fabff;
  box-shadow: 0 0 0 3px rgba(65, 105, 245, 0.11);
}

.range-group {
  display: inline-flex;
  padding: 3px;
  border: 1px solid #e3e9f2;
  border-radius: 10px;
  background: #f5f7fb;
}

.range-btn {
  height: 28px;
  padding: 0 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: #7a899e;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.range-btn:hover {
  color: #334155;
}

.range-btn.active {
  background: #ffffff;
  color: #2f5fe0;
  box-shadow: 0 1px 4px rgba(31, 51, 92, 0.1);
}

.clear-btn {
  height: 32px;
}

/* 时间线 */
.timeline {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.day-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
  padding-left: 2px;
}

.day-label {
  color: #46556d;
  font-size: 13.5px;
  font-weight: 650;
}

.day-count {
  padding: 1px 8px;
  border-radius: 999px;
  background: #e9eef7;
  color: #7b899d;
  font-size: 11.5px;
}

.commit-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.commit-card {
  border: 1px solid #e7edf6;
  border-radius: 14px;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(20, 40, 80, 0.025),
    0 5px 16px rgba(31, 51, 92, 0.035);
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.commit-card:hover {
  border-color: #cfdcf8;
  box-shadow:
    0 2px 4px rgba(20, 40, 80, 0.04),
    0 10px 24px rgba(31, 51, 92, 0.065);
  transform: translateY(-1px);
}

.commit-main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 15px 16px;
}

.project-pill {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  max-width: 150px;
  margin-top: 2px;
  padding: 3px 9px;
  overflow: hidden;
  border-radius: 7px;
  background: color-mix(in srgb, var(--pill-color) 12%, #ffffff);
  color: var(--pill-color);
  font-size: 11.5px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.commit-content {
  flex: 1;
  min-width: 0;
}

.commit-title-row {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
}

.commit-title-row h3 {
  margin: 0;
  color: #223047;
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.5;
  word-break: break-word;
}

.commit-hash {
  padding: 1px 6px;
  border-radius: 5px;
  background: #f1f4f9;
  color: #718096;
  font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
  font-size: 11px;
}

.commit-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  color: #8c99ab;
  font-size: 12px;
}

.author-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
}

.author-name {
  color: #5c6b82;
  font-weight: 500;
}

.meta-dot {
  color: #c4cdda;
}

.stats-change {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11.5px;
  font-weight: 550;
}

.stats-change .add {
  color: #16a36a;
}

.stats-change .del {
  color: #e05252;
}

.commit-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  color: #3b6cf6;
  font-size: 12px;
  font-weight: 500;
  text-decoration: none;
}

.commit-link:hover {
  text-decoration: underline;
}

.expand-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex-shrink: 0;
  padding: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: #9aa7b9;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.commit-card:hover .expand-btn {
  background: #f2f5fb;
  color: #64748b;
}

.expand-btn .app-icon {
  transition: transform 0.16s ease;
}

.commit-card.expanded .expand-btn .app-icon {
  transform: rotate(90deg);
}

.commit-detail {
  padding: 14px 18px 16px;
  border-top: 1px dashed #e6ecf4;
  background: #fafbfd;
  border-radius: 0 0 14px 14px;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 11px 22px;
  color: #4b5a70;
  font-size: 12.5px;
}

.detail-label {
  display: block;
  margin-bottom: 3px;
  color: #94a1b3;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.4px;
}

.detail-code {
  padding: 2px 6px;
  border-radius: 5px;
  background: #eef2f8;
  color: #3b5fd6;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11.5px;
  word-break: break-all;
}

.detail-message {
  margin: 12px 0 0;
  padding: 12px 14px;
  overflow-x: auto;
  border: 1px solid #e6ecf4;
  border-radius: 10px;
  background: #ffffff;
  color: #4b5a70;
  font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
  font-size: 12px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.load-more {
  display: flex;
  justify-content: center;
  padding: 6px 0 4px;
}

/* 季度总结 */
.quarter-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
  margin-bottom: 16px;
  padding: 12px 16px;
  border: 1px solid #e3ebf6;
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.86);
}

.quarter-toolbar-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.quarter-toolbar-label {
  color: #7b8a9f;
  font-size: 12px;
  font-weight: 550;
}

.year-select {
  height: 30px;
  padding: 0 26px 0 10px;
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  background: #f8fbff;
  color: #2f3b4f;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  outline: none;
}

.year-select:focus {
  border-color: #a9c1fb;
  box-shadow: 0 0 0 3px rgba(65, 105, 245, 0.12);
}

.segmented {
  display: inline-flex;
  padding: 2px;
  border: 1px solid #e2e9f3;
  border-radius: 9px;
  background: #f3f6fb;
}

.segment-btn {
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: #6b7b91;
  font-family: inherit;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.segment-btn:hover {
  color: #334155;
}

.segment-btn.active {
  background: #ffffff;
  color: #2f5fe0;
  box-shadow: 0 1px 4px rgba(31, 51, 92, 0.1);
}

.quarter-toolbar-tip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  color: #8b99ad;
  font-size: 11.5px;
  line-height: 1.5;
}

.quarter-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.quarter-month-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.quarter-month-cell {
  padding: 11px 13px;
  border: 1px solid #e7edf6;
  border-radius: 11px;
  background: #fafcfe;
}

.quarter-month-cell.active {
  border-color: #d3e0ff;
  background: linear-gradient(150deg, #ffffff, #f3f7ff);
}

.quarter-month-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}

.quarter-month-head strong {
  color: #2b3a50;
  font-size: 13px;
}

.quarter-month-head span {
  color: #a0adbf;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 10.5px;
}

.quarter-month-count {
  color: #3f4f66;
  font-size: 12px;
  font-weight: 600;
}

.quarter-month-change {
  display: inline-flex;
  gap: 6px;
  margin-top: 3px;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
}

.quarter-month-change .add,
.quarter-project-change .add {
  color: #16a36a;
}

.quarter-month-change .del,
.quarter-project-change .del {
  color: #e05252;
}

.quarter-project-change {
  display: inline-flex;
  gap: 6px;
  margin-left: auto;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
  font-weight: 550;
}

/* 视图切换与账号信息 */
.view-switch {
  display: flex;
  gap: 6px;
  padding: 0 2px 14px;
}

.view-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1;
  height: 34px;
  border: 1px solid #e2e8f2;
  border-radius: 10px;
  background: #f7f9fc;
  color: #6b7b91;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.view-tab:hover {
  background: #eef3fb;
  color: #334155;
}

.view-tab.active {
  border-color: #d3e0ff;
  background: #eaf1ff;
  color: #2f5fe0;
}

.account-card {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin: 0 2px 16px;
  padding: 12px;
  border: 1px solid #e3ebf6;
  border-radius: 13px;
  background: linear-gradient(145deg, #ffffff, #f6f9ff);
  box-shadow: 0 4px 14px rgba(31, 51, 92, 0.04);
}

.account-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 50%;
  background: linear-gradient(135deg, #4169f5, #7b8ffb);
  color: #ffffff;
  font-size: 13px;
  font-weight: 650;
}

.account-avatar.large {
  width: 42px;
  height: 42px;
  font-size: 15px;
  box-shadow: 0 5px 14px rgba(65, 105, 245, 0.22);
}

.account-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.account-info strong {
  overflow: hidden;
  color: #263449;
  font-size: 13.5px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-info > span {
  overflow: hidden;
  color: #7f8da1;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-info .muted {
  color: #a0adbf;
}

.account-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 4px;
}

.account-tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: #eef3ff;
  color: #3b62e0;
  font-size: 10.5px;
  font-weight: 550;
}

.project-item.static {
  cursor: default;
}

.project-item.static:hover {
  background: transparent;
  color: #4b5a70;
}

/* 周统计 */
.account-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
  padding: 16px 20px;
  border: 1px solid #e3ebf6;
  border-radius: 16px;
  background: linear-gradient(135deg, #ffffff 0%, #f4f8ff 100%);
  box-shadow: 0 8px 22px rgba(31, 51, 92, 0.045);
}

.account-banner-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.account-banner-text {
  min-width: 0;
}

.account-banner-text h3 {
  margin: 0 0 3px;
  color: #1f2c40;
  font-size: 15px;
  font-weight: 650;
}

.account-banner-text p {
  margin: 0;
  overflow: hidden;
  color: #7f8da1;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-banner-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex-shrink: 0;
  color: #8a97ab;
  font-size: 11.5px;
}

.stat-sub {
  display: block;
  margin-top: 3px;
  color: #96a3b6;
  font-size: 10.5px;
  line-height: 1.4;
}

.stat-value.change-value {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 18px;
}

.stat-value.change-value .add {
  color: #16a36a;
}

.stat-value.change-value .del {
  color: #e05252;
}

.weeks-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin: 6px 2px 14px;
}

.weeks-header h3 {
  margin: 0 0 4px;
  color: #263449;
  font-size: 15px;
  font-weight: 650;
}

.weeks-header p {
  margin: 0;
  color: #8e9bae;
  font-size: 12px;
  line-height: 1.6;
}

.weeks-total {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 999px;
  background: #e9eef7;
  color: #66758c;
  font-size: 11.5px;
  font-weight: 550;
}

.weeks-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.week-card {
  overflow: hidden;
  border: 1px solid #e5ecf5;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 6px 20px rgba(31, 51, 92, 0.04);
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.week-card.is-current {
  border-color: #c9d9ff;
  box-shadow: 0 8px 24px rgba(47, 111, 237, 0.08);
}

.week-card.is-blank {
  border-style: dashed;
  background: #fbfcfe;
  box-shadow: none;
}

.week-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 18px 14px;
  border-bottom: 1px solid #eef2f8;
}

.week-card.is-blank .week-head {
  border-bottom-color: #f0f3f8;
}

.week-title-wrap {
  min-width: 0;
}

.week-range-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.week-range-row h3 {
  margin: 0;
  color: #223047;
  font-size: 14.5px;
  font-weight: 650;
  letter-spacing: 0.1px;
}

.week-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
}

.week-badge.current {
  background: #eaf1ff;
  color: #2f5fe0;
}

.week-badge.blank {
  background: #f0f3f8;
  color: #8c99ab;
}

.week-mini-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
  color: #7f8da1;
  font-size: 12px;
}

.week-mini-stats strong {
  color: #334155;
  font-weight: 650;
}

.week-mini-stats .add {
  color: #16a36a;
  font-weight: 550;
}

.week-mini-stats .del {
  color: #e05252;
  font-weight: 550;
}

.week-head .btn .app-icon {
  transition: transform 0.16s ease;
}

.week-head .expanded-icon {
  transform: rotate(90deg);
}

.week-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px 18px;
}

.section-title {
  margin-bottom: 8px;
  color: #8d9aae;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.5px;
}

.daily-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
}

.day-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 9px 5px 8px;
  border: 1px solid #edf1f7;
  border-radius: 11px;
  background: #fbfcfe;
  text-align: center;
}

.day-cell.active {
  border-color: #d9e4fb;
  background: #f5f8ff;
}

.day-cell-head {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.day-weekday {
  color: #8391a6;
  font-size: 11px;
  font-weight: 550;
}

.day-cell.active .day-weekday {
  color: #4f6fce;
}

.day-date {
  color: #a4afbf;
  font-size: 10px;
}

.day-bar-track {
  display: flex;
  align-items: flex-end;
  width: 100%;
  height: 34px;
  padding: 0 14px;
  border-radius: 5px;
  background: #edf2f9;
}

.day-cell.active .day-bar-track {
  background: #e4edff;
}

.day-bar-fill {
  width: 100%;
  border-radius: 4px 4px 2px 2px;
  background: linear-gradient(180deg, #6f93ff, #4169f5);
  transition: height 0.2s ease;
}

.day-count {
  color: #52627a;
  font-size: 11.5px;
  font-weight: 600;
}

.day-cell.active .day-count {
  color: #2f5fe0;
}

.day-change {
  display: flex;
  align-items: center;
  gap: 5px;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 9.5px;
}

.day-change .add,
.project-row-change .add,
.detail-commit-side .add {
  color: #16a36a;
}

.day-change .del,
.project-row-change .del,
.detail-commit-side .del {
  color: #e05252;
}

.project-breakdown {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.project-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border-radius: 9px;
  background: #f8fafd;
  font-size: 12.5px;
}

.project-row-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: #334155;
  font-weight: 550;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-row-count {
  flex-shrink: 0;
  color: #7d8ca1;
  font-size: 12px;
}

.project-row-change {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  width: 88px;
  flex-shrink: 0;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
}

.week-empty-note {
  padding: 10px 12px;
  border: 1px dashed #e3e9f2;
  border-radius: 9px;
  background: #fafbfd;
  color: #9aa7b9;
  font-size: 12px;
  text-align: center;
}

.week-text-groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.week-text-group {
  padding: 12px 14px;
  border: 1px solid #edf1f7;
  border-radius: 11px;
  background: #fbfcfe;
}

.week-text-project {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: #243b63;
  font-size: 13px;
}

.week-text-project strong {
  font-weight: 650;
}

.week-text-count {
  color: #8d9aae;
  font-size: 11.5px;
}

.week-text-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding-left: 20px;
  color: #334155;
  font-size: 12.5px;
  line-height: 1.55;
}

.week-text-list li::marker {
  color: #4169f5;
  font-weight: 600;
}

.week-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 18px 18px;
  border-top: 1px dashed #e6ecf4;
  background: #fafbfd;
}

.detail-project-head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 7px;
  color: #52627a;
  font-size: 12px;
}

.detail-project-head strong {
  color: #334155;
  font-size: 12.5px;
  font-weight: 650;
}

.detail-commit-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.detail-commit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border: 1px solid #e8eef6;
  border-radius: 9px;
  background: #ffffff;
}

.detail-commit-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}

.detail-commit-time {
  flex-shrink: 0;
  color: #95a2b5;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
}

.detail-commit-title {
  color: #334155;
  font-size: 12.5px;
  font-weight: 500;
  word-break: break-word;
}

.detail-commit-side {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.detail-commit-side .stats-change {
  font-size: 11px;
}

.setup-icon.error-icon {
  border-color: #f6dada;
  background: linear-gradient(145deg, #ffffff, #fff1f1);
  color: #d64545;
}

/* 接入说明与空状态 */
.setup-card {
  padding: 32px 34px 34px;
  border: 1px solid #e5ecf6;
  border-radius: 18px;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(20, 40, 80, 0.03),
    0 12px 32px rgba(31, 51, 92, 0.05);
}

.setup-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 60px;
  margin-bottom: 18px;
  border: 1px solid #e0eaff;
  border-radius: 18px;
  background: linear-gradient(145deg, #ffffff 0%, #eef4ff 100%);
  color: #2f6fed;
  box-shadow: 0 8px 20px rgba(47, 111, 237, 0.11);
}

.setup-card h3 {
  margin: 0 0 8px;
  color: #1f2c40;
  font-size: 19px;
  font-weight: 650;
}

.setup-desc {
  margin: 0 0 24px;
  max-width: 720px;
  color: #7f8da1;
  font-size: 13.5px;
  line-height: 1.8;
}

.setup-steps {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.setup-step {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.step-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #eef3ff;
  color: #3560e8;
  font-size: 12px;
  font-weight: 650;
}

.setup-step strong {
  display: block;
  margin-bottom: 4px;
  color: #334155;
  font-size: 13.5px;
  font-weight: 600;
}

.setup-step p {
  margin: 0;
  color: #8492a7;
  font-size: 12.5px;
  line-height: 1.7;
}

.setup-step code {
  padding: 2px 6px;
  border-radius: 5px;
  background: #f1f5fb;
  color: #c84b70;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11.5px;
}

.setup-code {
  margin: 8px 0 0;
  padding: 13px 15px;
  overflow-x: auto;
  border: 1px solid #e4eaf3;
  border-radius: 11px;
  background: #f7f9fc;
  color: #334155;
  font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
  font-size: 12px;
  line-height: 1.65;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 70px 24px;
  text-align: center;
}

.empty-state.small {
  padding: 50px 20px;
}

.empty-art {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 76px;
  height: 76px;
  margin-bottom: 20px;
  border: 1px solid #e3ebfa;
  border-radius: 24px;
  background: linear-gradient(145deg, #ffffff 0%, #eef4ff 100%);
  color: #4169f5;
  box-shadow:
    0 10px 24px rgba(65, 105, 245, 0.1),
    inset 0 1px 0 #ffffff;
}

.empty-state h3 {
  margin: 0 0 8px;
  color: #223047;
  font-size: 18px;
  font-weight: 650;
}

.empty-state p {
  margin: 0 0 20px;
  max-width: 420px;
  color: #8290a4;
  font-size: 13px;
  line-height: 1.8;
}

/* 按钮 */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 550;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-sm {
  height: 32px;
  padding: 0 10px;
  border-radius: 9px;
  font-size: 12.5px;
}

.btn-primary {
  background: linear-gradient(135deg, #2f6fed 0%, #5584ff 100%);
  color: #ffffff;
  box-shadow: 0 5px 12px rgba(47, 111, 237, 0.22);
}

.btn-primary:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 7px 16px rgba(47, 111, 237, 0.28);
}

.btn-ghost {
  border-color: #e0e7f1;
  background: #ffffff;
  color: #506077;
}

.btn-ghost:hover:not(:disabled) {
  border-color: #cdd8e8;
  background: #f7f9fc;
  color: #263449;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  padding: 0;
  border: 1px solid #e0e7f1;
  border-radius: 10px;
  background: #ffffff;
  color: #6b7b91;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.icon-btn:hover:not(:disabled) {
  border-color: #cdd8e8;
  background: #f5f8fc;
  color: #2f4159;
}

.icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* Toast */
.toast {
  position: fixed;
  top: 84px;
  left: 50%;
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(760px, calc(100vw - 40px));
  padding: 10px 16px;
  border: 1px solid #d9e9e2;
  border-radius: 11px;
  background: #f4fbf8;
  color: #1e7256;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 10px 28px rgba(21, 37, 68, 0.12);
  transform: translateX(-50%);
}

.toast.error {
  border-color: #f4dada;
  background: #fef5f5;
  color: #b93c3c;
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1020px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .detail-grid {
    grid-template-columns: 1fr;
  }

  .quarter-toolbar-tip {
    margin-left: 0;
    width: 100%;
  }
}

@media (max-width: 860px) {
  .login-page {
    padding: 16px;
  }

  .login-card {
    padding: 24px;
  }

  .sidebar {
    width: 240px;
  }

  .quarter-month-grid {
    grid-template-columns: 1fr;
  }

  .content-scroll {
    padding: 20px 16px 28px;
  }

  .topbar {
    padding: 14px 18px;
  }

  .project-pill {
    max-width: 96px;
  }
}
</style>
