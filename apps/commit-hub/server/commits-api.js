import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildWeeklyStats } from './weekly-stats.js'
import { buildQuarterStats } from './quarter-stats.js'
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  buildClearSessionCookie,
  buildSessionCookie,
  createLoginRateLimiter,
  createSessionToken,
  parseCookies,
  verifyPassword,
  verifySessionToken
} from './auth.js'

const APP_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const CONFIG_FILE = process.env.COMMIT_HUB_CONFIG
  ? path.resolve(process.env.COMMIT_HUB_CONFIG)
  : path.join(APP_ROOT, 'config', 'gitlab.json')
const DATA_DIR = path.join(APP_ROOT, 'data')
const STORE_FILE = path.join(DATA_DIR, 'store.json')
const CONFIG_RELATIVE_PATH = 'apps/commit-hub/config/gitlab.json'
const MAX_BODY_BYTES = 2 * 1024 * 1024

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  })
  res.end(body)
}

function toPositiveInt(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback
}

function safeTokenMatches(provided, expected) {
  if (typeof provided !== 'string' || !provided || !expected) {
    return false
  }
  const a = Buffer.from(provided)
  const b = Buffer.from(expected)
  if (a.length !== b.length) {
    return false
  }
  return crypto.timingSafeEqual(a, b)
}

function normalizeConfiguredUser(raw) {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const emails = []
  if (Array.isArray(raw.emails)) {
    emails.push(...raw.emails)
  } else if (typeof raw.emails === 'string') {
    emails.push(...raw.emails.split(','))
  }
  if (raw.email) {
    emails.push(raw.email)
  }
  const cleanedEmails = [
    ...new Set(
      emails
        .map((value) => String(value || '').trim().toLowerCase())
        .filter(Boolean)
    )
  ]
  const name = String(raw.name || raw.username || '').trim()
  const username = String(raw.username || '').trim()
  if (!cleanedEmails.length && !name && !username) {
    return null
  }
  return {
    id: raw.id ?? null,
    username,
    name: name || username,
    emails: cleanedEmails,
    source: 'config'
  }
}

async function loadConfig() {
  let fileConfig = {}
  try {
    const raw = await fs.readFile(CONFIG_FILE, 'utf8')
    fileConfig = JSON.parse(raw)
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn('[commit-hub] 读取 GitLab 配置失败:', err.message)
    }
  }

  const gitlabUrl = String(
    process.env.GITLAB_URL || fileConfig.gitlabUrl || ''
  )
    .trim()
    .replace(/\/+$/, '')
  const token = String(
    process.env.GITLAB_TOKEN ||
      process.env.GITLAB_ACCESS_TOKEN ||
      fileConfig.token ||
      ''
  ).trim()
  const pollIntervalSeconds = Math.max(
    15,
    toPositiveInt(
      process.env.GITLAB_POLL_INTERVAL || fileConfig.pollIntervalSeconds,
      300
    )
  )
  const maxPagesPerProject = Math.min(
    50,
    Math.max(
      1,
      toPositiveInt(
        process.env.GITLAB_MAX_PAGES || fileConfig.maxPagesPerProject,
        5
      )
    )
  )

  let projects = []
  if (process.env.GITLAB_PROJECTS) {
    projects = process.env.GITLAB_PROJECTS.split(',')
      .map((item) => {
        const [rawId, rawName] = item.split('|')
        const id = (rawId || '').trim()
        const name = (rawName || '').trim() || id
        return { id, name }
      })
      .filter((project) => project.id)
  } else if (Array.isArray(fileConfig.projects)) {
    projects = fileConfig.projects
      .map((item) => {
        if (typeof item === 'string') {
          const id = item.trim()
          return id ? { id, name: id } : null
        }
        if (!item || item.id == null) {
          return null
        }
        const id = String(item.id).trim()
        const name = String(item.name || id).trim()
        return id ? { id, name } : null
      })
      .filter(Boolean)
  }

  const password = String(
    process.env.COMMIT_HUB_PASSWORD || fileConfig.password || ''
  ).trim()

  const currentUser = normalizeConfiguredUser(
    process.env.COMMIT_HUB_USER_EMAIL || process.env.COMMIT_HUB_USER_NAME
      ? {
          name: process.env.COMMIT_HUB_USER_NAME || '',
          emails: String(process.env.COMMIT_HUB_USER_EMAIL || '')
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean)
        }
      : fileConfig.currentUser
  )

  return {
    gitlabUrl,
    token,
    password,
    pollIntervalSeconds,
    maxPagesPerProject,
    projects,
    currentUser
  }
}

