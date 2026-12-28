export class ApiError extends Error {
  constructor(statusCode, code, message, extra = {}) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.extra = extra && typeof extra === 'object' ? extra : {}
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      ...this.extra
    }
  }
}

export function toApiError(err) {
  if (err instanceof ApiError) {
    return err
  }
  return new ApiError(
    500,
    'INTERNAL_ERROR',
    err?.message ? `服务内部错误：${err.message}` : '服务内部错误'
  )
}
