import path from 'node:path'
import { createAgentService } from './agent.js'
import { loadEnvFile, resolveConfig } from './config.js'
import { parseScheduleTime, validateWeights } from './content.js'
import { ApiError, toApiError } from './errors.js'
import { createFeishuService } from './feishu.js'
import { JsonFileStore, maskId } from './store.js'
import { createWechatService } from './wechat.js'

const MAX_BODY_BYTES = 1024 * 1024

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload)
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Length', Buffer.byteLength(body))
  res.end(body)
}

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
}

function sendRedirect(res, location) {
  applySecurityHeaders(res)
  res.statusCode = 302
  res.setHeader('Location', location)
  res.end()
}

async function readJsonBody(req) {
  const contentType = String(req.headers['content-type'] || '')
  if (req.method === 'GET' || req.method === 'HEAD') {
    return {}
  }
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) {
      throw new ApiError(413, 'BODY_TOO_LARGE', '请求体超过 1MB 限制')
    }
    chunks.push(chunk)
  }
  if (!chunks.length) {
    return {}
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) {
    return {}
  }
  if (contentType && !contentType.includes('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', '请求体必须为 application/json')
  }
  try {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    return parsed
  } catch {
    throw new ApiError(400, 'INVALID_JSON', '请求体不是合法的 JSON 对象')
  }
}

function sanitizeSources(input, existing) {
  if (input === undefined) {
    return existing
  }
  if (!Array.isArray(input) || input.length > 20) {
    throw new ApiError(400, 'INVALID_SOURCES', '内容来源必须为不超过 20 条的数组')
  }
  const seen = new Set()
  return input.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new ApiError(400, 'INVALID_SOURCES', `第 ${index + 1} 个内容来源格式错误`)
    }
    const id = String(item.id || '').trim()
    const name = String(item.name || '').trim()
    const url = String(item.url || '').trim()
    if (!id || !name) {
      throw new ApiError(400, 'INVALID_SOURCES', `第 ${index + 1} 个内容来源缺少 id 或名称`)
    }
    if (seen.has(id)) {
      throw new ApiError(400, 'INVALID_SOURCES', `内容来源 id 重复：${id}`)
    }
    seen.add(id)
    if (url && !/^https?:\/\//i.test(url)) {
      throw new ApiError(400, 'INVALID_SOURCES', `内容来源「${name}」的 URL 必须以 http(s):// 开头`)
    }
    return {
      id,
      name,
      type: ['rss', 'hot', 'curated', 'search'].includes(item.type) ? item.type : 'rss',
      url,
      enabled: Boolean(item.enabled)
    }
  })
}

function validateSettingsPatch(body, currentSettings) {
  const next = structuredClone(currentSettings)
  if (body.scheduleTime !== undefined) {
    parseScheduleTime(body.scheduleTime)
    next.scheduleTime = body.scheduleTime
  }
  if (body.autoPushDraft !== undefined) {
    if (typeof body.autoPushDraft !== 'boolean') {
      throw new ApiError(400, 'INVALID_SETTINGS', 'autoPushDraft 必须为布尔值')
    }
    next.autoPushDraft = body.autoPushDraft
  }
  if (body.notifyFeishu !== undefined) {
    if (typeof body.notifyFeishu !== 'boolean') {
      throw new ApiError(400, 'INVALID_SETTINGS', 'notifyFeishu 必须为布尔值')
    }
    next.notifyFeishu = body.notifyFeishu
  }
  if (body.topicWeights !== undefined) {
    next.topicWeights = validateWeights(body.topicWeights)
  }
  if (body.sources !== undefined) {
    next.sources = sanitizeSources(body.sources, currentSettings.sources)
  }
  return next
}

