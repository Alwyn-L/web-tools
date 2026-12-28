import {
  decryptText,
  encryptText,
  maskId,
  randomToken,
  sha256Base64Url
} from './store.js'
import { ApiError } from './errors.js'

export const AUTH_REQUIRED_MESSAGE = '检测到你在使用飞书相关功能，请授权'
export const AUTH_EXPIRED_MESSAGE = '飞书授权已过期，请重新授权'

export const FEISHU_FEATURES = {
  connect: {
    id: 'connect',
    label: '连接飞书账号',
    description: '授权后绑定飞书身份，用于审批、消息通知与多维表格协作'
  },
  draft_review: {
    id: 'draft_review',
    label: '发送草稿审核',
    description: '将公众号草稿推送到飞书审批或消息卡片，人工审核后再发表'
  },
  test_notify: {
    id: 'test_notify',
    label: '发送测试通知',
    description: '向你的飞书发送一条测试消息，确认授权链路可用'
  },
  bitable_sync: {
    id: 'bitable_sync',
    label: '同步多维表格',
    description: '把草稿标题、摘要与状态写入飞书多维表格，沉淀内容台账'
  }
}

const SCOPE_LABELS = {
  'auth:user.id:read': '读取你的飞书用户标识（open_id / union_id）',
  'contact:user.base:readonly': '读取你的基础资料（姓名、头像、邮箱）',
  offline_access: '离线访问：允许在令牌过期后自动刷新，无需你每天重复授权',
  'bitable:app': '读写飞书多维表格记录（同步内容台账时使用）'
}

function sanitizeRedirectPath(value, fallback = '/feishu') {
  const text = String(value || '').trim()
  if (!text.startsWith('/') || text.startsWith('//') || text.includes('://') || text.includes('#')) {
    return fallback
  }
  return text
}

function buildResultRedirect(redirectPath, status, reason) {
  const path = sanitizeRedirectPath(redirectPath)
  const sep = path.includes('?') ? '&' : '?'
  const suffix = reason ? `&reason=${encodeURIComponent(reason)}` : ''
  return `/#${path}${sep}feishu=${status}${suffix}`
}

function auditEntry({ action, detail, feature = null, actor = 'local' }, nowIso) {
  return {
    id: `audit_${Date.now().toString(36)}_${randomToken(4)}`,
    at: nowIso,
    action,
    detail,
    feature,
    actor
  }
}

function reviewCard(draft) {
  return {
    config: { wide_screen_mode: true },
    header: {
      template: 'blue',
      title: { tag: 'plain_text', content: '公众号草稿待审核' }
    },
    elements: [
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: `**${draft.title}**\n${draft.digest || ''}`
        }
      },
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: `草稿 ID：${draft.id}\n当前状态：${draft.status}\n请到公众号后台草稿箱审核后手动发表（群发每日 1 次，需人工确认）。`
        }
      }
    ]
  }
}

function testCard(link, nowIso) {
  return {
    config: { wide_screen_mode: true },
    header: {
      template: 'green',
      title: { tag: 'plain_text', content: '飞书授权测试成功' }
    },
    elements: [
      {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: `**${link.name}**，你的公众号内容 Agent 已成功连接飞书。\n通知时间：${nowIso}\n后续每日草稿审核与异常提醒会发送到这里。`
        }
      }
    ]
  }
}

