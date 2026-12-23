import http from 'node:http'
import https from 'node:https'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const UPSTREAM = new URL(process.env.WEKNORA_UPSTREAM || 'http://192.168.102.237')
const CUSTOM_CSS_PATH = fileURLToPath(new URL('./weknora-custom.css', import.meta.url))
const WEBHOOK_PATH = '/api/weknora/embed-events'
const ASSET_PREFIX = '/weknora-assets/'
const CACHE_BUST = 'v=3'

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
])

const TEXT_ASSET_EXT = /\.(?:js|mjs|css)$/i

function getTransport(url) {
  return url.protocol === 'https:' ? https : http
}

const CONDITIONAL_HEADERS = new Set([
  'if-none-match',
  'if-modified-since',
  'if-match',
  'if-unmodified-since',
  'if-range'
])

function buildUpstreamHeaders(reqHeaders) {
  const originalHost = reqHeaders.host
  const headers = {}
  for (const [key, value] of Object.entries(reqHeaders)) {
    const lower = key.toLowerCase()
    if (
      lower === 'host' ||
      lower === 'accept-encoding' ||
      CONDITIONAL_HEADERS.has(lower) ||
      HOP_BY_HOP_HEADERS.has(lower)
    ) {
      continue
    }
    headers[key] = value
  }
  headers.host = UPSTREAM.host
  headers['accept-encoding'] = 'identity'
  // 代理后请求变为同源，浏览器对 GET 不再携带 Origin；补齐白名单来源，避免上游返回 403
  if (!headers.origin && originalHost) {
    headers.origin = `http://${originalHost}`
  }
  return headers
}

function filterResponseHeaders(upstreamHeaders) {
  const headers = {}
  for (const [key, value] of Object.entries(upstreamHeaders)) {
    if (HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      continue
    }
    headers[key] = value
  }
  return headers
}

function requestUpstreamText(pathWithSearch, reqHeaders) {
  return new Promise((resolve, reject) => {
    const transport = getTransport(UPSTREAM)
    const upstreamReq = transport.request(
      {
        protocol: UPSTREAM.protocol,
        hostname: UPSTREAM.hostname,
        port: UPSTREAM.port || (UPSTREAM.protocol === 'https:' ? 443 : 80),
        method: 'GET',
        path: pathWithSearch,
        headers: buildUpstreamHeaders(reqHeaders || {})
      },
      (upstreamRes) => {
        const chunks = []
        upstreamRes.on('data', (chunk) => chunks.push(chunk))
        upstreamRes.on('end', () => {
          resolve({
            statusCode: upstreamRes.statusCode || 502,
            headers: upstreamRes.headers,
            body: Buffer.concat(chunks)
          })
        })
        upstreamRes.on('error', reject)
      }
    )

    upstreamReq.on('error', reject)
    upstreamReq.setTimeout(20000, () => {
      upstreamReq.destroy(new Error('Upstream request timeout'))
    })
    upstreamReq.end()
  })
}

