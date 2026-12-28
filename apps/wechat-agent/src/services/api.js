export class ApiClientError extends Error {
  constructor(error, status = 0) {
    super(error?.message || '请求失败')
    this.name = 'ApiClientError'
    this.code = error?.code || 'UNKNOWN_ERROR'
    this.status = status
    this.extra = error || {}
  }
}

async function request(method, path, body) {
  const init = {
    method,
    headers: { Accept: 'application/json' },
    cache: 'no-store'
  }
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  let response
  try {
    response = await fetch(path, init)
  } catch {
    throw new ApiClientError({ code: 'NETWORK_ERROR', message: '无法连接本地服务，请确认服务已启动' })
  }
  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }
  if (!response.ok || !payload || payload.ok === false) {
    const error = payload?.error || {
      code: 'HTTP_ERROR',
      message: `请求失败（HTTP ${response.status}）`
    }
    throw new ApiClientError(error, response.status)
  }
  return payload.data
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body = {}) => request('PUT', path, body)
}
