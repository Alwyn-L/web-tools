import { maskId, sha256Base64Url } from './store.js'
import { ApiError } from './errors.js'

/**
 * 微信公众号草稿箱能力：只推草稿，不自动群发。
 * 群发每日 1 次且认证号才具备权限，因此最终发表由人工在公众号后台确认。
 */

export function mapWechatError(errcode, errmsg, actionLabel = '调用接口') {
  const code = Number(errcode)
  const msg = String(errmsg || '')
  if (code === 40164 || code === 61004) {
    return new ApiError(
      502,
      'WECHAT_IP_WHITELIST',
      `公众号 IP 白名单未配置（错误码 ${code}）：请将服务器公网 IP 加入公众平台 → 设置与开发 → 基本配置 → IP 白名单后重试`
    )
  }
  if (code === 48001) {
    return new ApiError(
      403,
      'WECHAT_PERMISSION_DENIED',
      '当前公众号没有草稿箱/发布接口权限（错误码 48001）：个人未认证订阅号不支持该接口，请升级为认证公众号，或改为人工复制到公众号后台发布'
    )
  }
  if (code === 40001 || code === 42001) {
    return new ApiError(502, 'WECHAT_TOKEN_INVALID', `公众号 access_token 无效或已过期（错误码 ${code}）：${msg}`)
  }
  if (code === 40013) {
    return new ApiError(400, 'WECHAT_APPID_INVALID', `公众号 AppID 无效（错误码 40013）：${msg}`)
  }
  if (code === 40007) {
    return new ApiError(502, 'WECHAT_MEDIA_INVALID', `公众号素材 media_id 无效（错误码 40007）：${msg}`)
  }
  if (code === 45009) {
    return new ApiError(429, 'WECHAT_RATE_LIMITED', `公众号接口调用超过频率限制（错误码 45009）：${msg}`)
  }
  return new ApiError(502, 'WECHAT_API_ERROR', `公众号${actionLabel}失败（错误码 ${code || 'unknown'}）：${msg || '未知错误'}`)
}

