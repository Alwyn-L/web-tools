const WEBHOOK_PATH = '/api/weknora/embed-events'
const MAX_EVENTS = 100
const MAX_BODY_BYTES = 1024 * 1024

function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function detectEventType(payload) {
  if (payload && typeof payload === 'object') {
    return payload.event || payload.type || payload.event_type || payload.eventType || 'unknown'
  }
  return 'unknown'
}

function createWebhookMiddleware() {
  const events = []
  let seq = 0

  return async function webhookMiddleware(req, res, next) {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname !== WEBHOOK_PATH) {
      next()
      return
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }

    if (req.method === 'GET') {
      sendJson(res, 200, { events })
      return
    }

    if (req.method === 'POST') {
      try {
        const raw = await readBody(req)
        let payload = null
        if (raw) {
          try {
            payload = JSON.parse(raw)
          } catch {
            payload = raw
          }
        }

        const event = {
          id: ++seq,
          type: detectEventType(payload),
          receivedAt: new Date().toISOString(),
          payload
        }
        events.unshift(event)
        if (events.length > MAX_EVENTS) {
          events.length = MAX_EVENTS
        }

        console.log(`[weknora-webhook] ${event.receivedAt} ${event.type}`)
        console.log(JSON.stringify(payload, null, 2))
        sendJson(res, 200, { ok: true, id: event.id })
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, error: err.message })
      }
      return
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS')
    sendJson(res, 405, { ok: false, error: 'Method Not Allowed' })
  }
}

export function weknoraWebhookPlugin() {
  const middleware = createWebhookMiddleware()
  return {
    name: 'weknora-webhook',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    }
  }
}