export function createFeishuService({ store, config, fetchImpl = fetch, now = () => new Date() }) {
  const feishuConfig = config.feishu
  const tokenKey = config.tokenKey
  let tenantTokenCache = null

  function nowIso() {
    return now().toISOString()
  }

  function appMode() {
    return config.modes?.feishu || 'mock'
  }

  async function addAudit(entry) {
    const record = auditEntry(entry, nowIso())
    await store.mutate((draft) => {
      draft.feishu.audits.push(record)
      if (draft.feishu.audits.length > 200) {
        draft.feishu.audits.splice(0, draft.feishu.audits.length - 200)
      }
    })
    return record
  }

  function isRefreshExpired(link) {
    if (!link) {
      return true
    }
    if (!link.refreshExpiresAt) {
      return Date.parse(link.expiresAt) <= now().getTime()
    }
    return Date.parse(link.refreshExpiresAt) <= now().getTime()
  }

  function isAccessExpired(link) {
    if (!link) {
      return true
    }
    return Date.parse(link.expiresAt) <= now().getTime()
  }

  function publicLink(link) {
    if (!link) {
      return null
    }
    const accessExpired = isAccessExpired(link)
    const refreshExpired = isRefreshExpired(link)
    return {
      name: link.name,
      email: link.email || '',
      avatarUrl: link.avatarUrl || '',
      openIdMasked: maskId(link.openId, 6, 4),
      unionIdMasked: link.unionId ? maskId(link.unionId, 6, 4) : '',
      scopes: Array.isArray(link.scopes) ? link.scopes : [],
      linkedAt: link.linkedAt,
      expiresAt: link.expiresAt,
      refreshExpiresAt: link.refreshExpiresAt || null,
      tokenStatus: refreshExpired ? 'expired' : accessExpired ? 'access_expired' : 'active',
      mode: link.mode || null
    }
  }

  async function getStatus() {
    const snapshot = await store.snapshot()
    const link = snapshot.feishu.link
    const publicAccount = publicLink(link)
    const refreshExpired = link ? isRefreshExpired(link) : false
    const expired = Boolean(link) && refreshExpired
    return {
      mode: appMode(),
      appName: feishuConfig.appName,
      configured: appMode() === 'mock' ? true : Boolean(feishuConfig.appId && feishuConfig.appSecret),
      scopes: feishuConfig.scopes,
      scopeDetails: feishuConfig.scopes.map((scope) => ({
        scope,
        label: SCOPE_LABELS[scope] || scope
      })),
      linked: Boolean(link) && !expired,
      hasLink: Boolean(link),
      expired,
      account: publicAccount,
      capabilities: Object.values(FEISHU_FEATURES)
        .filter((item) => item.id !== 'connect')
        .map((item) => ({ ...item })),
      revokePending: snapshot.feishu.revokeQueue.length > 0,
      revokeQueueSize: snapshot.feishu.revokeQueue.length,
      lastAuditAt: snapshot.feishu.audits.at(-1)?.at || null
    }
  }

  async function createAuthorizeUrl({ feature = 'connect', redirectPath = '/feishu', host = '127.0.0.1:8901', proto = 'http' } = {}) {
    const meta = FEISHU_FEATURES[feature]
    if (!meta) {
      throw new ApiError(400, 'INVALID_FEATURE', `未知的飞书功能标识：${feature}`)
    }
    const safeRedirect = sanitizeRedirectPath(redirectPath)
    const state = randomToken(24)
    const codeVerifier = randomToken(32)
    const stateHash = sha256Base64Url(state)
    const createdAt = nowIso()
    const expiresAt = new Date(now().getTime() + feishuConfig.pendingTtlMs).toISOString()
    const mode = appMode()

    await store.mutate((draft) => {
      const pending = draft.feishu.pendingStates
      for (const [key, value] of Object.entries(pending)) {
        if (Date.parse(value.expiresAt) <= now().getTime()) {
          delete pending[key]
        }
      }
      pending[stateHash] = {
        feature,
        redirectPath: safeRedirect,
        codeVerifier,
        createdAt,
        expiresAt,
        mode
      }
      draft.feishu.audits.push(
        auditEntry({ action: 'authorize_started', detail: `发起飞书授权（${meta.label}）`, feature }, createdAt)
      )
      if (draft.feishu.audits.length > 200) {
        draft.feishu.audits.splice(0, draft.feishu.audits.length - 200)
      }
    })

    if (mode === 'mock') {
      return {
        url: `/#/mock-feishu-authorize?state=${encodeURIComponent(state)}`,
        mode,
        feature,
        featureLabel: meta.label,
        expiresAt
      }
    }

    const redirectUri =
      feishuConfig.redirectUri ||
      (config.appBaseUrl ? `${config.appBaseUrl}/api/feishu/callback` : `${proto}://${host}/api/feishu/callback`)
    const url = new URL(feishuConfig.authorizeUrl)
    url.searchParams.set('client_id', feishuConfig.appId)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('redirect_uri', redirectUri)
    url.searchParams.set('scope', feishuConfig.scopes.join(' '))
    url.searchParams.set('state', state)
    url.searchParams.set('code_challenge', sha256Base64Url(codeVerifier))
    url.searchParams.set('code_challenge_method', 'S256')
    return {
      url: url.toString(),
      mode,
      feature,
      featureLabel: meta.label,
      expiresAt
    }
  }

  async function getAuthorizeContext(state) {
    if (!state) {
      return { valid: false }
    }
    const snapshot = await store.snapshot()
    const entry = snapshot.feishu.pendingStates[sha256Base64Url(state)]
    if (!entry || Date.parse(entry.expiresAt) <= now().getTime()) {
      return { valid: false }
    }
    return {
      valid: true,
      appName: feishuConfig.appName,
      scopes: feishuConfig.scopes,
      scopeDetails: feishuConfig.scopes.map((scope) => ({
        scope,
        label: SCOPE_LABELS[scope] || scope
      })),
      feature: entry.feature,
      featureLabel: FEISHU_FEATURES[entry.feature]?.label || entry.feature,
      mode: entry.mode,
      expiresAt: entry.expiresAt
    }
  }

  async function consumeState(state) {
    if (!state) {
      return { entry: null, expired: false }
    }
    const hash = sha256Base64Url(state)
    return store.mutate((draft) => {
      const pending = draft.feishu.pendingStates
      const entry = pending[hash]
      delete pending[hash]
      for (const [key, value] of Object.entries(pending)) {
        if (Date.parse(value.expiresAt) <= now().getTime()) {
          delete pending[key]
        }
      }
      if (!entry) {
        return { entry: null, expired: false }
      }
      return {
        entry,
        expired: Date.parse(entry.expiresAt) <= now().getTime()
      }
    })
  }

  function buildLinkFromToken({ accessToken, refreshToken, scope, expiresIn, refreshExpiresIn, info, mode }) {
    const timestamp = now()
    const expiresAt = new Date(timestamp.getTime() + (Number(expiresIn) || 7200) * 1000).toISOString()
    const refreshExpiresAt = refreshToken
      ? new Date(timestamp.getTime() + (Number(refreshExpiresIn) || 604800) * 1000).toISOString()
      : null
    const scopes = String(scope || '')
      .split(/\s+/)
      .filter(Boolean)
    return {
      openId: info.openId,
      unionId: info.unionId || '',
      userId: info.userId || '',
      name: info.name,
      email: info.email || '',
      avatarUrl: info.avatarUrl || '',
      scopes: scopes.length ? scopes : [...feishuConfig.scopes],
      linkedAt: timestamp.toISOString(),
      expiresAt,
      refreshExpiresAt,
      accessTokenEnc: encryptText(accessToken, tokenKey),
      refreshTokenEnc: refreshToken ? encryptText(refreshToken, tokenKey) : null,
      tokenType: 'Bearer',
      mode,
      status: 'active'
    }
  }

  async function saveLink(link, detail) {
    await store.mutate((draft) => {
      draft.feishu.link = link
      draft.feishu.audits.push(
        auditEntry({ action: 'linked', detail, feature: 'connect', actor: link.name || 'user' }, nowIso())
      )
      if (draft.feishu.audits.length > 200) {
        draft.feishu.audits.splice(0, draft.feishu.audits.length - 200)
      }
    })
  }

  async function handleMockAuthorize({ state, decision } = {}) {
    const { entry, expired } = await consumeState(state)
    if (!entry || expired) {
      await addAudit({ action: 'authorize_failed', detail: '模拟授权 state 无效或已过期', feature: 'connect' })
      return { ok: false, redirectUrl: '/#/feishu?feishu=error&reason=state_invalid' }
    }
    if (decision !== 'approve') {
      await addAudit({
        action: 'authorize_cancelled',
        detail: `用户取消飞书授权（${FEISHU_FEATURES[entry.feature]?.label || entry.feature}）`,
        feature: entry.feature
      })
      return { ok: true, redirectUrl: buildResultRedirect(entry.redirectPath, 'denied') }
    }
    const suffix = randomToken(6).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
    const link = buildLinkFromToken({
      accessToken: `mock_user_access_${randomToken(18)}`,
      refreshToken: `mock_refresh_${randomToken(18)}`,
      scope: feishuConfig.scopes.join(' '),
      expiresIn: 7200,
      refreshExpiresIn: 604800,
      mode: 'mock',
      info: {
        openId: `ou_mock_${suffix || 'demo'}`,
        unionId: `on_mock_${suffix || 'demo'}`,
        userId: `mock_user_${suffix || 'demo'}`,
        name: '张小明',
        email: 'xiaoming@example.com',
        avatarUrl: ''
      }
    })
    await saveLink(link, '飞书模拟授权成功，已绑定账号 张小明')
    return { ok: true, redirectUrl: buildResultRedirect(entry.redirectPath, 'linked') }
  }

  async function exchangeCode(code, codeVerifier) {
    const response = await fetchImpl(feishuConfig.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: feishuConfig.appId,
        client_secret: feishuConfig.appSecret,
        code,
        code_verifier: codeVerifier
      })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.code !== 0 || !payload.access_token) {
      throw new ApiError(
        502,
        'FEISHU_EXCHANGE_FAILED',
        `飞书令牌换取失败：${payload.msg || payload.error_description || payload.error || response.status}`
      )
    }
    return payload
  }

  async function fetchUserInfo(accessToken) {
    const response = await fetchImpl(feishuConfig.userInfoUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` }
    })
    const payload = await response.json().catch(() => ({}))
    const info = payload.data || payload
    if (!response.ok || (payload.code !== undefined && payload.code !== 0) || !info?.open_id) {
      throw new ApiError(
        502,
        'FEISHU_USERINFO_FAILED',
        `获取飞书用户信息失败：${payload.msg || response.status}`
      )
    }
    return {
      openId: info.open_id,
      unionId: info.union_id || '',
      userId: info.user_id || '',
      name: info.name || '飞书用户',
      email: info.email || info.enterprise_email || '',
      avatarUrl: info.avatar_url || info.avatar_thumb || ''
    }
  }

  async function handleCallback({ code, state, error } = {}) {
    const { entry, expired } = await consumeState(state)
    if (!entry || expired) {
      await addAudit({ action: 'authorize_failed', detail: '授权回调 state 无效或已过期', feature: 'connect' })
      return { ok: false, redirectUrl: '/#/feishu?feishu=error&reason=state_invalid' }
    }
    if (error || !code) {
      await addAudit({
        action: 'authorize_cancelled',
        detail: `飞书 OAuth 未完成：${error || 'missing_code'}`,
        feature: entry.feature
      })
      return { ok: true, redirectUrl: buildResultRedirect(entry.redirectPath, 'denied') }
    }
    if (appMode() !== 'live') {
      return { ok: true, redirectUrl: buildResultRedirect(entry.redirectPath, 'error', 'live_not_configured') }
    }
    try {
      const token = await exchangeCode(code, entry.codeVerifier)
      const info = await fetchUserInfo(token.access_token)
      const link = buildLinkFromToken({
        accessToken: token.access_token,
        refreshToken: token.refresh_token || '',
        scope: token.scope || feishuConfig.scopes.join(' '),
        expiresIn: token.expires_in,
        refreshExpiresIn: token.refresh_token_expires_in,
        info,
        mode: 'live'
      })
      await saveLink(link, `飞书 OAuth 授权成功，已绑定账号 ${info.name}`)
      return { ok: true, redirectUrl: buildResultRedirect(entry.redirectPath, 'linked') }
    } catch (err) {
      await addAudit({
        action: 'authorize_failed',
        detail: `飞书授权回调失败：${err.message}`,
        feature: entry.feature
      })
      return { ok: true, redirectUrl: buildResultRedirect(entry.redirectPath, 'error', 'exchange_failed') }
    }
  }

  async function revokeRemoteTokens(link) {
    if (!link) {
      return { revoked: true, failures: [], skipped: true }
    }
    if (appMode() === 'mock') {
      return { revoked: true, failures: [], mode: 'mock' }
    }
    const failures = []
    const basic = Buffer.from(`${feishuConfig.appId}:${feishuConfig.appSecret}`).toString('base64')
    const tokens = []
    for (const [field, hint] of [
      ['refreshTokenEnc', 'refresh_token'],
      ['accessTokenEnc', 'access_token']
    ]) {
      try {
        const token = decryptText(link[field], tokenKey)
        if (token) {
          tokens.push({ token, hint })
        }
      } catch (err) {
        failures.push({ hint, error: err.message })
      }
    }
    for (const item of tokens) {
      try {
        const response = await fetchImpl(feishuConfig.revokeUrl, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basic}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams({ token: item.token, token_type_hint: item.hint }).toString()
        })
        if (!response.ok) {
          failures.push({ hint: item.hint, error: `HTTP ${response.status}` })
        }
      } catch (err) {
        failures.push({ hint: item.hint, error: err.message })
      }
    }
    return { revoked: failures.length === 0, failures, mode: 'live' }
  }

  async function unlink({ reason = 'user_requested' } = {}) {
    const snapshotBefore = await store.snapshot()
    if (!snapshotBefore.feishu.link) {
      await store.mutate((draft) => {
        draft.feishu.audits.push(
          auditEntry({ action: 'unlink_noop', detail: '取消链接请求：当前未链接飞书账号', feature: 'connect' }, nowIso())
        )
      })
      return { linked: false, alreadyUnlinked: true, revoked: true, revokePending: false }
    }
    const linkBefore = snapshotBefore.feishu.link
    await store.mutate((draft) => {
      draft.feishu.audits.push(
        auditEntry(
          { action: 'unlink_requested', detail: `发起取消链接（${reason}）`, feature: 'connect', actor: linkBefore.name },
          nowIso()
        )
      )
    })
    const revokeResult = await revokeRemoteTokens(linkBefore)
    const result = await store.mutate((draft) => {
      if (!draft.feishu.link || draft.feishu.link.openId !== linkBefore.openId) {
        return { linked: Boolean(draft.feishu.link), alreadyUnlinked: true, revoked: true, revokePending: false }
      }
      draft.feishu.link = null
      let revokePending = false
      if (!revokeResult.revoked) {
        revokePending = true
        draft.feishu.revokeQueue.push({
          id: `revoke_${Date.now().toString(36)}_${randomToken(4)}`,
          openId: linkBefore.openId,
          accessTokenEnc: linkBefore.accessTokenEnc,
          refreshTokenEnc: linkBefore.refreshTokenEnc,
          queuedAt: nowIso(),
          attempts: 0,
          lastError: revokeResult.failures.map((item) => `${item.hint}:${item.error}`).join('; ')
        })
      }
      draft.feishu.audits.push(
        auditEntry({ action: 'unlinked', detail: '已取消飞书链接，本地授权信息已清除', feature: 'connect' }, nowIso())
      )
      if (!revokeResult.revoked) {
        draft.feishu.audits.push(
          auditEntry(
            {
              action: 'revoke_failed',
              detail: `飞书侧令牌撤销失败，已加入补偿队列：${revokeResult.failures.map((item) => item.hint).join(', ')}`,
              feature: 'connect'
            },
            nowIso()
          )
        )
      }
      return { linked: false, alreadyUnlinked: false, revoked: revokeResult.revoked, revokePending, unlinkedAt: nowIso() }
    })
    return result
  }

  async function processRevokeQueue() {
    const snapshot = await store.snapshot()
    const queue = snapshot.feishu.revokeQueue
    if (!queue.length) {
      return { processed: 0, remaining: 0 }
    }
    if (appMode() === 'mock') {
      await store.mutate((draft) => {
        draft.feishu.revokeQueue = []
        draft.feishu.audits.push(
          auditEntry({ action: 'revoke_retry_success', detail: '演示模式：已清理待撤销队列', feature: 'connect' }, nowIso())
        )
      })
      return { processed: queue.length, remaining: 0 }
    }
    const remaining = []
    let processed = 0
    for (const item of queue) {
      const result = await revokeRemoteTokens(item)
      if (result.revoked) {
        processed += 1
      } else {
        remaining.push({
          ...item,
          attempts: (item.attempts || 0) + 1,
          lastError: result.failures.map((failure) => `${failure.hint}:${failure.error}`).join('; ')
        })
      }
    }
    await store.mutate((draft) => {
      draft.feishu.revokeQueue = remaining
      if (processed > 0) {
        draft.feishu.audits.push(
          auditEntry(
            { action: 'revoke_retry_success', detail: `补偿撤销成功 ${processed} 条`, feature: 'connect' },
            nowIso()
          )
        )
      }
    })
    return { processed, remaining: remaining.length }
  }

  /* ------------------------------ 令牌与能力调用 ------------------------------ */

  function mapFeishuError(payload, context) {
    const code = Number(payload?.code)
    if (code === 99991679 || code === 99991672) {
      return new ApiError(
        403,
        'FEISHU_SCOPE_MISSING',
        `飞书缺少必需权限，请在开发者后台开通对应 scope 后重新授权：${payload?.msg || code}`
      )
    }
    if ([99991663, 99991661, 99991668].includes(code)) {
      return new ApiError(401, 'FEISHU_TOKEN_EXPIRED', AUTH_EXPIRED_MESSAGE, { reason: 'feishu_invalid_token' })
    }
    return new ApiError(502, 'FEISHU_API_ERROR', `飞书接口调用失败（${context}）：${payload?.msg || code || 'unknown'}`)
  }

  async function getTenantToken() {
    if (appMode() === 'mock') {
      return 'mock_tenant_token'
    }
    if (tenantTokenCache && tenantTokenCache.expiresAt > now().getTime()) {
      return tenantTokenCache.token
    }
    const response = await fetchImpl(feishuConfig.tenantTokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ app_id: feishuConfig.appId, app_secret: feishuConfig.appSecret })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.code !== 0 || !payload.tenant_access_token) {
      throw new ApiError(
        502,
        'FEISHU_TENANT_FAILED',
        `获取飞书应用令牌失败：${payload.msg || response.status}`
      )
    }
    tenantTokenCache = {
      token: payload.tenant_access_token,
      expiresAt: now().getTime() + (Number(payload.expire) || 7200) * 1000 - 120 * 1000
    }
    return tenantTokenCache.token
  }

  async function ensureUserAccessToken(link, feature) {
    if (appMode() === 'mock') {
      return 'mock_user_access_token'
    }
    if (!isAccessExpired(link)) {
      const token = decryptText(link.accessTokenEnc, tokenKey)
      if (token) {
        return token
      }
    }
    const refreshToken = link.refreshTokenEnc ? decryptText(link.refreshTokenEnc, tokenKey) : null
    if (!refreshToken || isRefreshExpired(link)) {
      throw new ApiError(401, 'FEISHU_TOKEN_EXPIRED', AUTH_EXPIRED_MESSAGE, { feature })
    }
    const response = await fetchImpl(feishuConfig.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: feishuConfig.appId,
        client_secret: feishuConfig.appSecret,
        refresh_token: refreshToken
      })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.code !== 0 || !payload.access_token) {
      throw new ApiError(401, 'FEISHU_TOKEN_EXPIRED', AUTH_EXPIRED_MESSAGE, { feature })
    }
    const refreshedAt = now()
    const updated = {
      expiresAt: new Date(refreshedAt.getTime() + (Number(payload.expires_in) || 7200) * 1000).toISOString(),
      accessTokenEnc: encryptText(payload.access_token, tokenKey),
      refreshTokenEnc: payload.refresh_token
        ? encryptText(payload.refresh_token, tokenKey)
        : link.refreshTokenEnc,
      refreshExpiresAt: payload.refresh_token_expires_in
        ? new Date(refreshedAt.getTime() + Number(payload.refresh_token_expires_in) * 1000).toISOString()
        : link.refreshExpiresAt,
      scopes: payload.scope ? String(payload.scope).split(/\s+/).filter(Boolean) : link.scopes
    }
    await store.mutate((draft) => {
      if (draft.feishu.link && draft.feishu.link.openId === link.openId) {
        draft.feishu.link = { ...draft.feishu.link, ...updated }
      }
    })
    return payload.access_token
  }

  async function sendMessage({ receiveId, card }) {
    if (appMode() === 'mock') {
      return { messageId: `mock_msg_${randomToken(6)}` }
    }
    const tenantToken = await getTenantToken()
    const target = feishuConfig.notifyOpenId || receiveId
    if (!target) {
      throw new ApiError(400, 'FEISHU_RECEIVER_MISSING', '缺少飞书接收人 open_id，请重新授权或配置 FEISHU_NOTIFY_OPEN_ID')
    }
    const url = new URL(feishuConfig.messageUrl)
    url.searchParams.set('receive_id_type', 'open_id')
    const response = await fetchImpl(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tenantToken}`,
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify({
        receive_id: target,
        msg_type: 'interactive',
        content: JSON.stringify(card),
        uuid: randomToken(12)
      })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.code !== 0) {
      throw mapFeishuError(payload, 'im/v1/messages')
    }
    return { messageId: payload.data?.message_id || '' }
  }

  async function createApprovalInstance({ link, draft }) {
    const tenantToken = await getTenantToken()
    const response = await fetchImpl(feishuConfig.approvalUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tenantToken}`,
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify({
        approval_code: feishuConfig.approvalCode,
        open_id: link.openId,
        form: JSON.stringify([
          { id: 'draft_title', type: 'input', value: draft.title },
          { id: 'draft_digest', type: 'input', value: draft.digest || '' },
          { id: 'draft_id', type: 'input', value: draft.id }
        ])
      })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.code !== 0) {
      throw mapFeishuError(payload, 'approval/v4/instances')
    }
    return { instanceId: payload.data?.instance_code || payload.data?.instance_id || '' }
  }

  async function syncBitableRecord({ accessToken, draft }) {
    if (!feishuConfig.bitableAppToken || !feishuConfig.bitableTableId) {
      throw new ApiError(
        400,
        'FEISHU_CONFIG_MISSING',
        '未配置 FEISHU_BITABLE_APP_TOKEN / FEISHU_BITABLE_TABLE_ID，无法同步多维表格'
      )
    }
    const url = `${feishuConfig.bitableBaseUrl}/${encodeURIComponent(
      feishuConfig.bitableAppToken
    )}/tables/${encodeURIComponent(feishuConfig.bitableTableId)}/records`
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify({
        fields: {
          标题: draft.title,
          摘要: draft.digest || '',
          状态: draft.status,
          草稿ID: draft.id,
          同步时间: nowIso()
        }
      })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.code !== 0) {
      throw mapFeishuError(payload, 'bitable/v1/records')
    }
    return { recordId: payload.data?.record?.record_id || '' }
  }

  async function performAction({ feature, draftId = null, payload = {} } = {}) {
    const meta = FEISHU_FEATURES[feature]
    if (!meta || feature === 'connect') {
      throw new ApiError(400, 'INVALID_FEATURE', `未知的飞书功能标识：${feature}`)
    }
    const snapshot = await store.snapshot()
    const link = snapshot.feishu.link
    if (!link) {
      await addAudit({
        action: 'auth_required',
        detail: `未授权访问飞书功能「${meta.label}」，已拦截并提示授权`,
        feature
      })
      throw new ApiError(409, 'FEISHU_AUTH_REQUIRED', AUTH_REQUIRED_MESSAGE, {
        feature,
        featureLabel: meta.label
      })
    }
    if (isRefreshExpired(link)) {
      await addAudit({
        action: 'auth_expired',
        detail: `飞书授权已过期，拦截功能「${meta.label}」`,
        feature
      })
      throw new ApiError(401, 'FEISHU_TOKEN_EXPIRED', AUTH_EXPIRED_MESSAGE, { feature, featureLabel: meta.label })
    }

    let draft = null
    if (draftId) {
      draft = snapshot.drafts.find((item) => item.id === draftId) || null
      if (!draft) {
        throw new ApiError(404, 'DRAFT_NOT_FOUND', '找不到指定草稿，请刷新后重试')
      }
    }
    if ((feature === 'draft_review' || feature === 'bitable_sync') && !draft) {
      throw new ApiError(400, 'DRAFT_REQUIRED', '请先选择一篇草稿再执行该飞书操作')
    }

    let result
    if (appMode() === 'mock') {
      const actionId = `mock_${feature}_${randomToken(5)}`
      if (feature === 'draft_review') {
        const instanceId = `mock_ap_${randomToken(5)}`
        result = {
          externalId: instanceId,
          detail: `已向 ${link.name} 发送草稿审核卡片（演示模式），请到飞书审批确认后再到公众号后台发表`,
          draftPatch: {
            status: 'review_sent',
            feishuReview: { status: 'pending', channel: 'mock', sentAt: nowIso(), instanceId }
          }
        }
      } else if (feature === 'test_notify') {
        result = { externalId: actionId, detail: `已向 ${link.name} 发送测试通知（演示模式）` }
      } else {
        result = {
          externalId: `mock_rec_${randomToken(5)}`,
          detail: `已将《${draft.title}》同步到飞书多维表格（演示模式）`
        }
      }
    } else {
      const accessToken = await ensureUserAccessToken(link, feature)
      if (feature === 'draft_review') {
        if (feishuConfig.approvalCode) {
          const { instanceId } = await createApprovalInstance({ link, draft })
          result = {
            externalId: instanceId,
            detail: `已向 ${link.name} 发起飞书审批，等待人工审核`,
            draftPatch: { status: 'review_sent', feishuReview: { status: 'pending', channel: 'approval', sentAt: nowIso(), instanceId } }
          }
        } else {
          const { messageId } = await sendMessage({ receiveId: link.openId, card: reviewCard(draft) })
          result = {
            externalId: messageId,
            detail: `已向 ${link.name} 发送飞书审核卡片，等待人工审核`,
            draftPatch: { status: 'review_sent', feishuReview: { status: 'pending', channel: 'message', sentAt: nowIso(), instanceId: messageId } }
          }
        }
      } else if (feature === 'test_notify') {
        const { messageId } = await sendMessage({ receiveId: link.openId, card: testCard(link, nowIso()) })
        result = { externalId: messageId, detail: `已向 ${link.name} 发送飞书测试通知` }
      } else {
        const { recordId } = await syncBitableRecord({ accessToken, draft })
        result = { externalId: recordId, detail: `已将《${draft.title}》同步到飞书多维表格` }
      }
    }

    const actionRecord = {
      id: `act_${Date.now().toString(36)}_${randomToken(4)}`,
      feature,
      featureLabel: meta.label,
      draftId: draft?.id || null,
      status: 'sent',
      mode: appMode(),
      detail: result.detail,
      externalId: result.externalId || '',
      createdAt: nowIso(),
      createdBy: link.name
    }
    await store.mutate((state) => {
      if (result.draftPatch && draft) {
        const target = state.drafts.find((item) => item.id === draft.id)
        if (target) {
          target.status = result.draftPatch.status
          target.feishuReview = result.draftPatch.feishuReview
          target.updatedAt = nowIso()
        }
      }
      state.feishu.actions.push(actionRecord)
      if (state.feishu.actions.length > 100) {
        state.feishu.actions.splice(0, state.feishu.actions.length - 100)
      }
      state.feishu.audits.push(
        auditEntry(
          {
            action: 'action_sent',
            detail: `${meta.label}：${result.detail}`,
            feature,
            actor: link.name
          },
          nowIso()
        )
      )
      if (state.feishu.audits.length > 200) {
        state.feishu.audits.splice(0, state.feishu.audits.length - 200)
      }
    })
    return { ...actionRecord, featureDescription: meta.description, payloadSummary: payload ? Object.keys(payload) : [] }
  }

  async function listAudits(limit = 50) {
    const snapshot = await store.snapshot()
    return snapshot.feishu.audits.slice(-limit).reverse()
  }

  async function listActions(limit = 20) {
    const snapshot = await store.snapshot()
    return snapshot.feishu.actions.slice(-limit).reverse()
  }

  return {
    getStatus,
    createAuthorizeUrl,
    getAuthorizeContext,
    handleMockAuthorize,
    handleCallback,
    unlink,
    processRevokeQueue,
    performAction,
    listAudits,
    listActions
  }
}
