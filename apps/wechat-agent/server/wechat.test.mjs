import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveConfig } from './config.js'
import { createWechatService, mapWechatError } from './wechat.js'

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const sampleDraft = {
  id: 'draft_1',
  title: '测试标题：5 个免费 AI 工具',
  digest: '测试摘要',
  contentHtml: '<section><h1>测试标题</h1></section>'
}

test('公众号错误码映射为可执行的中文提示', () => {
  const ipError = mapWechatError(40164, 'invalid ip')
  assert.equal(ipError.code, 'WECHAT_IP_WHITELIST')
  assert.ok(ipError.message.includes('IP 白名单'))
  assert.equal(mapWechatError(61004, 'ip not registered').code, 'WECHAT_IP_WHITELIST')

  const permission = mapWechatError(48001, 'api unauthorized')
  assert.equal(permission.code, 'WECHAT_PERMISSION_DENIED')
  assert.equal(permission.statusCode, 403)
  assert.ok(permission.message.includes('48001'))

  assert.equal(mapWechatError(40001, 'invalid credential').code, 'WECHAT_TOKEN_INVALID')
  assert.equal(mapWechatError(42001, 'access_token expired').code, 'WECHAT_TOKEN_INVALID')
  assert.equal(mapWechatError(99999, 'other').code, 'WECHAT_API_ERROR')
})

test('演示模式推送草稿返回稳定的 mock media_id 与提示', async () => {
  const config = resolveConfig({ WECHAT_MODE: 'mock', NODE_ENV: 'test' })
  const service = createWechatService({ config, fetchImpl: async () => { throw new Error('不应发起网络请求') } })
  const first = await service.pushDraft(sampleDraft)
  const second = await service.pushDraft(sampleDraft)
  assert.equal(first.mode, 'mock')
  assert.match(first.mediaId, /^mock_media_/)
  assert.equal(first.mediaId, second.mediaId)
  assert.ok(first.warning.includes('演示模式'))
  assert.equal(service.getStatus().mode, 'mock')
})

test('实时模式：获取 token → 上传封面 → 新建草稿', async () => {
  const calls = []
  const config = resolveConfig({
    WECHAT_MODE: 'live',
    WECHAT_APP_ID: 'wx_app_123456',
    WECHAT_APP_SECRET: 'wx_secret',
    WECHAT_COVER_URL: 'https://cdn.example.com/cover.png',
    NODE_ENV: 'test'
  })
  const fakeFetch = async (url, options = {}) => {
    const text = String(url)
    calls.push({ url: text, method: options.method || 'GET' })
    if (text.includes('/cgi-bin/token')) {
      return jsonResponse({ access_token: 'wx-token-1', expires_in: 7200 })
    }
    if (text === 'https://cdn.example.com/cover.png') {
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { 'content-type': 'image/png' }
      })
    }
    if (text.includes('/cgi-bin/material/add_material')) {
      assert.ok(text.includes('type=image'))
      assert.ok(options.body instanceof FormData)
      return jsonResponse({ media_id: 'thumb_media_1' })
    }
    if (text.includes('/cgi-bin/draft/add')) {
      const body = JSON.parse(options.body)
      assert.equal(body.articles[0].title, sampleDraft.title)
      assert.equal(body.articles[0].thumb_media_id, 'thumb_media_1')
      assert.equal(body.articles[0].content, sampleDraft.contentHtml)
      return jsonResponse({ media_id: 'wechat_draft_1' })
    }
    return jsonResponse({ errcode: 404, errmsg: 'unexpected' }, 404)
  }
  const service = createWechatService({ config, fetchImpl: fakeFetch })
  const result = await service.pushDraft(sampleDraft)
  assert.equal(result.mode, 'live')
  assert.equal(result.mediaId, 'wechat_draft_1')
  assert.equal(result.thumbMediaId, 'thumb_media_1')
  assert.equal(calls.length, 4)
})

test('实时模式：access_token 失效时自动刷新并重试一次', async () => {
  let tokenCalls = 0
  let draftCalls = 0
  const config = resolveConfig({
    WECHAT_MODE: 'live',
    WECHAT_APP_ID: 'wx_app_123456',
    WECHAT_APP_SECRET: 'wx_secret',
    WECHAT_COVER_URL: 'https://cdn.example.com/cover.png',
    NODE_ENV: 'test'
  })
  const fakeFetch = async (url) => {
    const text = String(url)
    if (text.includes('/cgi-bin/token')) {
      tokenCalls += 1
      return jsonResponse({ access_token: `wx-token-${tokenCalls}`, expires_in: 7200 })
    }
    if (text === 'https://cdn.example.com/cover.png') {
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'image/png' }
      })
    }
    if (text.includes('/material/add_material')) {
      return jsonResponse({ media_id: 'thumb_media_1' })
    }
    if (text.includes('/draft/add')) {
      draftCalls += 1
      if (draftCalls === 1) {
        return jsonResponse({ errcode: 42001, errmsg: 'access_token expired' })
      }
      return jsonResponse({ media_id: 'wechat_draft_2' })
    }
    return jsonResponse({}, 404)
  }
  const service = createWechatService({ config, fetchImpl: fakeFetch })
  const result = await service.pushDraft(sampleDraft)
  assert.equal(result.mediaId, 'wechat_draft_2')
  assert.equal(tokenCalls, 2)
  assert.equal(draftCalls, 2)
})

test('实时模式：IP 白名单与接口权限错误直接暴露业务错误码', async () => {
  const baseEnv = {
    WECHAT_MODE: 'live',
    WECHAT_APP_ID: 'wx_app_123456',
    WECHAT_APP_SECRET: 'wx_secret',
    NODE_ENV: 'test'
  }
  const ipService = createWechatService({
    config: resolveConfig(baseEnv),
    fetchImpl: async () => jsonResponse({ errcode: 40164, errmsg: 'invalid ip 1.2.3.4' })
  })
  await assert.rejects(
    () => ipService.pushDraft(sampleDraft),
    (err) => err.code === 'WECHAT_IP_WHITELIST' && err.message.includes('IP 白名单')
  )

  const permissionService = createWechatService({
    config: resolveConfig({ ...baseEnv, WECHAT_COVER_URL: 'https://cdn.example.com/cover.png' }),
    fetchImpl: async (url) => {
      const text = String(url)
      if (text.includes('/cgi-bin/token')) {
        return jsonResponse({ access_token: 'wx-token', expires_in: 7200 })
      }
      if (text.includes('cover.png')) {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'content-type': 'image/png' }
        })
      }
      if (text.includes('/material/add_material')) {
        return jsonResponse({ media_id: 'thumb_1' })
      }
      return jsonResponse({ errcode: 48001, errmsg: 'api unauthorized' })
    }
  })
  await assert.rejects(
    () => permissionService.pushDraft(sampleDraft),
    (err) => err.code === 'WECHAT_PERMISSION_DENIED' && err.message.includes('48001')
  )
})