export function createApiHandler({ store, config, feishu, wechat, agent }) {
  async function getSettingsPayload() {
    const snapshot = await store.snapshot()
    return {
      settings: snapshot.settings,
      runtime: {
        appName: config.appName,
        port: config.port,
        dataFile: path.relative(process.cwd(), config.storeFile) || config.storeFile,
        modes: { ...config.modes },
        feishu: {
          mode: config.modes.feishu,
          appIdMasked: config.feishu.appId ? maskId(config.feishu.appId, 6, 4) : '',
          appName: config.feishu.appName,
          redirectUri: config.feishu.redirectUri || `${config.appBaseUrl || 'http://127.0.0.1:' + config.port}/api/feishu/callback`,
          scopes: config.feishu.scopes,
          approvalConfigured: Boolean(config.feishu.approvalCode),
          bitableConfigured: Boolean(config.feishu.bitableAppToken && config.feishu.bitableTableId),
          notifyOpenIdMasked: config.feishu.notifyOpenId ? maskId(config.feishu.notifyOpenId, 6, 4) : ''
        },
        wechat: wechat.getStatus(),
        llm: {
          mode: config.modes.llm,
          model: config.llm.model,
          apiBase: config.llm.apiBase
        }
      },
      commands: {
        dev: 'npm run dev:wechat-agent',
        start: 'npm run start:wechat-agent',
        test: 'npm run test -w @web-tools/wechat-agent',
        build: 'npm run build -w @web-tools/wechat-agent',
        installTask: 'powershell -ExecutionPolicy Bypass -File apps/wechat-agent/scripts/install-task.ps1'
      }
    }
  }

  const routes = [
    {
      method: 'GET',
      pattern: /^\/api\/health$/,
      handler: async () => ({
        status: 'ok',
        name: 'wechat-agent',
        time: new Date().toISOString(),
        modes: { ...config.modes }
      })
    },
    {
      method: 'GET',
      pattern: /^\/api\/overview$/,
      handler: async () => agent.getOverview()
    },
    {
      method: 'GET',
      pattern: /^\/api\/topics$/,
      handler: async () => {
        const snapshot = await store.snapshot()
        return {
          topics: await agent.getTopics(),
          weights: snapshot.settings.topicWeights,
          strategy: {
            hot: '热点强关联解读（40%）',
            practical: '利益相关干货/避坑（40%）',
            emotion: '情绪共鸣/盘点（20%）'
          }
        }
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/topics\/refresh$/,
      handler: async () => agent.refreshTopics()
    },
    {
      method: 'GET',
      pattern: /^\/api\/drafts$/,
      handler: async () => ({ drafts: await agent.listDrafts() })
    },
    {
      method: 'GET',
      pattern: /^\/api\/drafts\/([^/]+)$/,
      handler: async ({ params }) => {
        const draft = await agent.getDraft(decodeURIComponent(params[0]))
        if (!draft) {
          throw new ApiError(404, 'DRAFT_NOT_FOUND', '找不到指定草稿')
        }
        return { draft }
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/drafts\/([^/]+)\/push-wechat$/,
      handler: async ({ params }) => {
        const draft = await agent.pushDraft(decodeURIComponent(params[0]))
        return { draft }
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/drafts\/([^/]+)\/mark-published$/,
      handler: async ({ params }) => {
        const draft = await agent.markPublished(decodeURIComponent(params[0]))
        return { draft }
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/agent\/run$/,
      handler: async ({ body }) => {
        const topicId = body.topicId ? String(body.topicId) : null
        const result = await agent.runPipeline({ trigger: 'manual', topicId })
        return result
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/runs$/,
      handler: async () => ({ runs: await agent.listRuns() })
    },
    {
      method: 'GET',
      pattern: /^\/api\/runs\/([^/]+)$/,
      handler: async ({ params }) => {
        const run = await agent.getRun(decodeURIComponent(params[0]))
        if (!run) {
          throw new ApiError(404, 'RUN_NOT_FOUND', '找不到指定运行记录')
        }
        return { run }
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/feishu\/status$/,
      handler: async () => feishu.getStatus()
    },
    {
      method: 'GET',
      pattern: /^\/api\/feishu\/authorize-url$/,
      handler: async ({ url, req }) => {
        const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http'))
          .split(',')[0]
          .trim()
        const host = req.headers.host || `127.0.0.1:${config.port}`
        return feishu.createAuthorizeUrl({
          feature: url.searchParams.get('feature') || 'connect',
          redirectPath: url.searchParams.get('redirectPath') || '/feishu',
          host,
          proto
        })
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/feishu\/authorize-context$/,
      handler: async ({ url }) => feishu.getAuthorizeContext(url.searchParams.get('state') || '')
    },
    {
      method: 'GET',
      pattern: /^\/api\/feishu\/callback$/,
      handler: async ({ url }) => {
        const result = await feishu.handleCallback({
          code: url.searchParams.get('code') || '',
          state: url.searchParams.get('state') || '',
          error: url.searchParams.get('error') || ''
        })
        return { __redirect: result.redirectUrl }
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/feishu\/mock\/authorize$/,
      handler: async ({ url }) => {
        const result = await feishu.handleMockAuthorize({
          state: url.searchParams.get('state') || '',
          decision: url.searchParams.get('decision') || 'deny'
        })
        return { __redirect: result.redirectUrl }
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/feishu\/unlink$/,
      handler: async () => {
        const unlink = await feishu.unlink({ reason: 'user_requested' })
        return { unlink, status: await feishu.getStatus() }
      }
    },
    {
      method: 'POST',
      pattern: /^\/api\/feishu\/actions\/([a-z_]+)$/,
      handler: async ({ params, body }) => {
        const feature = params[0]
        const action = await feishu.performAction({
          feature,
          draftId: body.draftId ? String(body.draftId) : null,
          payload: body.payload && typeof body.payload === 'object' ? body.payload : {}
        })
        return { action }
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/feishu\/audits$/,
      handler: async () => {
        const limit = 60
        return {
          audits: await feishu.listAudits(limit),
          actions: await feishu.listActions(20)
        }
      }
    },
    {
      method: 'GET',
      pattern: /^\/api\/settings$/,
      handler: async () => getSettingsPayload()
    },
    {
      method: 'PUT',
      pattern: /^\/api\/settings$/,
      handler: async ({ body }) => {
        const snapshot = await store.snapshot()
        const next = validateSettingsPatch(body, snapshot.settings)
        await store.mutate((draft) => {
          draft.settings = next
        })
        return getSettingsPayload()
      }
    }
  ]

  async function handler(req, res) {
    applySecurityHeaders(res)
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const pathname = url.pathname
    if (!pathname.startsWith('/api/')) {
      sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: '接口不存在' } })
      return
    }
    try {
      let route = null
      let match = null
      for (const candidate of routes) {
        if (candidate.method !== req.method) {
          continue
        }
        const result = candidate.pattern.exec(pathname)
        if (result) {
          route = candidate
          match = result
          break
        }
      }
      if (!route) {
        const methodMismatch = routes.some((candidate) => candidate.pattern.test(pathname))
        throw new ApiError(
          methodMismatch ? 405 : 404,
          methodMismatch ? 'METHOD_NOT_ALLOWED' : 'NOT_FOUND',
          methodMismatch ? `接口不支持 ${req.method} 方法` : '接口不存在'
        )
      }
      const body = req.method === 'POST' || req.method === 'PUT' ? await readJsonBody(req) : {}
      const params = match.slice(1)
      const data = await route.handler({ req, res, url, params, body })
      if (data && typeof data === 'object' && typeof data.__redirect === 'string') {
        sendRedirect(res, data.__redirect)
        return
      }
      sendJson(res, 200, { ok: true, data })
    } catch (err) {
      const apiError = toApiError(err)
      if (apiError.statusCode >= 500) {
        console.error(`[wechat-agent] ${req.method} ${pathname} 失败:`, err?.message)
      }
      sendJson(res, apiError.statusCode, { ok: false, error: apiError.toJSON() })
    }
  }

  return handler
}

export async function createApp({ env = process.env, dataFile, startScheduler = true, loadEnv = env === process.env } = {}) {
  if (loadEnv) {
    loadEnvFile(undefined, env)
  }
  const config = resolveConfig(env)
  if (dataFile) {
    config.storeFile = path.resolve(dataFile)
  }
  const store = new JsonFileStore(config.storeFile)
  await store.init()
  const feishu = createFeishuService({ store, config })
  const wechat = createWechatService({ config })
  const agent = createAgentService({ store, config, wechat, feishu })
  const services = { store, config, feishu, wechat, agent }
  const handler = createApiHandler(services)
  let stopScheduler = () => {}
  if (startScheduler && env.AGENT_SCHEDULER !== '0' && env.NODE_ENV !== 'test') {
    stopScheduler = agent.startScheduler()
  }
  return { config, store, services, handler, stopScheduler }
}

let pluginAppPromise = null

async function ensurePluginApp() {
  if (!pluginAppPromise) {
    pluginAppPromise = createApp({ env: process.env, startScheduler: true })
  }
  return pluginAppPromise
}

async function mountPluginMiddleware(server) {
  const app = await ensurePluginApp()
  server.middlewares.use(async (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/')) {
      return next()
    }
    try {
      await app.handler(req, res)
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: { code: 'INTERNAL_ERROR', message: err.message } })
      } else {
        res.end()
      }
    }
  })
  server.httpServer?.once('close', () => {
    app.stopScheduler()
  })
}

export function wechatAgentApiPlugin() {
  return {
    name: 'wechat-agent-api',
    configureServer(server) {
      return mountPluginMiddleware(server)
    },
    configurePreviewServer(server) {
      return mountPluginMiddleware(server)
    }
  }
}
