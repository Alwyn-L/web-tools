const TOKEN_STORAGE_KEY = 'mock-docs-admin-token'

export function getAdminToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function saveAdminToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // 忽略本地存储不可用的情况
  }
}

async function request(url, options = {}, { auth = false } = {}) {
  const headers = { ...(options.headers || {}) }
  if (auth) {
    const token = getAdminToken()
    if (token) {
      headers['X-Admin-Token'] = token
    }
  }

  let response
  try {
    response = await fetch(url, { ...options, headers })
  } catch {
    throw new Error('无法连接文档服务，请确认开发服务已启动')
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    throw new Error('文档服务响应异常')
  }

  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error || `请求失败（${response.status}）`)
    error.status = response.status
    throw error
  }
  return payload.data
}

export const docsApi = {
  getTree() {
    return request('/api/docs/tree')
  },
  getFile(path) {
    return request(`/api/docs/file?path=${encodeURIComponent(path)}`)
  },
  getClassifiedTree() {
    return request('/api/docs/classified/tree')
  },
  getClassifiedFile(path) {
    return request(
      `/api/docs/classified/file?path=${encodeURIComponent(path)}`
    )
  },
  verifyAdmin(token) {
    return request('/api/docs/admin/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': token
      },
      body: '{}'
    })
  },
  saveFile(path, content) {
    return request(
      '/api/docs/file',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, content })
      },
      { auth: true }
    )
  },
  createFolder(path) {
    return request(
      '/api/docs/folder',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path })
      },
      { auth: true }
    )
  },
  renameFolder(path, newName) {
    return request(
      '/api/docs/rename',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, newName })
      },
      { auth: true }
    )
  },
  deleteNode(path) {
    return request(
      `/api/docs/node?path=${encodeURIComponent(path)}`,
      { method: 'DELETE' },
      { auth: true }
    )
  }
}
