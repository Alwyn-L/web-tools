import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * 本地 JSON 存储：单进程串行写队列 + 临时文件原子替换，
 * 保证授权状态、草稿与运行记录在并发请求下的一致性。
 */

export const STORE_VERSION = 1
export const DEFAULT_SETTINGS = {
  scheduleTime: '07:30',
  timezone: 'Asia/Shanghai',
  autoPushDraft: true,
  notifyFeishu: false,
  topicWeights: { hot: 40, practical: 40, emotion: 20 },
  sources: [
    { id: '36kr', name: '36氪', type: 'rss', url: 'https://36kr.com/feed', enabled: true },
    { id: 'qbitai', name: '量子位', type: 'rss', url: 'https://www.qbitai.com/feed', enabled: true },
    { id: 'jiqizhixin', name: '机器之心', type: 'rss', url: 'https://www.jiqizhixin.com/rss', enabled: true },
    { id: 'zhihu-hot', name: '知乎热榜', type: 'hot', url: 'https://www.zhihu.com/hot', enabled: true },
    { id: 'wechat-topics', name: '公众号常青选题库', type: 'curated', url: '', enabled: true }
  ]
}

export function createDefaultStore() {
  const now = new Date().toISOString()
  return {
    version: STORE_VERSION,
    meta: {
      createdAt: now,
      updatedAt: now
    },
    settings: structuredClone(DEFAULT_SETTINGS),
    topics: [],
    drafts: [],
    runs: [],
    feishu: {
      link: null,
      pendingStates: {},
      audits: [],
      actions: [],
      revokeQueue: []
    },
    scheduler: {
      lastScheduledDate: null,
      lastRunAt: null
    }
  }
}

export class JsonFileStore {
  constructor(filePath, { now = () => new Date() } = {}) {
    if (!filePath) {
      throw new Error('JsonFileStore 需要 filePath')
    }
    this.filePath = path.resolve(filePath)
    this.now = now
    this.data = null
    this.queue = Promise.resolve()
  }

  async init() {
    if (this.data) {
      return this.data
    }
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    try {
      const raw = await fs.readFile(this.filePath, 'utf8')
      const parsed = JSON.parse(raw)
      this.data = migrateStore(parsed)
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn('[wechat-agent] 读取数据文件失败，已重建默认数据:', err.message)
      }
      this.data = createDefaultStore()
      await this.#save(this.data)
    }
    return this.data
  }

  async snapshot() {
    await this.init()
    return structuredClone(this.data)
  }

  /**
   * 串行执行写操作：mutator 接收草稿副本，返回结果；
   * 仅当写入成功后提交到内存，避免半写入状态污染。
   */
  async mutate(mutator) {
    const task = this.queue.then(async () => {
      await this.init()
      const draft = structuredClone(this.data)
      const result = await mutator(draft)
      draft.meta = draft.meta || {}
      draft.meta.updatedAt = this.now().toISOString()
      await this.#save(draft)
      this.data = draft
      return result
    })
    this.queue = task.catch(() => {})
    return task
  }

  async #save(data) {
    const tempFile = `${this.filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    const body = `${JSON.stringify(data, null, 2)}\n`
    await fs.writeFile(tempFile, body, 'utf8')
    await fs.rename(tempFile, this.filePath)
  }
}

function migrateStore(raw) {
  const base = createDefaultStore()
  if (!raw || typeof raw !== 'object') {
    return base
  }
  const merged = {
    ...base,
    ...raw,
    meta: { ...base.meta, ...(raw.meta || {}) },
    settings: {
      ...base.settings,
      ...(raw.settings || {}),
      topicWeights: {
        ...base.settings.topicWeights,
        ...(raw.settings?.topicWeights || {})
      },
      sources: Array.isArray(raw.settings?.sources)
        ? raw.settings.sources
        : base.settings.sources
    },
    topics: Array.isArray(raw.topics) ? raw.topics : [],
    drafts: Array.isArray(raw.drafts) ? raw.drafts : [],
    runs: Array.isArray(raw.runs) ? raw.runs : [],
    feishu: {
      link: raw.feishu?.link ?? null,
      pendingStates: raw.feishu?.pendingStates && typeof raw.feishu.pendingStates === 'object'
        ? raw.feishu.pendingStates
        : {},
      audits: Array.isArray(raw.feishu?.audits) ? raw.feishu.audits : [],
      actions: Array.isArray(raw.feishu?.actions) ? raw.feishu.actions : [],
      revokeQueue: Array.isArray(raw.feishu?.revokeQueue) ? raw.feishu.revokeQueue : []
    },
    scheduler: {
      ...base.scheduler,
      ...(raw.scheduler || {})
    }
  }
  return merged
}

/* ------------------------------ 加密与脱敏 ------------------------------ */

export function deriveKey(secret) {
  return crypto
    .createHash('sha256')
    .update(String(secret || 'wechat-agent-local-dev-key'))
    .digest()
}

export function encryptText(plain, secret) {
  if (plain === null || plain === undefined) {
    return null
  }
  const key = deriveKey(secret)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join('.')
}

export function decryptText(payload, secret) {
  if (!payload) {
    return null
  }
  const parts = String(payload).split('.')
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('无法解密的令牌格式')
  }
  const key = deriveKey(secret)
  const iv = Buffer.from(parts[1], 'base64url')
  const tag = Buffer.from(parts[2], 'base64url')
  const data = Buffer.from(parts[3], 'base64url')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

export function maskId(value, head = 4, tail = 4) {
  const text = String(value || '')
  if (!text) {
    return ''
  }
  if (text.length <= head + tail) {
    return `${text.slice(0, 1)}***`
  }
  return `${text.slice(0, head)}***${text.slice(-tail)}`
}

export function sha256Base64Url(value) {
  return crypto.createHash('sha256').update(String(value)).digest('base64url')
}

export function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url')
}
