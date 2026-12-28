import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from './api.js'
import { resolveConfig } from './config.js'
import { AUTH_REQUIRED_MESSAGE, createFeishuService } from './feishu.js'
import { JsonFileStore } from './store.js'

async function tempStoreFile(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wechat-agent-feishu-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return path.join(dir, 'store.json')
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

function extractState(authorizeUrl) {
  const query = authorizeUrl.split('?')[1] || ''
  return new URLSearchParams(query).get('state')
}

test('未授权调用飞书能力返回 409 FEISHU_AUTH_REQUIRED 与指定提示文案', async (t) => {
  const dataFile = await tempStoreFile(t)
  const app = await createApp({
    env: { FEISHU_MODE: 'mock', NODE_ENV: 'test', AGENT_SCHEDULER: '0' },
    dataFile,
    startScheduler: false
  })
  const { feishu } = app.services
  await assert.rejects(
    () => feishu.performAction({ feature: 'test_notify' }),
    (err) =>
      err.statusCode === 409 &&
      err.code === 'FEISHU_AUTH_REQUIRED' &&
      err.message === AUTH_REQUIRED_MESSAGE &&
      err.extra.feature === 'test_notify'
  )
  const audits = await feishu.listAudits()
  assert.ok(audits.some((item) => item.action === 'auth_required'))
})

test('模拟授权：state 单次消费、过期失效、绑定后加密保存令牌', async (t) => {
  const dataFile = await tempStoreFile(t)
  const app = await createApp({
    env: { FEISHU_MODE: 'mock', NODE_ENV: 'test', AGENT_SCHEDULER: '0' },
    dataFile,
    startScheduler: false
  })
  const { feishu, store } = app.services

  const auth = await feishu.createAuthorizeUrl({ feature: 'draft_review', redirectPath: '/drafts' })
  assert.equal(auth.mode, 'mock')
  assert.ok(auth.url.startsWith('/#/mock-feishu-authorize?state='))
  const state = extractState(auth.url)
  const context = await feishu.getAuthorizeContext(state)
  assert.equal(context.valid, true)
  assert.equal(context.feature, 'draft_review')
  assert.ok(context.scopes.includes('offline_access'))

  const approved = await feishu.handleMockAuthorize({ state, decision: 'approve' })
  assert.equal(approved.ok, true)
  assert.equal(approved.redirectUrl, '/#/drafts?feishu=linked')

  const status = await feishu.getStatus()
  assert.equal(status.linked, true)
  assert.equal(status.account.name, '张小明')
  assert.equal(status.account.tokenStatus, 'active')
  assert.ok(status.account.openIdMasked.includes('***'))
  assert.equal(status.account.openId, undefined)
  assert.equal(status.account.accessTokenEnc, undefined)

  const rawFile = await fs.readFile(dataFile, 'utf8')
  assert.equal(rawFile.includes('mock_user_access_'), false)
  assert.equal(rawFile.includes('mock_refresh_'), false)
  const snapshot = await store.snapshot()
  assert.ok(snapshot.feishu.link.accessTokenEnc.startsWith('v1.'))

  const replay = await feishu.handleMockAuthorize({ state, decision: 'approve' })
  assert.equal(replay.ok, false)
  assert.ok(replay.redirectUrl.includes('state_invalid'))

  const expiredAuth = await feishu.createAuthorizeUrl({ feature: 'test_notify', redirectPath: '/feishu' })
  const expiredState = extractState(expiredAuth.url)
  await store.mutate((draft) => {
    for (const entry of Object.values(draft.feishu.pendingStates)) {
      entry.expiresAt = new Date(Date.now() - 1000).toISOString()
    }
  })
  const expiredResult = await feishu.handleMockAuthorize({ state: expiredState, decision: 'approve' })
  assert.equal(expiredResult.ok, false)
  assert.ok(expiredResult.redirectUrl.includes('state_invalid'))
})

test('用户拒绝授权时回到原页面且不建立链接', async (t) => {
  const dataFile = await tempStoreFile(t)
  const app = await createApp({
    env: { FEISHU_MODE: 'mock', NODE_ENV: 'test', AGENT_SCHEDULER: '0' },
    dataFile,
    startScheduler: false
  })
  const { feishu } = app.services
  const auth = await feishu.createAuthorizeUrl({ feature: 'test_notify', redirectPath: '/feishu' })
  const state = extractState(auth.url)
  const denied = await feishu.handleMockAuthorize({ state, decision: 'deny' })
  assert.equal(denied.ok, true)
  assert.equal(denied.redirectUrl, '/#/feishu?feishu=denied')
  assert.equal((await feishu.getStatus()).linked, false)
  assert.equal((await feishu.getStatus()).hasLink, false)
})

test('取消链接：清除本地授权、幂等、审计完整，取消后再次触发需授权', async (t) => {
  const dataFile = await tempStoreFile(t)
  const app = await createApp({
    env: { FEISHU_MODE: 'mock', NODE_ENV: 'test', AGENT_SCHEDULER: '0' },
    dataFile,
    startScheduler: false
  })
  const { feishu } = app.services
  const auth = await feishu.createAuthorizeUrl({ feature: 'test_notify', redirectPath: '/feishu' })
  await feishu.handleMockAuthorize({ state: extractState(auth.url), decision: 'approve' })
  const sent = await feishu.performAction({ feature: 'test_notify' })
  assert.equal(sent.status, 'sent')

  const result = await feishu.unlink({ reason: 'user_requested' })
  assert.equal(result.linked, false)
  assert.equal(result.alreadyUnlinked, false)
  assert.equal(result.revoked, true)
  assert.equal(result.revokePending, false)

  const status = await feishu.getStatus()
  assert.equal(status.linked, false)
  assert.equal(status.hasLink, false)
  assert.equal(status.account, null)
  const rawFile = await fs.readFile(dataFile, 'utf8')
  assert.equal(rawFile.includes('mock_user_access_'), false)
  assert.equal(rawFile.includes('mock_refresh_'), false)

  const again = await feishu.unlink()
  assert.equal(again.alreadyUnlinked, true)
  assert.equal(again.linked, false)

  await assert.rejects(
    () => feishu.performAction({ feature: 'test_notify' }),
    (err) => err.statusCode === 409 && err.code === 'FEISHU_AUTH_REQUIRED' && err.message === AUTH_REQUIRED_MESSAGE
  )
  const actions = (await feishu.listAudits()).map((item) => item.action)
  assert.ok(actions.includes('linked'))
  assert.ok(actions.includes('action_sent'))
  assert.ok(actions.includes('unlink_requested'))
  assert.ok(actions.includes('unlinked'))
  assert.ok(actions.includes('unlink_noop'))
})

test('实时模式：授权 URL 具备 PKCE/state/scope，回调换取令牌并绑定账号', async (t) => {
  const dataFile = await tempStoreFile(t)
  const env = {
    FEISHU_MODE: 'live',
    FEISHU_APP_ID: 'cli_test_app',
    FEISHU_APP_SECRET: 'cli_test_secret',
    FEISHU_REDIRECT_URI: 'https://agent.example.com/api/feishu/callback',
    FEISHU_SCOPES: 'auth:user.id:read offline_access',
    FEISHU_TOKEN_KEY: 'unit-test-key',
    NODE_ENV: 'test'
  }
  const config = resolveConfig(env)
  const store = new JsonFileStore(dataFile)
  await store.init()
  const calls = []
  const fakeFetch = async (url, options = {}) => {
    const text = String(url)
    calls.push({ url: text, options })
    if (text === config.feishu.tokenUrl) {
      const body = JSON.parse(options.body)
      if (body.grant_type === 'authorization_code') {
        assert.equal(body.client_id, 'cli_test_app')
        assert.equal(body.code, 'code_live_1')
        assert.ok(body.code_verifier)
        return jsonResponse({
          code: 0,
          access_token: 'u-live-access-token',
          refresh_token: 'u-live-refresh-token',
          expires_in: 7200,
          refresh_token_expires_in: 604800,
          scope: 'auth:user.id:read offline_access'
        })
      }
      return jsonResponse({ code: 20003, msg: 'unexpected grant' })
    }
    if (text === config.feishu.userInfoUrl) {
      assert.equal(options.headers.Authorization, 'Bearer u-live-access-token')
      return jsonResponse({
        code: 0,
        data: { open_id: 'ou_live_1', union_id: 'on_live_1', user_id: 'uid_1', name: '李雷', email: 'lilei@example.com' }
      })
    }
    if (text === config.feishu.revokeUrl) {
      return new Response('', { status: 200 })
    }
    return jsonResponse({ code: 404, msg: 'unexpected url' }, 404)
  }
  const feishu = createFeishuService({ store, config, fetchImpl: fakeFetch })

  const auth = await feishu.createAuthorizeUrl({
    feature: 'draft_review',
    redirectPath: '/drafts',
    host: '127.0.0.1:8901',
    proto: 'http'
  })
  const authorizeUrl = new URL(auth.url)
  assert.equal(authorizeUrl.origin + authorizeUrl.pathname, config.feishu.authorizeUrl)
  assert.equal(authorizeUrl.searchParams.get('client_id'), 'cli_test_app')
  assert.equal(authorizeUrl.searchParams.get('response_type'), 'code')
  assert.equal(authorizeUrl.searchParams.get('redirect_uri'), 'https://agent.example.com/api/feishu/callback')
  assert.equal(authorizeUrl.searchParams.get('scope'), 'auth:user.id:read offline_access')
  assert.equal(authorizeUrl.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(authorizeUrl.searchParams.get('code_challenge').length, 43)
  const state = authorizeUrl.searchParams.get('state')
  assert.ok(state && state.length > 20)

  const callback = await feishu.handleCallback({ code: 'code_live_1', state })
  assert.equal(callback.ok, true)
  assert.equal(callback.redirectUrl, '/#/drafts?feishu=linked')
  const status = await feishu.getStatus()
  assert.equal(status.mode, 'live')
  assert.equal(status.linked, true)
  assert.equal(status.account.name, '李雷')
  assert.equal(status.account.mode, 'live')
  assert.ok(calls.some((call) => call.url === config.feishu.userInfoUrl))

  const rawFile = await fs.readFile(dataFile, 'utf8')
  assert.equal(rawFile.includes('u-live-access-token'), false)
  assert.equal(rawFile.includes('u-live-refresh-token'), false)
  assert.equal(rawFile.includes('cli_test_secret'), false)

  const unlinkResult = await feishu.unlink()
  assert.equal(unlinkResult.revoked, true)
  const revokeCalls = calls.filter((call) => call.url === config.feishu.revokeUrl)
  assert.equal(revokeCalls.length, 2)
  const hints = revokeCalls.map((call) => new URLSearchParams(call.options.body).get('token_type_hint')).sort()
  assert.deepEqual(hints, ['access_token', 'refresh_token'])
  assert.ok(revokeCalls.every((call) => call.options.headers.Authorization.startsWith('Basic ')))
  assert.equal((await feishu.getStatus()).linked, false)
})

test('实时模式：回调 state 无效时安全重定向到错误提示', async (t) => {
  const dataFile = await tempStoreFile(t)
  const config = resolveConfig({
    FEISHU_MODE: 'live',
    FEISHU_APP_ID: 'cli_test_app',
    FEISHU_APP_SECRET: 'cli_test_secret',
    NODE_ENV: 'test'
  })
  const store = new JsonFileStore(dataFile)
  await store.init()
  const feishu = createFeishuService({
    store,
    config,
    fetchImpl: async () => {
      throw new Error('不应调用外部接口')
    }
  })
  const result = await feishu.handleCallback({ code: 'x', state: 'not-a-real-state' })
  assert.equal(result.ok, false)
  assert.equal(result.redirectUrl, '/#/feishu?feishu=error&reason=state_invalid')
  assert.equal((await feishu.getStatus()).linked, false)
})

test('实时模式：远程撤销失败进入补偿队列并可重试', async (t) => {
  const dataFile = await tempStoreFile(t)
  const env = {
    FEISHU_MODE: 'live',
    FEISHU_APP_ID: 'cli_test_app',
    FEISHU_APP_SECRET: 'cli_test_secret',
    FEISHU_TOKEN_KEY: 'unit-test-key',
    NODE_ENV: 'test'
  }
  const config = resolveConfig(env)
  const store = new JsonFileStore(dataFile)
  await store.init()
  let revokeShouldFail = true
  let exchangeCount = 0
  const fakeFetch = async (url, options = {}) => {
    const text = String(url)
    if (text === config.feishu.tokenUrl) {
      exchangeCount += 1
      return jsonResponse({
        code: 0,
        access_token: `u-access-${exchangeCount}`,
        refresh_token: `u-refresh-${exchangeCount}`,
        expires_in: 7200,
        refresh_token_expires_in: 604800,
        scope: 'auth:user.id:read offline_access'
      })
    }
    if (text === config.feishu.userInfoUrl) {
      return jsonResponse({ code: 0, data: { open_id: 'ou_live_2', name: '韩梅梅' } })
    }
    if (text === config.feishu.revokeUrl) {
      if (revokeShouldFail) {
        throw new Error('network down')
      }
      return new Response('', { status: 200 })
    }
    return jsonResponse({ code: 404 })
  }
  const feishu = createFeishuService({ store, config, fetchImpl: fakeFetch })
  const auth = await feishu.createAuthorizeUrl({ feature: 'test_notify', redirectPath: '/feishu' })
  const state = new URL(auth.url).searchParams.get('state')
  await feishu.handleCallback({ code: 'code_2', state })

  const unlinkResult = await feishu.unlink()
  assert.equal(unlinkResult.linked, false)
  assert.equal(unlinkResult.revoked, false)
  assert.equal(unlinkResult.revokePending, true)
  let status = await feishu.getStatus()
  assert.equal(status.linked, false)
  assert.equal(status.revokePending, true)
  assert.equal(status.revokeQueueSize, 1)
  let audits = await feishu.listAudits()
  assert.ok(audits.some((item) => item.action === 'revoke_failed'))

  revokeShouldFail = false
  const retried = await feishu.processRevokeQueue()
  assert.equal(retried.remaining, 0)
  status = await feishu.getStatus()
  assert.equal(status.revokePending, false)
  audits = await feishu.listAudits()
  assert.ok(audits.some((item) => item.action === 'revoke_retry_success'))
})
