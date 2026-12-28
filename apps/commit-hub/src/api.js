async function request(url, options = {}) {
  let response
  try {
    response = await fetch(url, options)
  } catch {
    throw new Error('无法连接提交汇总服务，请确认服务已启动')
  }

  let payload = null
  try {
    payload = await response.json()
  } catch {
    throw new Error('提交汇总服务响应异常')
  }

  if (!response.ok || payload?.ok === false) {
    const error = new Error(payload?.error || `请求失败（${response.status}）`)
    error.status = response.status
    throw error
  }
  return payload.data
}

export const commitsApi = {
  getAuthStatus() {
    return request('/api/commits/auth/status')
  },
  login(password) {
    return request('/api/commits/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    })
  },
  logout() {
    return request('/api/commits/auth/logout', {
      method: 'POST'
    })
  },
  getData() {
    return request('/api/commits/data')
  },
  getStats() {
    return request('/api/commits/stats')
  },
  getQuarters({ year = '', scope = 'mine' } = {}) {
    const params = new URLSearchParams()
    if (year) {
      params.set('year', String(year))
    }
    if (scope) {
      params.set('scope', scope)
    }
    const query = params.toString()
    return request(`/api/commits/quarters${query ? `?${query}` : ''}`)
  },
  sync(projectId = '') {
    return request('/api/commits/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(projectId ? { projectId } : {})
    })
  }
}
