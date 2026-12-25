/**
 * JSON 解析工具核心函数（纯函数，便于单元测试）
 */

function tryParse(text) {
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    return { ok: false, error }
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

/** 把字符下标转换为 1 起始的行号与列号 */
export function indexToLineColumn(text, index) {
  const safeIndex = clamp(Number(index) || 0, 0, text.length)
  let line = 1
  let lineStart = 0
  for (let i = 0; i < safeIndex; i += 1) {
    if (text[i] === '\n') {
      line += 1
      lineStart = i + 1
    }
  }
  return { line, column: safeIndex - lineStart + 1, lineStart }
}

/**
 * 轻量 JSON 语法扫描器：当运行环境报错信息不含 position 时，用于兜底定位出错下标。
 * 返回首个语法错误所在的字符下标。
 */
function locateSyntaxError(text) {
  let index = 0
  const length = text.length

  function fail() {
    throw { loc: index }
  }

  function skipWhitespace() {
    while (index < length && /\s/.test(text[index])) {
      index += 1
    }
  }

  function parseString() {
    if (text[index] !== '"') {
      fail()
    }
    index += 1
    while (index < length) {
      const char = text[index]
      if (char === '"') {
        index += 1
        return
      }
      if (char === '\\') {
        index += 1
        if (index >= length) {
          fail()
        }
        const escape = text[index]
        if ('"\\/bfnrt'.includes(escape)) {
          index += 1
        } else if (escape === 'u') {
          index += 1
          for (let k = 0; k < 4; k += 1) {
            if (!/[0-9a-fA-F]/.test(text[index] || '')) {
              fail()
            }
            index += 1
          }
        } else {
          fail()
        }
        continue
      }
      if (char.charCodeAt(0) < 0x20) {
        fail()
      }
      index += 1
    }
    fail()
  }

  function parseNumber() {
    const start = index
    if (text[index] === '-') {
      index += 1
    }
    if (text[index] === '0') {
      index += 1
    } else if (/[1-9]/.test(text[index] || '')) {
      while (/[0-9]/.test(text[index] || '')) {
        index += 1
      }
    } else {
      fail()
    }
    if (text[index] === '.') {
      index += 1
      if (!/[0-9]/.test(text[index] || '')) {
        fail()
      }
      while (/[0-9]/.test(text[index] || '')) {
        index += 1
      }
    }
    if (/[eE]/.test(text[index] || '')) {
      index += 1
      if (/[+-]/.test(text[index] || '')) {
        index += 1
      }
      if (!/[0-9]/.test(text[index] || '')) {
        fail()
      }
      while (/[0-9]/.test(text[index] || '')) {
        index += 1
      }
    }
    if (index === start) {
      fail()
    }
  }

  function parseObject() {
    index += 1 // {
    skipWhitespace()
    if (text[index] === '}') {
      index += 1
      return
    }
    while (true) {
      skipWhitespace()
      if (text[index] !== '"') {
        fail()
      }
      parseString()
      skipWhitespace()
      if (text[index] !== ':') {
        fail()
      }
      index += 1
      parseValue()
      skipWhitespace()
      if (text[index] === ',') {
        index += 1
        continue
      }
      if (text[index] === '}') {
        index += 1
        return
      }
      fail()
    }
  }

  function parseArray() {
    index += 1 // [
    skipWhitespace()
    if (text[index] === ']') {
      index += 1
      return
    }
    while (true) {
      parseValue()
      skipWhitespace()
      if (text[index] === ',') {
        index += 1
        continue
      }
      if (text[index] === ']') {
        index += 1
        return
      }
      fail()
    }
  }

  function parseValue() {
    skipWhitespace()
    if (index >= length) {
      fail()
    }
    const char = text[index]
    if (char === '"') {
      parseString()
      return
    }
    if (char === '{') {
      parseObject()
      return
    }
    if (char === '[') {
      parseArray()
      return
    }
    if (char === '-' || /[0-9]/.test(char)) {
      parseNumber()
      return
    }
    for (const literal of ['true', 'false', 'null']) {
      if (text.startsWith(literal, index)) {
        index += literal.length
        return
      }
    }
    fail()
  }

  try {
    parseValue()
    skipWhitespace()
    if (index < length) {
      fail()
    }
    return -1
  } catch (error) {
    if (error && typeof error.loc === 'number') {
      return error.loc
    }
    return 0
  }
}

/** 从 V8 / 浏览器 JSON.parse 异常中提取出错位置的字符下标 */
function extractErrorPosition(message, text) {
  const positionMatch = /position\s+(\d+)/i.exec(message)
  if (positionMatch) {
    return clamp(Number(positionMatch[1]), 0, text.length)
  }
  if (/end of (json )?input|unexpected end/i.test(message)) {
    return text.length
  }
  const index = locateSyntaxError(text)
  return index >= 0 ? clamp(index, 0, text.length) : 0
}

/** 将引擎原始错误信息翻译为清晰易懂的中文提示 */
function friendlyErrorMessage(message, charText) {
  if (/end of (json )?input|unexpected end/i.test(message)) {
    return 'JSON 内容不完整：可能缺少引号、右括号或属性值'
  }
  if (/double-quoted property name/i.test(message)) {
    return '对象的属性名必须使用双引号，或此处存在多余的逗号'
  }
  if (/property name or/i.test(message)) {
    return '此处应为双引号包裹的属性名或右花括号（}），请检查是否缺少引号或有多余逗号'
  }
  if (/colon/i.test(message)) {
    return '属性名后缺少冒号（:）'
  }
  if (/','\s*or\s*'}'|expected ',' or '}'/i.test(message)) {
    return '此处缺少逗号（,）或右花括号（}）'
  }
  if (/','\s*or\s*']'|expected ',' or ']'/i.test(message)) {
    return '此处缺少逗号（,）或右方括号（]）'
  }
  if (/unterminated string|bad control character/i.test(message)) {
    return '字符串未正确闭合，或包含非法控制字符'
  }
  if (/unexpected non-whitespace|after json/i.test(message)) {
    return 'JSON 值结束后存在多余内容'
  }
  if (/unexpected number/i.test(message)) {
    return '数字格式不正确（例如前导零或多余的小数点）'
  }
  const display = charText ? `“${charText}”` : '未知位置'
  return `JSON 语法错误：在 ${display} 附近存在非法字符，请检查逗号、引号或括号是否匹配`
}

/** 生成带有行列号、上下文片段和指示箭头的错误对象 */
function buildError(error, text) {
  const rawMessage = String(error?.message || 'JSON 解析失败')
  const position = extractErrorPosition(rawMessage, text)
  const { line, column, lineStart } = indexToLineColumn(text, position)
  const lines = text.split(/\r?\n/)
  const lineText = lines[line - 1] ?? ''
  const charText =
    position < text.length ? text[position].replace(/\n/g, '\\n') : ''
  const fromIndex = Math.max(0, line - 2)
  const excerptLines = lines.slice(fromIndex, line + 1).map((content, offset) => {
    const lineNumber = fromIndex + offset + 1
    return { lineNumber, content, isErrorLine: lineNumber === line }
  })
  return {
    message: friendlyErrorMessage(rawMessage, charText),
    rawMessage,
    position,
    line,
    column,
    lineText,
    lineStart,
    charText,
    excerptLines
  }
}

/**
 * 智能解析 JSON 文本：
 * 1. 支持标准 JSON 文本；
 * 2. 支持被外层引号包裹并转义的 JSON 字符串（如 "{\"a\":1}"）；
 * 3. 支持未包裹外层引号、但内部被转义的文本（如 {\"a\":1}）；
 * 4. 解析失败时返回带行列号、上下文与中文提示的错误信息。
 */
export function parseJsonDetailed(rawInput) {
  const text = String(rawInput ?? '')
  if (!text.trim()) {
    return {
      ok: false,
      empty: true,
      error: {
        message: '请输入需要解析的 JSON 内容',
        rawMessage: '',
        position: 0,
        line: 1,
        column: 1,
        lineText: '',
        lineStart: 0,
        charText: '',
        excerptLines: []
      }
    }
  }

  const direct = tryParse(text)
  if (direct.ok) {
    if (typeof direct.value === 'string') {
      const inner = direct.value.trim()
      if (/^[[{]/.test(inner)) {
        const innerResult = tryParse(inner)
        if (innerResult.ok) {
          return {
            ok: true,
            value: innerResult.value,
            auto: 'stringified-json',
            notice: '检测到输入为转义后的 JSON 字符串，已自动反转义并格式化'
          }
        }
      }
    }
    return { ok: true, value: direct.value, auto: '', notice: '' }
  }

  if (text.includes('\\')) {
    const unescaped = unescapeJsonText(text)
    if (unescaped !== text) {
      const retry = tryParse(unescaped)
      if (retry.ok) {
        return {
          ok: true,
          value: retry.value,
          auto: 'escaped-json',
          notice: '检测到输入包含转义字符，已自动反转义后解析'
        }
      }
    }
  }

  return { ok: false, empty: false, error: buildError(direct.error, text) }
}

/** 格式化（美化）JSON 值，返回带缩进的多行字符串 */
export function formatJson(value, indent = 2) {
  const space = Number(indent) === 4 ? 4 : 2
  return JSON.stringify(value, null, space)
}

/** 序列化 JSON 值，返回单行压缩字符串 */
export function minifyJson(value) {
  return JSON.stringify(value)
}

/** 转义字符串：输出带双引号的 JSON 字符串字面量 */
export function escapeJsonText(input) {
  return JSON.stringify(String(input ?? ''))
}

/**
 * 反转义字符串：
 * - 若整体是合法的 JSON 字符串字面量（含外层双引号），优先使用 JSON.parse 精确还原；
 * - 否则手动处理常见转义序列（\" \\ \/ \n \r \t \b \f \uXXXX）。
 */
export function unescapeJsonText(input) {
  let text = String(input ?? '').trim()
  if (!text) {
    return ''
  }
  const parsed = tryParse(text)
  if (parsed.ok) {
    return typeof parsed.value === 'string' ? parsed.value : text
  }
  const escapeMap = {
    '"': '"',
    '\\': '\\',
    '/': '/',
    b: '\b',
    f: '\f',
    n: '\n',
    r: '\r',
    t: '\t'
  }
  return text.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (whole, code) => {
    if (code.startsWith('u') && code.length === 5) {
      const charCode = Number.parseInt(code.slice(1), 16)
      return Number.isNaN(charCode) ? whole : String.fromCharCode(charCode)
    }
    return Object.prototype.hasOwnProperty.call(escapeMap, code)
      ? escapeMap[code]
      : whole
  })
}

/** 对普通文本做 HTML 转义 */
export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * 将 JSON 文本转换为带语法高亮类的 HTML 字符串。
 * 输出已做 HTML 转义，可安全用于 v-html。
 */
export function highlightJson(jsonText) {
  const source = String(jsonText ?? '')
  const tokenPattern =
    /("(?:\\u[0-9a-fA-F]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(?:true|false)\b|\bnull\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g
  let result = ''
  let lastIndex = 0
  let match
  while ((match = tokenPattern.exec(source)) !== null) {
    result += escapeHtml(source.slice(lastIndex, match.index))
    const token = match[0]
    const quoted = match[1]
    const isKey = Boolean(match[2])
    let className = 'tok-number'
    if (quoted) {
      className = isKey ? 'tok-key' : 'tok-string'
    } else if (token === 'true' || token === 'false') {
      className = 'tok-boolean'
    } else if (token === 'null') {
      className = 'tok-null'
    }
    if (isKey) {
      const colon = match[2]
      const keyPart = token.slice(0, token.length - colon.length)
      result += `<span class="${className}">${escapeHtml(keyPart)}</span><span class="tok-punct">${escapeHtml(colon)}</span>`
    } else {
      result += `<span class="${className}">${escapeHtml(token)}</span>`
    }
    lastIndex = match.index + token.length
  }
  result += escapeHtml(source.slice(lastIndex))
  return result
}

/** 统计文本行数 / 字符数 */
export function getTextStats(text) {
  const source = String(text ?? '')
  return {
    characters: source.length,
    lines: source ? source.split(/\r?\n/).length : 0
  }
}
