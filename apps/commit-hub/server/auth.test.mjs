import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  createLoginRateLimiter,
  createSessionToken,
  parseCookies,
  verifyPassword,
  verifySessionToken
} from './auth.js'

test('密码校验：正确通过，错误、空值和空配置均拒绝', () => {
  assert.equal(verifyPassword('CommitHub@2026', 'CommitHub@2026'), true)
  assert.equal(verifyPassword('wrong', 'CommitHub@2026'), false)
  assert.equal(verifyPassword('', 'CommitHub@2026'), false)
  assert.equal(verifyPassword('anything', ''), false)
  assert.equal(verifyPassword(null, 'CommitHub@2026'), false)
})

test('会话令牌：可签发校验，篡改、换密码、过期均失效', () => {
  const now = Date.parse('2026-12-28T10:00:00+08:00')
  const token = createSessionToken('CommitHub@2026', { now })

  assert.equal(verifySessionToken(token, 'CommitHub@2026', { now }), true)
  assert.equal(
    verifySessionToken(token, 'CommitHub@2026', { now: now + 1000 }),
    true
  )
  assert.equal(
    verifySessionToken(token, 'AnotherPassword', { now }),
    false
  )
  assert.equal(
    verifySessionToken(`${token}tampered`, 'CommitHub@2026', { now }),
    false
  )
  assert.equal(
    verifySessionToken(token, 'CommitHub@2026', {
      now: now + 8 * 24 * 60 * 60 * 1000
    }),
    false
  )
  assert.equal(verifySessionToken('', 'CommitHub@2026', { now }), false)
})

test('Cookie 读写：HttpOnly / SameSite=Lax，退出时立即过期', () => {
  const token = createSessionToken('CommitHub@2026')
  const cookie = buildSessionCookie(token)
  assert.match(cookie, new RegExp(`^${SESSION_COOKIE_NAME}=`))
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Lax/)
  assert.match(cookie, /Path=\//)
  assert.match(cookie, /Max-Age=604800/)

  const parsed = parseCookies(`foo=bar; ${cookie.split(';')[0]}`)
  assert.equal(parsed.foo, 'bar')
  assert.equal(parsed[SESSION_COOKIE_NAME], token)

  const cleared = buildClearSessionCookie()
  assert.match(cleared, /Max-Age=0/)
})

test('登录限流：连续失败 5 次后锁定，成功登录或窗口过期后恢复', () => {
  const limiter = createLoginRateLimiter({
    maxFailures: 5,
    windowMs: 60 * 1000
  })
  const start = 1000
  for (let index = 0; index < 5; index += 1) {
    assert.equal(limiter.check('127.0.0.1', start + index).allowed, true)
    limiter.fail('127.0.0.1', start + index)
  }
  const blocked = limiter.check('127.0.0.1', start + 5)
  assert.equal(blocked.allowed, false)
  assert.ok(blocked.retryAfterSeconds > 0)

  assert.equal(limiter.check('127.0.0.2', start + 5).allowed, true)
  assert.equal(limiter.check('127.0.0.1', start + 61 * 1000).allowed, true)

  limiter.fail('127.0.0.3', start)
  limiter.reset('127.0.0.3')
  assert.equal(limiter.check('127.0.0.3', start).allowed, true)
})
