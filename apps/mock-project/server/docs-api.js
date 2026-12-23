import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ADMIN_TOKEN } from './admin-config.js'

const DOCS_ROOT = path.resolve(fileURLToPath(new URL('../docs', import.meta.url)))
const MAX_BODY_BYTES = 5 * 1024 * 1024
const INVALID_SEGMENT = /[<>:"|?*\u0000-\u001f]/

class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  })
  res.end(body)
}

function tokenMatches(token) {
  if (typeof token !== 'string' || !token) {
    return false
  }
  const provided = Buffer.from(token)
  const expected = Buffer.from(ADMIN_TOKEN)
  if (provided.length !== expected.length) {
    return false
  }
  return crypto.timingSafeEqual(provided, expected)
}

function getRequestToken(req) {
  const headerToken = req.headers['x-admin-token']
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim()
  }
  if (Array.isArray(headerToken) && headerToken[0]) {
    return String(headerToken[0]).trim()
  }
  return ''
}

function requireAdmin(req) {
  if (!tokenMatches(getRequestToken(req))) {
    throw new HttpError(401, '当前为只读模式，需要管理员权限才能修改文档')
  }
}

function normalizeRelativePath(input, { allowEmpty = false } = {}) {
  if (input == null) {
    input = ''
  }
  if (typeof input !== 'string') {
    throw new HttpError(400, '路径格式不正确')
  }

  const cleaned = input.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim()
  if (!cleaned) {
    if (allowEmpty) {
      return ''
    }
    throw new HttpError(400, '路径不能为空')
  }

  const segments = cleaned.split('/').map((segment) => segment.trim())
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || INVALID_SEGMENT.test(segment)) {
      throw new HttpError(400, '路径包含非法字符')
    }
  }
  return segments.join('/')
}

function resolveInside(relativePath) {
  const absolutePath = path.resolve(DOCS_ROOT, ...relativePath.split('/'))
  if (absolutePath !== DOCS_ROOT && !absolutePath.startsWith(DOCS_ROOT + path.sep)) {
    throw new HttpError(400, '非法路径')
  }
  return absolutePath
}

function ensureMarkdownExtension(relativePath) {
  return /\.md$/i.test(relativePath) ? relativePath : `${relativePath}.md`
}

function displayDocName(relativePath) {
  const baseName = relativePath.split('/').pop() || relativePath
  return baseName.replace(/\.md$/i, '')
}

async function ensureDocsRoot() {
  await fs.mkdir(DOCS_ROOT, { recursive: true })
}

async function readTree() {
  async function walk(absoluteDir, relativeDir) {
    let entries
    try {
      entries = await fs.readdir(absoluteDir, { withFileTypes: true })
    } catch (err) {
      if (err.code === 'ENOENT') {
        return []
      }
      throw err
    }

    const folders = []
    const docs = []
    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue
      }
      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name
      const absolutePath = path.join(absoluteDir, entry.name)

      if (entry.isDirectory()) {
        folders.push({
          type: 'folder',
          name: entry.name,
          path: relativePath,
          children: await walk(absolutePath, relativePath)
        })
      } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
        const stat = await fs.stat(absolutePath)
        docs.push({
          type: 'doc',
          name: entry.name.replace(/\.md$/i, ''),
          fileName: entry.name,
          path: relativePath,
          size: stat.size,
          mtime: stat.mtimeMs
        })
      }
    }

    folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    docs.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    return [...folders, ...docs]
  }

  const children = await walk(DOCS_ROOT, '')
  return { name: '文档库', path: '', children }
}

async function countMarkdownFiles(absoluteDir) {
  const entries = await fs.readdir(absoluteDir, { withFileTypes: true })
  let count = 0
  for (const entry of entries) {
    if (entry.name.startsWith('.')) {
      continue
    }
    const absolutePath = path.join(absoluteDir, entry.name)
    if (entry.isDirectory()) {
      count += await countMarkdownFiles(absolutePath)
    } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
      count += 1
    }
  }
  return count
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0

    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, '请求内容过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })

    req.on('end', () => {
      if (!chunks.length) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new HttpError(400, '请求 JSON 格式错误'))
      }
    })

    req.on('error', reject)
  })
}