function rewriteAssetUrls(text) {
  let output = text
    .replace(/\/assets\//g, ASSET_PREFIX)
    .replace(/url\((["']?)assets\//g, `url($1${ASSET_PREFIX}`)
    .replace(/(["'])assets\//g, '$1weknora-assets/')

  // 仅给 JS chunk 追加版本参数；CSS 依赖保持 .css 结尾，确保 Vite 按样式表加载
  output = output.replace(
    /(["'])(\/?weknora-assets\/[^"'?#]+\.(?:js|mjs))(\?[^"']*)?\1/g,
    (match, quote, assetPath) => `${quote}${assetPath}?${CACHE_BUST}${quote}`
  )
  output = output.replace(
    /(from\s*["'])(\.\/[^"'?#]+\.(?:js|mjs))(["'])/g,
    `$1$2?${CACHE_BUST}$3`
  )
  output = output.replace(
    /(import\s*\(\s*["'])(\.\/[^"'?#]+\.(?:js|mjs))(["']\s*\))/g,
    `$1$2?${CACHE_BUST}$3`
  )
  return output
}

function rewriteHtml(html) {
  let rewritten = html.replace(/\/assets\//g, ASSET_PREFIX)
  rewritten = rewritten.replace(
    /(href|src)="(\/weknora-assets\/[^"?#]+)(\?[^"#]*)?"/g,
    (match, attr, assetPath) => `${attr}="${assetPath}?${CACHE_BUST}"`
  )
  return rewritten.replace(
    /<\/head>/i,
    '  <link rel="stylesheet" href="/weknora-custom.css" />\n</head>'
  )
}

function sendBuffered(res, method, upstreamResponse, body, extraHeaders = {}) {
  const headers = filterResponseHeaders(upstreamResponse.headers)
  delete headers['content-length']
  delete headers['content-encoding']
  delete headers['content-security-policy']
  delete headers['x-frame-options']
  delete headers['etag']
  delete headers['last-modified']
  headers['cache-control'] = 'no-store'
  headers['content-length'] = body.length
  Object.assign(headers, extraHeaders)

  res.writeHead(upstreamResponse.statusCode, headers)
  if (method === 'HEAD') {
    res.end()
    return
  }
  res.end(body)
}

function createProxyMiddleware() {
  return async function weknoraProxyMiddleware(req, res, next) {
    if (!req.url) {
      next()
      return
    }

    const url = new URL(req.url, 'http://localhost')
    const { pathname, search } = url
    const method = req.method || 'GET'

    if (pathname === WEBHOOK_PATH) {
      next()
      return
    }

    try {
      if (pathname === '/weknora-custom.css' && (method === 'GET' || method === 'HEAD')) {
        const css = await readFile(CUSTOM_CSS_PATH, 'utf8')
        const body = Buffer.from(css, 'utf8')
        res.writeHead(200, {
          'Content-Type': 'text/css; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Content-Length': body.length
        })
        res.end(method === 'HEAD' ? undefined : body)
        return
      }

      if (pathname.startsWith('/embed/') && (method === 'GET' || method === 'HEAD')) {
        const upstreamRes = await requestUpstreamText(`${pathname}${search}`, req.headers)
        const html = rewriteHtml(upstreamRes.body.toString('utf8'))
        const body = Buffer.from(html, 'utf8')
        sendBuffered(res, method, upstreamRes, body, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-cache'
        })
        return
      }

      if (pathname.startsWith(ASSET_PREFIX) && (method === 'GET' || method === 'HEAD')) {
        const assetPath = pathname.slice(ASSET_PREFIX.length)
        const upstreamRes = await requestUpstreamText(`/assets/${assetPath}${search}`, req.headers)
        let body = upstreamRes.body
        if (TEXT_ASSET_EXT.test(assetPath)) {
          body = Buffer.from(rewriteAssetUrls(body.toString('utf8')), 'utf8')
        }
        sendBuffered(res, method, upstreamRes, body)
        return
      }

      if (
        (pathname === '/config.js' || pathname.startsWith('/tdesign-icons/')) &&
        (method === 'GET' || method === 'HEAD')
      ) {
        const upstreamRes = await requestUpstreamText(`${pathname}${search}`, req.headers)
        sendBuffered(res, method, upstreamRes, upstreamRes.body)
        return
      }

      if (pathname.startsWith('/api/')) {
        const transport = getTransport(UPSTREAM)
        const upstreamReq = transport.request(
          {
            protocol: UPSTREAM.protocol,
            hostname: UPSTREAM.hostname,
            port: UPSTREAM.port || (UPSTREAM.protocol === 'https:' ? 443 : 80),
            method,
            path: `${pathname}${search}`,
            headers: buildUpstreamHeaders(req.headers)
          },
          (upstreamRes) => {
            res.writeHead(upstreamRes.statusCode || 502, filterResponseHeaders(upstreamRes.headers))
            upstreamRes.pipe(res)
            upstreamRes.on('error', () => res.destroy())
          }
        )

        upstreamReq.on('error', (err) => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
            res.end(JSON.stringify({ error: 'Upstream proxy error', detail: err.message }))
          } else {
            res.destroy()
          }
        })

        req.on('aborted', () => upstreamReq.destroy())
        res.on('close', () => upstreamReq.destroy())
        req.pipe(upstreamReq)
        return
      }

      next()
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: 'Upstream proxy error', detail: err.message }))
      } else {
        res.end()
      }
    }
  }
}

export function weknoraProxyPlugin() {
  const middleware = createProxyMiddleware()
  return {
    name: 'weknora-proxy',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    }
  }
}
