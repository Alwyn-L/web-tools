import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createApp } from './api.js'
import { AUTH_REQUIRED_MESSAGE } from './feishu.js'

async function startTestServer(t, envOverrides = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wechat-agent-api-'))
  const dataFile = path.join(dir, 'store.json')
  const app = await createApp({
    env: {
      FEISHU_MODE: 'mock',
      WECHAT_MODE: 'mock',
      LLM_MODE: 'mock',
      NODE_ENV: 'test',
      AGENT_SCHEDULER: '0',
      ...envOverrides
    },
    dataFile,
    startScheduler: false
  })
  const server = http.createServer((req, res) => app.handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await fs.rm(dir, { recursive: true, force: true })
  })
  async function call(pathname, { method = 'GET', body, headers = {}, redirect = 'follow' } = {}) {
    const init = { method, headers: { ...headers }, redirect }
    if (body !== undefined) {
      if (typeof body === 'string' || body instanceof FormData) {
        init.body = body
      } else {
        init.body = JSON.stringify(body)
        init.headers['content-type'] = init.headers['content-type'] || 'application/json'
      }
    }
    const response = await fetch(`${base}${pathname}`, init)
    let json = null
    const text = await response.text()
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { response, json, text }
  }
  return { base, app, call, dataFile }
}

