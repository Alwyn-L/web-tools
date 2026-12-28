const DATE_TIME = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
})

const FULL_TIME = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
})

const CLOCK = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
})

export function formatDateTime(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return DATE_TIME.format(date)
}

export function formatFull(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return FULL_TIME.format(date)
}

export function formatClock(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return CLOCK.format(date)
}

export function formatRelative(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  const diff = Date.now() - date.getTime()
  if (Number.isNaN(diff)) return '—'
  if (diff < 60 * 1000) return '刚刚'
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} 分钟前`
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`
  return formatDateTime(iso)
}

export function formatDuration(startIso, endIso) {
  if (!startIso || !endIso) return ''
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return ''
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(1)} s`
}

export const DRAFT_STATUS = {
  generated: { label: '待推送草稿箱', tone: 'neutral' },
  pushed: { label: '已入草稿箱', tone: 'blue' },
  review_sent: { label: '已发飞书审核', tone: 'amber' },
  published: { label: '已手动发表', tone: 'green' }
}

export const RUN_STATUS = {
  running: { label: '运行中', tone: 'blue' },
  success: { label: '运行成功', tone: 'green' },
  failed: { label: '运行失败', tone: 'red' }
}

export const TRIGGER_LABEL = {
  manual: '手动触发',
  scheduled: '定时触发',
  topic: '选题生成'
}

export const STEP_STATUS = {
  pending: { label: '等待中', tone: 'neutral' },
  running: { label: '进行中', tone: 'blue' },
  success: { label: '完成', tone: 'green' },
  skipped: { label: '已跳过', tone: 'neutral' },
  failed: { label: '失败', tone: 'red' }
}

export const CATEGORY_LABEL = {
  hot: '热点解读',
  practical: '干货避坑',
  emotion: '情绪共鸣'
}

export const AUDIT_ACTION = {
  authorize_started: { label: '发起授权', tone: 'blue' },
  linked: { label: '授权成功', tone: 'green' },
  authorize_cancelled: { label: '取消授权', tone: 'neutral' },
  authorize_failed: { label: '授权失败', tone: 'red' },
  auth_required: { label: '拦截并提示授权', tone: 'amber' },
  auth_expired: { label: '授权过期', tone: 'amber' },
  unlink_requested: { label: '发起取消链接', tone: 'amber' },
  unlinked: { label: '已取消链接', tone: 'neutral' },
  unlink_noop: { label: '重复取消（无操作）', tone: 'neutral' },
  revoke_failed: { label: '远程撤销失败', tone: 'red' },
  revoke_retry_success: { label: '补偿撤销成功', tone: 'green' },
  action_sent: { label: '飞书操作成功', tone: 'green' }
}

export const MODE_LABEL = {
  mock: '演示模式',
  live: '实时模式'
}

export const TOKEN_STATUS_LABEL = {
  active: '有效',
  access_expired: 'access_token 已过期（将自动刷新）',
  expired: '已过期，需重新授权'
}

export function coverDataUrl(svg) {
  if (!svg) return ''
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function shortId(value, head = 10) {
  const text = String(value || '')
  if (text.length <= head) return text
  return `${text.slice(0, head)}…`
}