let storeCache = null
let mutationChain = Promise.resolve()

function normalizeStore(raw) {
  const projects =
    raw && raw.projects && typeof raw.projects === 'object' ? raw.projects : {}
  const commits = raw && Array.isArray(raw.commits) ? raw.commits : []
  return { projects, commits }
}

async function getStore() {
  if (storeCache) {
    return storeCache
  }
  try {
    const raw = await fs.readFile(STORE_FILE, 'utf8')
    storeCache = normalizeStore(JSON.parse(raw))
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn('[commit-hub] 读取本地存储失败:', err.message)
    }
    storeCache = normalizeStore(null)
  }
  return storeCache
}

async function persistStore(store) {
  await fs.mkdir(DATA_DIR, { recursive: true })
  const temporaryFile = `${STORE_FILE}.tmp`
  await fs.writeFile(temporaryFile, JSON.stringify(store, null, 2), 'utf8')
  await fs.rename(temporaryFile, STORE_FILE)
}

function mutateStore(mutator) {
  const run = mutationChain.then(async () => {
    const store = await getStore()
    const result = await mutator(store)
    store.commits.sort(
      (a, b) => new Date(b.committedAt).getTime() - new Date(a.committedAt).getTime()
    )
    await persistStore(store)
    return result
  })
  mutationChain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

function mergeCommits(store, commits) {
  const index = new Map(
    store.commits.map((commit) => [
      `${commit.projectId}::${commit.hash}`,
      commit
    ])
  )
  let added = 0
  let updated = 0

  for (const commit of commits) {
    const key = `${commit.projectId}::${commit.hash}`
    const existing = index.get(key)
    if (existing) {
      const merged = {
        ...existing,
        ...commit,
        projectName: commit.projectName || existing.projectName,
        ingestedAt: existing.ingestedAt
      }
      if (JSON.stringify(existing) !== JSON.stringify(merged)) {
        Object.assign(existing, merged)
        updated += 1
      }
      continue
    }
    const record = {
      ...commit,
      projectName: commit.projectName || commit.projectId,
      ingestedAt: new Date().toISOString()
    }
    store.commits.push(record)
    index.set(key, record)
    added += 1
  }

  return { added, updated }
}

function normalizeCommit(raw, context) {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const hash = String(raw.id || raw.hash || raw.sha || '').trim()
  if (!hash) {
    return null
  }
  const message =
    String(raw.message ?? raw.title ?? '').trim() || '(无提交说明)'
  const title =
    String(raw.title || message.split('\n')[0] || '(无提交说明)').trim() ||
    '(无提交说明)'
  const committedAt =
    raw.committed_date ||
    raw.committedAt ||
    raw.date ||
    raw.authored_date ||
    raw.authoredAt ||
    raw.created_at ||
    new Date().toISOString()
  const baseWebUrl = (context.projectWebUrl || '').replace(/\/+$/, '')
  const webUrl =
    raw.web_url ||
    raw.webUrl ||
    (baseWebUrl ? `${baseWebUrl}/-/commit/${hash}` : '')
  const stats = raw.stats || null

  return {
    projectId: context.projectId,
    projectName: context.projectName || context.projectId,
    hash,
    shortHash: String(raw.short_id || raw.shortHash || hash.slice(0, 8)),
    title,
    message,
    authorName: String(
      raw.author_name ||
        raw.authorName ||
        raw.author?.name ||
        '未知作者'
    ),
    authorEmail: String(
      raw.author_email || raw.authorEmail || raw.author?.email || ''
    ),
    committerName: String(raw.committer_name || raw.committerName || ''),
    committedAt,
    authoredAt: raw.authored_date || raw.authoredAt || committedAt,
    webUrl,
    parentIds: Array.isArray(raw.parent_ids)
      ? raw.parent_ids
      : Array.isArray(raw.parentIds)
        ? raw.parentIds
        : [],
    stats: stats
      ? {
          additions: stats.additions ?? null,
          deletions: stats.deletions ?? null,
          total: stats.total ?? null
        }
      : null,
    source: raw.source || context.source || 'gitlab'
  }
}

async function gitlabGet(config, suffix) {
  const url = `${config.gitlabUrl}/api/v4${suffix}`
  let response
  try {
    response = await fetch(url, {
      headers: {
        'PRIVATE-TOKEN': config.token,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(20000)
    })
  } catch (err) {
    throw new Error(`连接 GitLab 失败：${err.message}`)
  }

  if (!response.ok) {
    let detail = ''
    try {
      const data = await response.json()
      const message = data.message || data.error
      detail = typeof message === 'string' ? message : JSON.stringify(message)
    } catch {
      // 忽略错误响应解析失败
    }
    throw new Error(
      `GitLab API 返回 ${response.status}${detail ? `：${detail}` : ''}`
    )
  }
  return response.json()
}

async function syncSingleProject(config, project, existingMeta, { full = false } = {}) {
  let projectInfo = null
  const warnings = []
  try {
    projectInfo = await gitlabGet(
      config,
      `/projects/${encodeURIComponent(project.id)}`
    )
  } catch (err) {
    warnings.push(err.message)
  }

  const projectName = project.name || projectInfo?.name || existingMeta.name || project.id
  const projectWebUrl =
    projectInfo?.web_url || existingMeta.webUrl || ''
  const since =
    !full && existingMeta.lastSyncedAt
      ? new Date(
          new Date(existingMeta.lastSyncedAt).getTime() - 10 * 60 * 1000
        ).toISOString()
      : ''

  const collected = []
  let fetched = 0
  for (let page = 1; page <= config.maxPagesPerProject; page += 1) {
    const params = new URLSearchParams({
      all: 'true',
      with_stats: 'true',
      per_page: '100',
      page: String(page)
    })
    if (since) {
      params.set('since', since)
    }
    const rawCommits = await gitlabGet(
      config,
      `/projects/${encodeURIComponent(project.id)}/repository/commits?${params.toString()}`
    )
    if (!Array.isArray(rawCommits) || rawCommits.length === 0) {
      break
    }
    fetched += rawCommits.length
    for (const raw of rawCommits) {
      const commit = normalizeCommit(raw, {
        projectId: project.id,
        projectName,
        projectWebUrl,
        source: 'gitlab'
      })
      if (commit) {
        collected.push(commit)
      }
    }
    if (rawCommits.length < 100) {
      break
    }
  }

  const result = await mutateStore((store) => {
    const stats = mergeCommits(store, collected)
    const previous = store.projects[project.id] || {}
    store.projects[project.id] = {
      ...previous,
      id: project.id,
      name: projectName,
      path: projectInfo?.path_with_namespace || previous.path || project.id,
      webUrl: projectWebUrl,
      defaultBranch: projectInfo?.default_branch || previous.defaultBranch || '',
      lastSyncedAt: new Date().toISOString(),
      lastError: warnings.length ? warnings.join('；') : null,
      syncedOnce: true
    }
    return stats
  })

  return {
    id: project.id,
    name: projectName,
    fetched,
    added: result.added,
    updated: result.updated
  }
}

let cachedCurrentUser = null
let cachedCurrentUserKey = ''

async function resolveCurrentUser(config) {
  if (config.currentUser) {
    return config.currentUser
  }
  if (!config.gitlabUrl || !config.token) {
    return null
  }
  const cacheKey = `${config.gitlabUrl}|${config.token}`
  if (cachedCurrentUser && cachedCurrentUserKey === cacheKey) {
    return cachedCurrentUser
  }

  let info
  try {
    info = await gitlabGet(config, '/user')
  } catch (err) {
    throw new HttpError(502, `获取当前登录 GitLab 账号失败：${err.message}`)
  }

  const emails = []
  for (const field of [
    'email',
    'public_email',
    'commit_email',
    'notification_email'
  ]) {
    if (typeof info?.[field] === 'string' && info[field].trim()) {
      emails.push(info[field].trim().toLowerCase())
    }
  }
  const user = {
    id: info?.id ?? null,
    username: String(info?.username || '').trim(),
    name: String(info?.name || info?.username || '').trim(),
    emails: [...new Set(emails)],
    source: 'gitlab'
  }
  cachedCurrentUser = user
  cachedCurrentUserKey = cacheKey
  return user
}

const syncState = { syncing: false }

async function syncProjects({ projectId = '', full = false } = {}) {
  if (syncState.syncing) {
    throw new HttpError(409, '正在同步中，请稍后再试')
  }
  const config = await loadConfig()
  if (!config.gitlabUrl) {
    throw new HttpError(
      400,
      `尚未配置 GitLab 地址，请编辑 ${CONFIG_RELATIVE_PATH} 或设置环境变量 GITLAB_URL`
    )
  }
  if (!config.token) {
    throw new HttpError(
      400,
      `尚未配置 GitLab Access Token，请编辑 ${CONFIG_RELATIVE_PATH} 或设置环境变量 GITLAB_TOKEN`
    )
  }
  if (!config.projects.length) {
    throw new HttpError(400, '尚未配置需要采集的项目列表')
  }

  const targets = projectId
    ? config.projects.filter((project) => project.id === projectId)
    : config.projects
  if (!targets.length) {
    throw new HttpError(404, '未找到对应的项目配置')
  }

  const store = await getStore()
  syncState.syncing = true
  const results = []

  try {
    for (const project of targets) {
      const existingMeta = store.projects[project.id] || {}
      try {
        results.push(
          await syncSingleProject(config, project, existingMeta, { full })
        )
      } catch (err) {
        results.push({
          id: project.id,
          name: project.name || existingMeta.name || project.id,
          fetched: 0,
          added: 0,
          updated: 0,
          error: err.message
        })
        await mutateStore((currentStore) => {
          const previous = currentStore.projects[project.id] || {}
          currentStore.projects[project.id] = {
            ...previous,
            id: project.id,
            name: project.name || previous.name || project.id,
            lastError: err.message
          }
          return null
        }).catch(() => {})
      }
    }
  } finally {
    syncState.syncing = false
  }

  return {
    added: results.reduce((total, item) => total + (item.added || 0), 0),
    updated: results.reduce((total, item) => total + (item.updated || 0), 0),
    failed: results.filter((item) => item.error).length,
    projects: results,
    syncedAt: new Date().toISOString()
  }
}

async function ingestCommits(body) {
  const projectId = String(body?.projectId || body?.project || '').trim()
  if (!projectId) {
    throw new HttpError(400, '缺少 projectId')
  }
  const rawCommits = Array.isArray(body?.commits)
    ? body.commits
    : body?.commit
      ? [body.commit]
      : body?.hash || body?.id
        ? [body]
        : []
  if (!rawCommits.length) {
    throw new HttpError(400, '缺少 commits 数据')
  }

  const projectName = String(body.projectName || projectId).trim()
  const projectWebUrl = String(body.projectWebUrl || '').trim()
  const commits = rawCommits
    .map((raw) =>
      normalizeCommit(raw, {
        projectId,
        projectName,
        projectWebUrl,
        source: body.source || 'ingest'
      })
    )
    .filter(Boolean)
  if (!commits.length) {
    throw new HttpError(400, '没有有效的提交记录（需包含 hash 或 id）')
  }

  return mutateStore((store) => {
    const stats = mergeCommits(store, commits)
    const previous = store.projects[projectId] || {}
    store.projects[projectId] = {
      ...previous,
      id: projectId,
      name: projectName || previous.name || projectId,
      webUrl: projectWebUrl || previous.webUrl || '',
      syncedOnce: true
    }
    return { projectId, ...stats }
  })
}

async function getData() {
  const [config, store] = await Promise.all([loadConfig(), getStore()])
  const projectMap = new Map()

  for (const project of config.projects) {
    const meta = store.projects[project.id] || {}
    projectMap.set(project.id, {
      id: project.id,
      name: project.name || meta.name || project.id,
      path: meta.path || project.id,
      webUrl: meta.webUrl || '',
      defaultBranch: meta.defaultBranch || '',
      lastSyncedAt: meta.lastSyncedAt || null,
      lastError: meta.lastError || null,
      commitCount: 0,
      configured: true
    })
  }

  for (const [id, meta] of Object.entries(store.projects)) {
    if (projectMap.has(id)) {
      continue
    }
    projectMap.set(id, {
      id,
      name: meta.name || id,
      path: meta.path || id,
      webUrl: meta.webUrl || '',
      defaultBranch: meta.defaultBranch || '',
      lastSyncedAt: meta.lastSyncedAt || null,
      lastError: meta.lastError || null,
      commitCount: 0,
      configured: false
    })
  }

  const commits = store.commits
    .map((commit) => ({ ...commit }))
    .sort(
      (a, b) =>
        new Date(b.committedAt).getTime() - new Date(a.committedAt).getTime()
    )

  for (const commit of commits) {
    const project = projectMap.get(commit.projectId)
    if (project) {
      project.commitCount += 1
      if (!commit.projectName) {
        commit.projectName = project.name
      }
    }
  }

  const lastSyncedAt =
    [...projectMap.values()]
      .map((project) => project.lastSyncedAt)
      .filter(Boolean)
      .sort()
      .pop() || null

  return {
    projects: [...projectMap.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'zh-CN')
    ),
    commits,
    meta: {
      configured: Boolean(
        config.gitlabUrl && config.token && config.projects.length
      ),
      hasGitlabUrl: Boolean(config.gitlabUrl),
      hasToken: Boolean(config.token),
      gitlabUrl: config.gitlabUrl,
      pollIntervalSeconds: config.pollIntervalSeconds,
      maxPagesPerProject: config.maxPagesPerProject,
      projectCount: config.projects.length,
      configPath: CONFIG_RELATIVE_PATH,
      syncing: syncState.syncing,
      lastSyncedAt,
      totalCommits: commits.length
    }
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, '请求内容过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new HttpError(400, '请求 JSON 格式错误'))
      }
    })
    req.on('error', reject)
  })
}