test('健康检查、总览与基础安全响应', async (t) => {
  const { call } = await startTestServer(t)
  const health = await call('/api/health')
  assert.equal(health.response.status, 200)
  assert.equal(health.json.ok, true)
  assert.equal(health.json.data.status, 'ok')
  assert.equal(health.json.data.modes.feishu, 'mock')
  assert.equal(health.response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(health.response.headers.get('cache-control'), 'no-store')

  const overview = await call('/api/overview')
  assert.equal(overview.response.status, 200)
  assert.equal(overview.json.data.feishu.linked, false)
  assert.equal(overview.json.data.scheduler.scheduleTime, '07:30')
  assert.equal(overview.json.data.stats.draftTotal, 0)
  assert.ok(overview.json.data.scheduler.nextRunAt)

  const missing = await call('/api/not-exists')
  assert.equal(missing.response.status, 404)
  assert.equal(missing.json.error.code, 'NOT_FOUND')

  const wrongMethod = await call('/api/health', { method: 'DELETE' })
  assert.equal(wrongMethod.response.status, 405)
  assert.equal(wrongMethod.json.error.code, 'METHOD_NOT_ALLOWED')
})

test('完整闭环：生成草稿 → 授权拦截 → 模拟授权 → 飞书审核 → 取消链接', async (t) => {
  const { call, dataFile } = await startTestServer(t)

  const runRes = await call('/api/agent/run', { method: 'POST', body: {} })
  assert.equal(runRes.response.status, 200)
  assert.equal(runRes.json.data.run.status, 'success')
  const draft = runRes.json.data.draft
  assert.ok(draft.title.length >= 10)
  assert.equal(draft.titleCandidates.length, 10)
  assert.equal(draft.status, 'pushed')
  assert.match(draft.wechat.mediaId, /^mock_media_/)
  assert.ok(draft.contentHtml.includes(draft.title))
  assert.ok(draft.coverSvg.startsWith('<svg'))
  const stepStatus = Object.fromEntries(runRes.json.data.run.steps.map((step) => [step.id, step.status]))
  assert.equal(stepStatus.collect, 'success')
  assert.equal(stepStatus.write, 'success')
  assert.equal(stepStatus.push, 'success')
  assert.equal(stepStatus.notify, 'skipped')

  const drafts = await call('/api/drafts')
  assert.equal(drafts.json.data.drafts.length, 1)
  const draftDetail = await call(`/api/drafts/${draft.id}`)
  assert.equal(draftDetail.json.data.draft.id, draft.id)

  const duplicatePush = await call(`/api/drafts/${draft.id}/push-wechat`, { method: 'POST', body: {} })
  assert.equal(duplicatePush.response.status, 409)
  assert.equal(duplicatePush.json.error.code, 'DRAFT_ALREADY_PUSHED')

  const blocked = await call('/api/feishu/actions/test_notify', { method: 'POST', body: {} })
  assert.equal(blocked.response.status, 409)
  assert.equal(blocked.json.error.code, 'FEISHU_AUTH_REQUIRED')
  assert.equal(blocked.json.error.message, AUTH_REQUIRED_MESSAGE)
  assert.equal(blocked.json.error.feature, 'test_notify')

  const authUrl = await call('/api/feishu/authorize-url?feature=draft_review&redirectPath=%2Fdrafts')
  assert.equal(authUrl.response.status, 200)
  assert.equal(authUrl.json.data.mode, 'mock')
  assert.ok(authUrl.json.data.url.startsWith('/#/mock-feishu-authorize?state='))
  const state = new URLSearchParams(authUrl.json.data.url.split('?')[1]).get('state')

  const context = await call(`/api/feishu/authorize-context?state=${encodeURIComponent(state)}`)
  assert.equal(context.json.data.valid, true)
  assert.equal(context.json.data.feature, 'draft_review')

  const approve = await call(
    `/api/feishu/mock/authorize?state=${encodeURIComponent(state)}&decision=approve`,
    { redirect: 'manual' }
  )
  assert.equal(approve.response.status, 302)
  assert.equal(approve.response.headers.get('location'), '/#/drafts?feishu=linked')

  const replay = await call(
    `/api/feishu/mock/authorize?state=${encodeURIComponent(state)}&decision=approve`,
    { redirect: 'manual' }
  )
  assert.equal(replay.response.status, 302)
  assert.ok(replay.response.headers.get('location').includes('state_invalid'))

  const linkedStatus = await call('/api/feishu/status')
  assert.equal(linkedStatus.json.data.linked, true)
  assert.equal(linkedStatus.json.data.account.name, '张小明')
  assert.ok(linkedStatus.json.data.account.openIdMasked.includes('***'))

  const auditBefore = await call('/api/feishu/audits')
  assert.ok(auditBefore.json.data.audits.some((item) => item.action === 'linked'))
  assert.ok(auditBefore.json.data.audits.some((item) => item.action === 'auth_required'))

  const notify = await call('/api/feishu/actions/test_notify', { method: 'POST', body: {} })
  assert.equal(notify.response.status, 200)
  assert.equal(notify.json.data.action.status, 'sent')
  assert.equal(notify.json.data.action.feature, 'test_notify')

  const review = await call('/api/feishu/actions/draft_review', {
    method: 'POST',
    body: { draftId: draft.id }
  })
  assert.equal(review.response.status, 200)
  assert.match(review.json.data.action.externalId, /^mock_ap_/)
  const afterReview = await call(`/api/drafts/${draft.id}`)
  assert.equal(afterReview.json.data.draft.status, 'review_sent')
  assert.equal(afterReview.json.data.draft.feishuReview.status, 'pending')

  const bitable = await call('/api/feishu/actions/bitable_sync', {
    method: 'POST',
    body: { draftId: draft.id }
  })
  assert.equal(bitable.response.status, 200)
  assert.match(bitable.json.data.action.externalId, /^mock_rec_/)

  const actions = await call('/api/feishu/audits')
  assert.equal(actions.json.data.actions.length, 3)
  assert.ok(actions.json.data.audits.some((item) => item.action === 'action_sent'))

  const unlink = await call('/api/feishu/unlink', { method: 'POST', body: {} })
  assert.equal(unlink.response.status, 200)
  assert.equal(unlink.json.data.unlink.linked, false)
  assert.equal(unlink.json.data.unlink.revoked, true)
  assert.equal(unlink.json.data.unlink.alreadyUnlinked, false)
  assert.equal(unlink.json.data.status.linked, false)
  assert.equal(unlink.json.data.status.hasLink, false)

  const unlinkAgain = await call('/api/feishu/unlink', { method: 'POST', body: {} })
  assert.equal(unlinkAgain.response.status, 200)
  assert.equal(unlinkAgain.json.data.unlink.alreadyUnlinked, true)

  const blockedAgain = await call('/api/feishu/actions/test_notify', { method: 'POST', body: {} })
  assert.equal(blockedAgain.response.status, 409)
  assert.equal(blockedAgain.json.error.code, 'FEISHU_AUTH_REQUIRED')

  const blockedReview = await call('/api/feishu/actions/draft_review', {
    method: 'POST',
    body: { draftId: draft.id }
  })
  assert.equal(blockedReview.response.status, 409)
  assert.equal(blockedReview.json.error.code, 'FEISHU_AUTH_REQUIRED')

  const rawFile = await fs.readFile(dataFile, 'utf8')
  assert.equal(rawFile.includes('mock_user_access_'), false)
  assert.equal(rawFile.includes('mock_refresh_'), false)

  const topics = await call('/api/topics')
  assert.equal(topics.json.data.topics.length, 10)
  assert.equal(topics.json.data.topics.filter((item) => item.used).length, 1)
  assert.deepEqual(topics.json.data.weights, { hot: 40, practical: 40, emotion: 20 })

  const refreshed = await call('/api/topics/refresh', { method: 'POST', body: {} })
  assert.equal(refreshed.json.data.added, 0)
  assert.equal(refreshed.json.data.total, 10)
})

test('设置读写、参数校验与草稿手动推送/标记发表', async (t) => {
  const { call } = await startTestServer(t)

  const before = await call('/api/settings')
  assert.equal(before.response.status, 200)
  assert.equal(before.json.data.runtime.modes.feishu, 'mock')
  assert.equal(before.json.data.settings.autoPushDraft, true)

  const invalidWeights = await call('/api/settings', {
    method: 'PUT',
    body: { topicWeights: { hot: 50, practical: 30, emotion: 10 } }
  })
  assert.equal(invalidWeights.response.status, 400)
  assert.equal(invalidWeights.json.error.code, 'INVALID_WEIGHTS')

  const invalidSchedule = await call('/api/settings', {
    method: 'PUT',
    body: { scheduleTime: '25:00' }
  })
  assert.equal(invalidSchedule.response.status, 400)
  assert.equal(invalidSchedule.json.error.code, 'INVALID_SCHEDULE')

  const invalidSource = await call('/api/settings', {
    method: 'PUT',
    body: { sources: [{ id: 'x', name: '来源X', url: 'ftp://bad', enabled: true }] }
  })
  assert.equal(invalidSource.response.status, 400)
  assert.equal(invalidSource.json.error.code, 'INVALID_SOURCES')

  const badContentType = await call('/api/settings', {
    method: 'PUT',
    body: '{"scheduleTime":"08:00"}',
    headers: { 'content-type': 'text/plain' }
  })
  assert.equal(badContentType.response.status, 415)
  assert.equal(badContentType.json.error.code, 'UNSUPPORTED_MEDIA_TYPE')

  const badJson = await call('/api/settings', {
    method: 'PUT',
    body: '{not-json',
    headers: { 'content-type': 'application/json' }
  })
  assert.equal(badJson.response.status, 400)
  assert.equal(badJson.json.error.code, 'INVALID_JSON')

  const updated = await call('/api/settings', {
    method: 'PUT',
    body: {
      scheduleTime: '08:15',
      autoPushDraft: false,
      notifyFeishu: true,
      topicWeights: { hot: 50, practical: 30, emotion: 20 }
    }
  })
  assert.equal(updated.response.status, 200)
  assert.equal(updated.json.data.settings.scheduleTime, '08:15')
  assert.equal(updated.json.data.settings.autoPushDraft, false)
  assert.equal(updated.json.data.settings.notifyFeishu, true)
  assert.deepEqual(updated.json.data.settings.topicWeights, { hot: 50, practical: 30, emotion: 20 })

  const run = await call('/api/agent/run', { method: 'POST', body: { topicId: 'topic-practical-tools' } })
  assert.equal(run.response.status, 200)
  assert.equal(run.json.data.run.status, 'success')
  const draft = run.json.data.draft
  assert.equal(draft.status, 'generated')
  assert.equal(draft.topicId, 'topic-practical-tools')
  const steps = Object.fromEntries(run.json.data.run.steps.map((step) => [step.id, step]))
  assert.equal(steps.push.status, 'skipped')
  assert.equal(steps.notify.status, 'skipped')
  assert.ok(steps.notify.detail.includes('飞书未授权'))
  assert.ok(steps.select.detail.includes('5 个免费 AI 工具'))

  const pushed = await call(`/api/drafts/${draft.id}/push-wechat`, { method: 'POST', body: {} })
  assert.equal(pushed.response.status, 200)
  assert.equal(pushed.json.data.draft.status, 'pushed')
  assert.match(pushed.json.data.draft.wechat.mediaId, /^mock_media_/)

  const published = await call(`/api/drafts/${draft.id}/mark-published`, { method: 'POST', body: {} })
  assert.equal(published.response.status, 200)
  assert.equal(published.json.data.draft.status, 'published')
  assert.ok(published.json.data.draft.publishedAt)

  const publishedAgain = await call(`/api/drafts/${draft.id}/mark-published`, { method: 'POST', body: {} })
  assert.equal(publishedAgain.response.status, 200)
  assert.equal(publishedAgain.json.data.draft.publishedAt, published.json.data.draft.publishedAt)

  const pushAfterPublish = await call(`/api/drafts/${draft.id}/push-wechat`, { method: 'POST', body: {} })
  assert.equal(pushAfterPublish.response.status, 409)
  assert.equal(pushAfterPublish.json.error.code, 'DRAFT_ALREADY_PUBLISHED')
})

test('指定不存在的选题或草稿时返回明确错误码', async (t) => {
  const { call } = await startTestServer(t)
  const missingTopic = await call('/api/agent/run', { method: 'POST', body: { topicId: 'nope' } })
  assert.equal(missingTopic.response.status, 200)
  assert.equal(missingTopic.json.data.run.status, 'failed')
  assert.equal(missingTopic.json.data.run.error.includes('指定的选题不存在'), true)
  assert.equal(missingTopic.json.data.draft, null)

  const missingDraft = await call('/api/drafts/draft_missing/push-wechat', { method: 'POST', body: {} })
  assert.equal(missingDraft.response.status, 404)
  assert.equal(missingDraft.json.error.code, 'DRAFT_NOT_FOUND')

  const actionMissingDraft = await call('/api/feishu/actions/test_notify', { method: 'POST', body: {} })
  assert.equal(actionMissingDraft.response.status, 409)
  assert.equal(actionMissingDraft.json.error.code, 'FEISHU_AUTH_REQUIRED')

  const invalidFeature = await call('/api/feishu/actions/unknown_action', { method: 'POST', body: {} })
  assert.equal(invalidFeature.response.status, 400)
  assert.equal(invalidFeature.json.error.code, 'INVALID_FEATURE')
})
