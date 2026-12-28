import fs from 'node:fs'
import fsp from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_ROOT, loadEnvFile, resolveConfig } from './config.js'
import { createApp } from './api.js'

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
}

function createLogger(logFile) {
  const dir = path.dirname(logFile)
  return async function log(level, message) {
    const line = `${new Date().toISOString()} [${level}] ${message}`
    if (level === 'ERROR') {
      console.error(line)
    } else {
      console.log(line)
    }
    try {
      await fsp.mkdir(dir, { recursive: true })
      const stat = await fsp.stat(logFile).catch(() => null)
      if (stat && stat.size > 5 * 1024 * 1024) {
        await fsp.rename(logFile, `${logFile}.1`).catch(() => {})
      }
      await fsp.appendFile(logFile, `${line}\n`, 'utf8')
    } catch {
      // 日志写入失败不影响主流程
    }
  }
}

async function serveStatic(req, res, distDir, log) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end('Method Not Allowed')
    return
  }
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  } catch {
    res.statusCode = 400
    res.end('Bad Request')
    return
  }
  if (pathname.includes('\0')) {
    res.statusCode = 400
    res.end('Bad Request')
    return
  }
  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
  let filePath = path.resolve(distDir, relativePath)
  if (!(filePath === distDir || filePath.startsWith(`${distDir}${path.sep}`))) {
    res.statusCode = 403
    res.end('Forbidden')
    return
  }
  try {
    let stat = await fsp.stat(filePath).catch(() => null)
    if (!stat || !stat.isFile()) {
      // SPA 回退：非静态资源路径统一返回 index.html
      const indexFile = path.join(distDir, 'index.html')
      const indexStat = await fsp.stat(indexFile).catch(() => null)
      if (!indexStat) {
        res.statusCode = 503
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(
          '<h1>前端尚未构建</h1><p>请先在项目根目录执行 <code>npm run build -w @web-tools/wechat-agent</code>，或使用开发模式 <code>npm run dev:wechat-agent</code>。</p>'
        )
        return
      }
      filePath = indexFile
      stat = indexStat
    }
    const ext = path.extname(filePath).toLowerCase()
    res.statusCode = 200
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream')
    res.setHeader('Content-Length', stat.size)
    res.setHeader(
      'Cache-Control',
      ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    )
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    const stream = fs.createReadStream(filePath)
    stream.on('error', (err) => {
      log('ERROR', `读取静态文件失败 ${filePath}: ${err.message}`)
      if (!res.headersSent) {
        res.statusCode = 500
      }
      res.end()
    })
    stream.pipe(res)
  } catch (err) {
    log('ERROR', `静态文件服务异常: ${err.message}`)
    res.statusCode = 500
    res.end('Internal Server Error')
  }
}

export async function startStandalone({ env = process.env } = {}) {
  if (env === process.env) {
    loadEnvFile(undefined, env)
  }
  const config = resolveConfig(env)
  const log = createLogger(config.logFile)
  const app = await createApp({ env, startScheduler: true })
  const distDir = path.join(APP_ROOT, 'dist')

  const server = http.createServer(async (req, res) => {
    try {
      if (req.url && req.url.startsWith('/api/')) {
        await app.handler(req, res)
        return
      }
      await serveStatic(req, res, distDir, log)
    } catch (err) {
      log('ERROR', `请求处理异常 ${req.method} ${req.url}: ${err.message}`)
      if (!res.headersSent) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify({ ok: false, error: { code: 'INTERNAL_ERROR', message: '服务内部错误' } }))
      } else {
        res.end()
      }
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(config.port, '0.0.0.0', resolve)
  })
  await log(
    'INFO',
    `wechat-agent 已启动：http://127.0.0.1:${config.port} (feishu=${config.modes.feishu}, wechat=${config.modes.wechat}, llm=${config.modes.llm}, data=${config.storeFile})`
  )

  const shutdown = async (signal) => {
    await log('INFO', `收到 ${signal}，正在关闭服务`)
    app.stopScheduler()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  }
  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
  return { server, app, config }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  startStandalone().catch((err) => {
    console.error('[wechat-agent] 启动失败:', err)
    process.exit(1)
  })
}
