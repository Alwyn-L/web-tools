import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const APP_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
export const ENV_FILE = path.join(APP_ROOT, '.env')

/**
 * 解析 .env 文本为键值对象：
 * - 支持 # 注释、空行、export 前缀、单/双引号包裹、行尾空白 + # 注释
 * - 忽略非法变量名行；不执行变量展开
 */
export function parseEnvContent(content) {
  const result = {}
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line
    const eqIndex = normalized.indexOf('=')
    if (eqIndex <= 0) {
      continue
    }
    const key = normalized.slice(0, eqIndex).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue
    }
    let value = normalized.slice(eqIndex + 1).trim()
    const quote = value[0]
    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1)
      if (quote === '"') {
        value = value.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      }
    } else {
      const commentIndex = value.search(/\s+#/)
      if (commentIndex >= 0) {
        value = value.slice(0, commentIndex).trim()
      }
    }
    result[key] = value
  }
  return result
}

/**
 * 加载 .env 到目标 env 对象（默认 process.env）。
 * 已存在且非空的环境变量不会被覆盖；未设置或为空时使用 .env 值，便于命令行临时覆盖。
 */
export function loadEnvFile(filePath = ENV_FILE, targetEnv = process.env) {
  let content
  try {
    content = fs.readFileSync(filePath, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') {
      return { loaded: false, count: 0 }
    }
    throw err
  }
  const parsed = parseEnvContent(content)
  let count = 0
  for (const [key, value] of Object.entries(parsed)) {
    if (targetEnv[key] === undefined || targetEnv[key] === '') {
      targetEnv[key] = value
      count += 1
    }
  }
  return { loaded: true, count }
}

function envString(env, key, fallback = '') {
  const value = env?.[key]
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

export function resolveModes(env, config) {
  const feishuMode = envString(env, 'FEISHU_MODE').toLowerCase()
  const wechatMode = envString(env, 'WECHAT_MODE').toLowerCase()
  const llmMode = envString(env, 'LLM_MODE').toLowerCase()

  const feishu =
    feishuMode === 'mock' || feishuMode === 'live'
      ? feishuMode
      : config.feishu.appId && config.feishu.appSecret
        ? 'live'
        : 'mock'
  const wechat =
    wechatMode === 'mock' || wechatMode === 'live'
      ? wechatMode
      : config.wechat.appId && config.wechat.appSecret
        ? 'live'
        : 'mock'
  const llm =
    llmMode === 'mock' || llmMode === 'live'
      ? llmMode
      : config.llm.apiKey
        ? 'live'
        : 'mock'
  return { feishu, wechat, llm }
}

export function resolveConfig(env = process.env) {
  const dataDir = envString(env, 'AGENT_DATA_DIR')
    ? path.resolve(envString(env, 'AGENT_DATA_DIR'))
    : path.join(APP_ROOT, 'data')
  const port = Number(envString(env, 'AGENT_PORT', '8901')) || 8901
  const appBaseUrl = envString(env, 'APP_BASE_URL').replace(/\/+$/, '')

  const feishuAppId = envString(env, 'FEISHU_APP_ID')
  const feishuAppSecret = envString(env, 'FEISHU_APP_SECRET')
  const wechatAppId = envString(env, 'WECHAT_APP_ID')
  const wechatAppSecret = envString(env, 'WECHAT_APP_SECRET')
  const llmApiKey = envString(env, 'LLM_API_KEY')

  const scopesRaw = envString(
    env,
    'FEISHU_SCOPES',
    'auth:user.id:read contact:user.base:readonly offline_access'
  )

  const config = {
    appName: envString(env, 'APP_NAME', '公众号内容 Agent'),
    port,
    dataDir,
    storeFile: envString(env, 'AGENT_STORE_FILE')
      ? path.resolve(envString(env, 'AGENT_STORE_FILE'))
      : path.join(dataDir, 'store.json'),
    logFile: path.join(dataDir, 'logs', 'app.log'),
    appBaseUrl,
    tokenKey: envString(env, 'FEISHU_TOKEN_KEY', 'wechat-agent-local-dev-key'),
    feishu: {
      appId: feishuAppId,
      appSecret: feishuAppSecret,
      appName: envString(env, 'FEISHU_APP_NAME', '公众号内容 Agent'),
      authorizeUrl: envString(
        env,
        'FEISHU_AUTHORIZE_URL',
        'https://accounts.feishu.cn/open-apis/authen/v1/authorize'
      ),
      tokenUrl: envString(
        env,
        'FEISHU_TOKEN_URL',
        'https://open.feishu.cn/open-apis/authen/v2/oauth/token'
      ),
      userInfoUrl: envString(
        env,
        'FEISHU_USER_INFO_URL',
        'https://open.feishu.cn/open-apis/authen/v1/user_info'
      ),
      revokeUrl: envString(
        env,
        'FEISHU_REVOKE_URL',
        'https://accounts.feishu.cn/oauth/v1/revoke'
      ),
      tenantTokenUrl: envString(
        env,
        'FEISHU_TENANT_TOKEN_URL',
        'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal'
      ),
      messageUrl: envString(
        env,
        'FEISHU_MESSAGE_URL',
        'https://open.feishu.cn/open-apis/im/v1/messages'
      ),
      approvalUrl: envString(
        env,
        'FEISHU_APPROVAL_URL',
        'https://open.feishu.cn/open-apis/approval/v4/instances'
      ),
      bitableBaseUrl: envString(
        env,
        'FEISHU_BITABLE_BASE_URL',
        'https://open.feishu.cn/open-apis/bitable/v1/apps'
      ),
      redirectUri: envString(env, 'FEISHU_REDIRECT_URI'),
      scopes: [...new Set(scopesRaw.split(/\s+/).filter(Boolean))],
      approvalCode: envString(env, 'FEISHU_APPROVAL_CODE'),
      notifyOpenId: envString(env, 'FEISHU_NOTIFY_OPEN_ID'),
      bitableAppToken: envString(env, 'FEISHU_BITABLE_APP_TOKEN'),
      bitableTableId: envString(env, 'FEISHU_BITABLE_TABLE_ID'),
      pendingTtlMs: 5 * 60 * 1000
    },
    wechat: {
      appId: wechatAppId,
      appSecret: wechatAppSecret,
      author: envString(env, 'WECHAT_AUTHOR', 'AI 内容助手'),
      coverUrl: envString(env, 'WECHAT_COVER_URL'),
      apiBase: envString(env, 'WECHAT_API_BASE', 'https://api.weixin.qq.com')
    },
    llm: {
      apiBase: envString(env, 'LLM_API_BASE', 'https://api.deepseek.com/v1').replace(/\/+$/, ''),
      apiKey: llmApiKey,
      model: envString(env, 'LLM_MODEL', 'deepseek-chat')
    }
  }
  config.modes = resolveModes(env, config)
  return config
}