export function createWechatService({ config, fetchImpl = fetch, now = () => new Date() }) {
  const wechatConfig = config.wechat
  let tokenCache = null

  function mode() {
    return config.modes?.wechat || 'mock'
  }

  function configured() {
    return Boolean(wechatConfig.appId && wechatConfig.appSecret)
  }

  function cacheAccessToken(payload) {
    const expiresIn = Number(payload.expires_in) || 7200
    tokenCache = {
      token: payload.access_token,
      expiresAt: now().getTime() + Math.max(60, expiresIn - 300) * 1000
    }
    return tokenCache.token
  }

  async function fetchAccessToken(force = false) {
    if (!force && tokenCache && tokenCache.expiresAt > now().getTime()) {
      return tokenCache.token
    }
    const url = new URL(`${wechatConfig.apiBase}/cgi-bin/token`)
    url.searchParams.set('grant_type', 'client_credential')
    url.searchParams.set('appid', wechatConfig.appId)
    url.searchParams.set('secret', wechatConfig.appSecret)
    let response
    try {
      response = await fetchImpl(url.toString())
    } catch (err) {
      throw new ApiError(502, 'WECHAT_NETWORK', `无法连接微信接口：${err.message}`)
    }
    const payload = await response.json().catch(() => ({}))
    if (payload.errcode) {
      throw mapWechatError(payload.errcode, payload.errmsg, '获取 access_token')
    }
    if (!payload.access_token) {
      throw new ApiError(502, 'WECHAT_TOKEN_FAILED', '微信接口未返回 access_token')
    }
    return cacheAccessToken(payload)
  }

  async function uploadCover(accessToken) {
    if (!wechatConfig.coverUrl) {
      throw new ApiError(
        400,
        'WECHAT_COVER_MISSING',
        '实时推送需要配置 WECHAT_COVER_URL（jpg/png 公网图片地址或接入文生图服务）；站内 SVG 封面仅用于预览'
      )
    }
    let imageResponse
    try {
      imageResponse = await fetchImpl(wechatConfig.coverUrl)
    } catch (err) {
      throw new ApiError(502, 'WECHAT_COVER_FETCH_FAILED', `下载封面图片失败：${err.message}`)
    }
    if (!imageResponse.ok) {
      throw new ApiError(502, 'WECHAT_COVER_FETCH_FAILED', `下载封面图片失败：HTTP ${imageResponse.status}`)
    }
    const contentType = imageResponse.headers?.get?.('content-type') || 'image/png'
    if (!/image\/(png|jpeg|jpg)/i.test(contentType)) {
      throw new ApiError(400, 'WECHAT_COVER_TYPE_INVALID', '微信封面素材仅支持 jpg/png 图片')
    }
    const buffer = await imageResponse.arrayBuffer()
    const form = new FormData()
    const ext = /jpeg|jpg/i.test(contentType) ? 'jpg' : 'png'
    form.append('media', new Blob([buffer], { type: contentType }), `cover.${ext}`)
    const url = new URL(`${wechatConfig.apiBase}/cgi-bin/material/add_material`)
    url.searchParams.set('access_token', accessToken)
    url.searchParams.set('type', 'image')
    let response
    try {
      response = await fetchImpl(url.toString(), { method: 'POST', body: form })
    } catch (err) {
      throw new ApiError(502, 'WECHAT_NETWORK', `上传封面素材失败：${err.message}`)
    }
    const payload = await response.json().catch(() => ({}))
    if (payload.errcode) {
      throw mapWechatError(payload.errcode, payload.errmsg, '上传封面素材')
    }
    if (!payload.media_id) {
      throw new ApiError(502, 'WECHAT_MATERIAL_FAILED', '上传封面素材未返回 media_id')
    }
    return payload.media_id
  }

  async function callAddDraft(accessToken, draft, thumbMediaId) {
    const url = new URL(`${wechatConfig.apiBase}/cgi-bin/draft/add`)
    url.searchParams.set('access_token', accessToken)
    const body = {
      articles: [
        {
          title: draft.title,
          author: wechatConfig.author,
          digest: draft.digest || '',
          content: draft.contentHtml,
          content_source_url: '',
          thumb_media_id: thumbMediaId,
          need_open_comment: 0,
          only_fans_can_comment: 0
        }
      ]
    }
    let response
    try {
      response = await fetchImpl(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body)
      })
    } catch (err) {
      throw new ApiError(502, 'WECHAT_NETWORK', `新建公众号草稿失败：${err.message}`)
    }
    return response.json().catch(() => ({}))
  }

  async function pushDraft(draft) {
    const pushedAt = now().toISOString()
    if (mode() === 'mock') {
      return {
        mode: 'mock',
        mediaId: `mock_media_${sha256Base64Url(`${draft.id}:${draft.title}`).slice(0, 16)}`,
        thumbMediaId: `mock_thumb_${sha256Base64Url(`${draft.coverSvg || draft.id}`).slice(0, 12)}`,
        pushedAt,
        warning: '当前为演示模式（未配置公众号 AppID/AppSecret），草稿仅保存在本地，不会真正写入公众号草稿箱。'
      }
    }
    if (!configured()) {
      throw new ApiError(400, 'WECHAT_NOT_CONFIGURED', '未配置 WECHAT_APP_ID / WECHAT_APP_SECRET，无法推送公众号草稿箱')
    }
    let accessToken = await fetchAccessToken(false)
    const thumbMediaId = await uploadCover(accessToken)
    let payload = await callAddDraft(accessToken, draft, thumbMediaId)
    if (payload.errcode === 40001 || payload.errcode === 42001) {
      // access_token 被提前失效时刷新一次并重试，避免人工介入
      accessToken = await fetchAccessToken(true)
      payload = await callAddDraft(accessToken, draft, thumbMediaId)
    }
    if (payload.errcode) {
      throw mapWechatError(payload.errcode, payload.errmsg, '新建草稿')
    }
    if (!payload.media_id) {
      throw new ApiError(502, 'WECHAT_DRAFT_FAILED', '新建公众号草稿未返回 media_id')
    }
    return {
      mode: 'live',
      mediaId: payload.media_id,
      thumbMediaId,
      pushedAt,
      warning: '草稿已写入公众号草稿箱；请到公众号后台人工审核后手动发表（群发每日仅 1 次）。'
    }
  }

  function getStatus() {
    return {
      mode: mode(),
      configured: configured(),
      author: wechatConfig.author,
      coverConfigured: Boolean(wechatConfig.coverUrl),
      appIdMasked: wechatConfig.appId ? maskId(wechatConfig.appId, 6, 4) : '',
      notes: [
        '个人未认证订阅号无草稿箱/发布权限（48001），需认证公众号',
        '认证公众号群发每日仅 1 次，本项目只写草稿，不自动群发',
        '公网 IP 需加入公众号 IP 白名单，否则获取 access_token 报 40164'
      ]
    }
  }

  return {
    pushDraft,
    getStatus
  }
}