function createDocsApiMiddleware() {
  return async function docsApiMiddleware(req, res, next) {
    if (!req.url) {
      next()
      return
    }

    const url = new URL(req.url, 'http://localhost')
    const pathname = url.pathname
    if (!pathname.startsWith('/api/docs/')) {
      next()
      return
    }

    const method = req.method || 'GET'

    try {
      await ensureDocsRoot()

      if (pathname === '/api/docs/tree' && method === 'GET') {
        const tree = await readTree()
        sendJson(res, 200, { ok: true, data: tree })
        return
      }

      if (pathname === '/api/docs/admin/verify' && method === 'POST') {
        if (!tokenMatches(getRequestToken(req))) {
          throw new HttpError(401, '管理口令不正确')
        }
        sendJson(res, 200, { ok: true, data: { admin: true } })
        return
      }

      if (pathname === '/api/docs/file' && method === 'GET') {
        const relativePath = ensureMarkdownExtension(
          normalizeRelativePath(url.searchParams.get('path'))
        )
        const absolutePath = resolveInside(relativePath)

        let content
        try {
          content = await fs.readFile(absolutePath, 'utf8')
        } catch (err) {
          if (err.code === 'ENOENT') {
            throw new HttpError(404, '文档不存在')
          }
          throw err
        }
        const stat = await fs.stat(absolutePath)
        sendJson(res, 200, {
          ok: true,
          data: {
            path: relativePath,
            name: displayDocName(relativePath),
            content,
            mtime: stat.mtimeMs
          }
        })
        return
      }

      if (pathname === '/api/docs/file' && method === 'POST') {
        requireAdmin(req)
        const body = await readJsonBody(req)
        const relativePath = ensureMarkdownExtension(
          normalizeRelativePath(body.path)
        )
        const absolutePath = resolveInside(relativePath)
        await fs.mkdir(path.dirname(absolutePath), { recursive: true })
        const content = typeof body.content === 'string' ? body.content : ''
        await fs.writeFile(absolutePath, content, 'utf8')
        const stat = await fs.stat(absolutePath)
        sendJson(res, 200, {
          ok: true,
          data: {
            path: relativePath,
            name: displayDocName(relativePath),
            mtime: stat.mtimeMs
          }
        })
        return
      }

      if (pathname === '/api/docs/folder' && method === 'POST') {
        requireAdmin(req)
        const body = await readJsonBody(req)
        const relativePath = normalizeRelativePath(body.path)
        const absolutePath = resolveInside(relativePath)
        await fs.mkdir(absolutePath, { recursive: true })
        sendJson(res, 200, { ok: true, data: { path: relativePath } })
        return
      }

      if (pathname === '/api/docs/rename' && method === 'POST') {
        requireAdmin(req)
        const body = await readJsonBody(req)
        const relativePath = normalizeRelativePath(body.path)
        const newName = normalizeRelativePath(body.newName)
        if (newName.includes('/')) {
          throw new HttpError(400, '目录名称不能包含斜杠')
        }

        const absolutePath = resolveInside(relativePath)
        let stat
        try {
          stat = await fs.stat(absolutePath)
        } catch (err) {
          if (err.code === 'ENOENT') {
            throw new HttpError(404, '目录不存在')
          }
          throw err
        }
        if (!stat.isDirectory()) {
          throw new HttpError(400, '只能重命名目录')
        }

        const parentRelativePath = relativePath.includes('/')
          ? relativePath.slice(0, relativePath.lastIndexOf('/'))
          : ''
        const newRelativePath = parentRelativePath
          ? `${parentRelativePath}/${newName}`
          : newName

        if (newRelativePath === relativePath) {
          sendJson(res, 200, { ok: true, data: { path: relativePath } })
          return
        }

        const newAbsolutePath = resolveInside(newRelativePath)
        let targetExists = true
        try {
          await fs.access(newAbsolutePath)
        } catch (err) {
          if (err.code === 'ENOENT') {
            targetExists = false
          } else {
            throw err
          }
        }
        if (targetExists) {
          throw new HttpError(409, '目标目录名称已存在')
        }

        await fs.rename(absolutePath, newAbsolutePath)
        sendJson(res, 200, { ok: true, data: { path: newRelativePath } })
        return
      }

      if (pathname === '/api/docs/node' && method === 'DELETE') {
        requireAdmin(req)
        const relativePath = normalizeRelativePath(url.searchParams.get('path'))
        const absolutePath = resolveInside(relativePath)

        let stat
        try {
          stat = await fs.stat(absolutePath)
        } catch (err) {
          if (err.code === 'ENOENT') {
            throw new HttpError(404, '目录或文档不存在')
          }
          throw err
        }

        if (stat.isDirectory()) {
          const docCount = await countMarkdownFiles(absolutePath)
          if (docCount > 0) {
            throw new HttpError(
              409,
              `该目录下存在 ${docCount} 篇文档，请先删除文档后再删除目录`
            )
          }
        }

        await fs.rm(absolutePath, { recursive: true, force: true })
        sendJson(res, 200, { ok: true, data: { path: relativePath } })
        return
      }

      sendJson(res, 404, { ok: false, error: '接口不存在' })
    } catch (err) {
      const statusCode = err.statusCode || 500
      if (statusCode >= 500) {
        console.error('[mock-docs-api]', err)
      }
      if (!res.headersSent) {
        sendJson(res, statusCode, { ok: false, error: err.message || '服务异常' })
      } else {
        res.end()
      }
    }
  }
}

export function docsApiPlugin() {
  const middleware = createDocsApiMiddleware()
  return {
    name: 'mock-docs-api',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    }
  }
}
