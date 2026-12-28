import crypto from 'node:crypto'

export const SESSION_COOKIE_NAME = 'commit_hub_session'
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60

function sha256(value) {
  return crypto.createHash('sha256').update(String(value ?? ''), 'utf8').digest()
}

function signPayload(payload, password) {
  const key = crypto
    .createHash('sha256')
    .update(`commit-hub-session:${password}`, 'utf8')
    .digest()
  return crypto
    .createHmac('sha256', key)
    .update(payload)
    .digest('base64url')
}

export function verifyPassword(provided, expected) {
  if (
    typeof provided !== 'string' ||
    typeof expected !== 'string' ||
    !expected
  ) {
    return false
  }
  return crypto.timingSafeEqual(sha256(provided), sha256(expected))
}

export function createSessionToken(
  password,
  { ttlSeconds = SESSION_TTL_SECONDS, now = Date.now() } = {}
) {
  const payload = Buffer.from(
    JSON.stringify({
      iat: now,
      exp: now + ttlSeconds * 1000,
      nonce: crypto.randomBytes(12).toString('hex')
    }),
    'utf8'
  ).toString('base64url')
  return `${payload}.${signPayload(payload, password)}`
}

export function verifySessionToken(
  token,
  password,
  { now = Date.now() } = {}
) {
  if (typeof token !== 'string' || !token || !password) {
    return false
  }
  const separator = token.indexOf('.')
  if (separator <= 0 || separator === token.length - 1) {
    return false
  }
  const payload = token.slice(0, separator)
  const signature = token.slice(separator + 1)
  const expected = signPayload(payload, password)
  const providedBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return false
  }
  try {
    const data = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    )
    return (
      typeof data?.exp === 'number' &&
      Number.isFinite(data.exp) &&
      data.exp > now
    )
  } catch {
    return false
  }
}

export function parseCookies(header) {
  const cookies = {}
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) {
      continue
    }
    const name = part.slice(0, index).trim()
    if (!name) {
      continue
    }
    let value = part.slice(index + 1).trim()
    try {
      value = decodeURIComponent(value)
    } catch {
      // 保留原始值
    }
    cookies[name] = value
  }
  return cookies
}

export function buildSessionCookie(
  token,
  { maxAgeSeconds = SESSION_TTL_SECONDS } = {}
) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`
}

export function buildClearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}

export function createLoginRateLimiter({
  maxFailures = 5,
  windowMs = 10 * 60 * 1000
} = {}) {
  const records = new Map()

  return {
    check(key, now = Date.now()) {
      const record = records.get(key)
      if (!record) {
        return { allowed: true }
      }
      const elapsed = now - record.firstAt
      if (elapsed >= windowMs) {
        records.delete(key)
        return { allowed: true }
      }
      if (record.failures >= maxFailures) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((record.firstAt + windowMs - now) / 1000)
          )
        }
      }
      return { allowed: true }
    },
    fail(key, now = Date.now()) {
      const record = records.get(key)
      if (!record || now - record.firstAt >= windowMs) {
        records.set(key, { failures: 1, firstAt: now })
        return
      }
      record.failures += 1
    },
    reset(key) {
      records.delete(key)
    },
    cleanup(now = Date.now()) {
      for (const [key, record] of records) {
        if (now - record.firstAt >= windowMs) {
          records.delete(key)
        }
      }
    }
  }
}