const loginLimiter = createLoginRateLimiter()

function getClientKey(req) {
  return req.socket?.remoteAddress || 'unknown'
}

function isAuthenticated(req, password) {
  if (!password) {
    return false
  }
  const cookies = parseCookies(req.headers.cookie)
  return verifySessionToken(cookies[SESSION_COOKIE_NAME] || '', password)
}

function createCommitsApiMiddleware() {
  return async function commitsApiMiddleware(req, res, next) {
    if (!req.url) {
      next()
      return
    }
    const url = new URL(req.url, 'http://localhost')
    const pathname = url.pathname
    if (!pathname.startsWith('/api/commits/')) {
      next()
      return
    }
    const method = req.method || 'GET'

    try {
      if (pathname === '/api/commits/auth/status' && method === 'GET') {
        const config = await loadConfig()
        const configured = Boolean(config.password)
        sendJson(res, 200, {
          ok: true,
          data: {
            authenticated: configured && isAuthenticated(req, config.password),
            configured
          }
        })
        return
      }

      if (pathname === '/api/commits/auth/login' && method === 'POST') {
        const config = await loadConfig()
        if (!config.password) {
          throw new HttpError(
            503,
            `尚未配置访问密码，请在 ${CONFIG_RELATIVE_PATH} 中设置 password 或环境变量 COMMIT_HUB_PASSWORD`
          )
        }
        const clientKey = getClientKey(req)
        loginLimiter.cleanup()
        const limit = loginLimiter.check(clientKey)
        if (!limit.allowed) {
          throw Object.assign(
            new HttpError(
              429,
              `密码错误次数过多，请在 ${limit.retryAfterSeconds} 秒后重试`
            ),
            { headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
          )
        }
        const body = await readJsonBody(req)
        const password = typeof body?.password === 'string' ? body.password : ''
        if (!verifyPassword(password, config.password)) {
          loginLimiter.fail(clientKey)
          throw new HttpError(401, '访问密码错误')
        }
        loginLimiter.reset(clientKey)
        const token = createSessionToken(config.password)
        sendJson(
          res,
          200,
          {
            ok: true,
            data: {
              authenticated: true,
              expiresInSeconds: SESSION_TTL_SECONDS
            }
          },
          {
            'Set-Cookie': buildSessionCookie(token)
          }
        )
        return
      }

      if (pathname === '/api/commits/auth/logout' && method === 'POST') {
        sendJson(
          res,
          200,
          { ok: true, data: { authenticated: false } },
          {
            'Set-Cookie': buildClearSessionCookie()
          }
        )
        return
      }

      // ingest 供外部钩子按 token 推送，其余接口均需登录后访问
      if (pathname !== '/api/commits/ingest') {
        const config = await loadConfig()
        if (!isAuthenticated(req, config.password)) {
          sendJson(res, 401, {
            ok: false,
            code: 'AUTH_REQUIRED',
            error: '请先输入访问密码'
          })
          return
        }
      }

      if (pathname === '/api/commits/data' && method === 'GET') {
        sendJson(res, 200, { ok: true, data: await getData() })
        return
      }

      if (pathname === '/api/commits/stats' && method === 'GET') {
        const [config, store] = await Promise.all([loadConfig(), getStore()])
        const currentUser = await resolveCurrentUser(config)
        if (!currentUser) {
          sendJson(res, 200, {
            ok: true,
            data: {
              user: null,
              summary: buildWeeklyStats([], null).summary,
              weeks: [],
              generatedAt: new Date().toISOString(),
              message:
                '未能识别当前登录账号，请配置 GitLab Token（自动获取账号）或 config.currentUser'
            }
          })
          return
        }
        const result = buildWeeklyStats(store.commits, currentUser)
        sendJson(res, 200, {
          ok: true,
          data: {
            ...result,
            generatedAt: new Date().toISOString()
          }
        })
        return
      }

      if (pathname === '/api/commits/quarters' && method === 'GET') {
        const [config, store] = await Promise.all([loadConfig(), getStore()])
        const scope =
          url.searchParams.get('scope') === 'all' ? 'all' : 'mine'
        const yearParam = Number(url.searchParams.get('year'))
        const year =
          Number.isFinite(yearParam) && yearParam > 2000
            ? Math.floor(yearParam)
            : undefined
        let currentUser = null
        if (scope === 'mine') {
          currentUser = await resolveCurrentUser(config)
        }
        const result = buildQuarterStats(store.commits, currentUser, {
          scope,
          year
        })
        sendJson(res, 200, {
          ok: true,
          data: {
            ...result,
            generatedAt: new Date().toISOString(),
            message:
              scope === 'mine' && !currentUser
                ? '未能识别当前登录账号，请配置 GitLab Token（自动获取账号）或 config.currentUser'
                : ''
          }
        })
        return
      }

      if (pathname === '/api/commits/sync' && method === 'POST') {
        const body = await readJsonBody(req)
        const projectId = String(body?.projectId || '').trim()
        const full = body?.full === true
        const result = await syncProjects({ projectId, full })
        sendJson(res, 200, { ok: true, data: result })
        return
      }

      if (pathname === '/api/commits/ingest' && method === 'POST') {
        const expectedToken = (process.env.COMMITS_INGEST_TOKEN || '').trim()
        if (expectedToken) {
          const provided = req.headers['x-ingest-token']
          if (
            typeof provided !== 'string' ||
            !safeTokenMatches(provided.trim(), expectedToken)
          ) {
            throw new HttpError(401, 'Ingest Token 不正确')
          }
        }
        const body = await readJsonBody(req)
        sendJson(res, 200, { ok: true, data: await ingestCommits(body) })
        return
      }

      sendJson(res, 404, { ok: false, error: '接口不存在' })
    } catch (err) {
      const statusCode = err.statusCode || 500
      if (statusCode >= 500) {
        console.error('[commit-hub]', err)
      }
      if (!res.headersSent) {
        sendJson(
          res,
          statusCode,
          {
            ok: false,
            ...(err.code ? { code: err.code } : {}),
            error: err.message || '服务异常'
          },
          err.headers || {}
        )
      } else {
        res.end()
      }
    }
  }
}

const SCHEDULER_KEY = Symbol.for('web-tools.commit-hub.scheduler')

async function restartScheduler() {
  const previous = globalThis[SCHEDULER_KEY]
  if (previous?.interval) {
    clearInterval(previous.interval)
  }
  if (previous?.initial) {
    clearTimeout(previous.initial)
  }
  globalThis[SCHEDULER_KEY] = null

  const config = await loadConfig()
  if (!config.gitlabUrl || !config.token || !config.projects.length) {
    return
  }

  const state = { interval: null, initial: null }
  state.interval = setInterval(
    () => {
      if (!syncState.syncing) {
        syncProjects().catch((err) => {
          console.warn('[commit-hub] 定时同步失败:', err.message)
        })
      }
    },
    config.pollIntervalSeconds * 1000
  )
  state.interval.unref?.()

  state.initial = setTimeout(() => {
    if (!syncState.syncing) {
      syncProjects()
        .then((result) => {
          if (result.added || result.updated) {
            console.log(
              `[commit-hub] 初始同步完成：新增 ${result.added} 条，更新 ${result.updated} 条`
            )
          }
        })
        .catch((err) => {
          console.warn('[commit-hub] 初始同步跳过:', err.message)
        })
    }
  }, 1200)
  state.initial.unref?.()

  globalThis[SCHEDULER_KEY] = state
}

export function commitsApiPlugin() {
  const middleware = createCommitsApiMiddleware()
  return {
    name: 'commit-hub-api',
    configureServer(server) {
      server.middlewares.use(middleware)
      restartScheduler().catch((err) => {
        console.warn('[commit-hub] 初始化定时同步失败:', err.message)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
      restartScheduler().catch((err) => {
        console.warn('[commit-hub] 初始化定时同步失败:', err.message)
      })
    }
  }
}
