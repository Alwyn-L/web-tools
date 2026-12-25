import test from 'node:test'
import assert from 'node:assert/strict'
import {
  escapeHtml,
  escapeJsonText,
  formatJson,
  getTextStats,
  highlightJson,
  indexToLineColumn,
  minifyJson,
  parseJsonDetailed,
  unescapeJsonText
} from './json.js'

test('合法 JSON：格式化并支持 2 / 4 空格缩进', () => {
  const input = '{"name":"测试","nested":{"ok":true,"list":[1,2,{"deep":"值"}]}}'
  const result = parseJsonDetailed(input)
  assert.equal(result.ok, true)
  assert.equal(result.value.nested.list[2].deep, '值')
  assert.equal(
    formatJson(result.value, 2),
    '{\n  "name": "测试",\n  "nested": {\n    "ok": true,\n    "list": [\n      1,\n      2,\n      {\n        "deep": "值"\n      }\n    ]\n  }\n}'
  )
  assert.ok(formatJson(result.value, 4).includes('\n    "name"'))
  assert.ok(!formatJson(result.value, 4).includes('\n  "name"'))
})

test('序列化：压缩为单行字符串', () => {
  const parsed = parseJsonDetailed('{\n  "a": 1,\n  "b": [true, null, "x"]\n}')
  assert.equal(parsed.ok, true)
  const minified = minifyJson(parsed.value)
  assert.equal(minified, '{"a":1,"b":[true,null,"x"]}')
  assert.equal(minified.includes('\n'), false)
  assert.deepEqual(JSON.parse(minified), parsed.value)
})

test('智能解析：外层引号包裹的转义 JSON 字符串可自动还原', () => {
  const escaped = JSON.stringify('{"order":"8583","amount":100,"items":[1,2]}')
  const result = parseJsonDetailed(escaped)
  assert.equal(result.ok, true)
  assert.equal(result.auto, 'stringified-json')
  assert.equal(result.value.order, '8583')
  assert.deepEqual(result.value.items, [1, 2])
  assert.ok(result.notice.includes('自动反转义'))
})

test('智能解析：未包裹引号的转义文本可自动还原', () => {
  const input = '{\\"name\\":\\"POS\\",\\"count\\":2,\\"ok\\":true}'
  const result = parseJsonDetailed(input)
  assert.equal(result.ok, true)
  assert.equal(result.auto, 'escaped-json')
  assert.equal(result.value.name, 'POS')
  assert.equal(result.value.count, 2)
})

test('非法 JSON：缺少逗号时精准定位行列并给出中文提示', () => {
  const input = '{\n  "a": 1\n  "b": 2\n}'
  const result = parseJsonDetailed(input)
  assert.equal(result.ok, false)
  assert.equal(result.error.line, 3)
  assert.equal(result.error.column, 3)
  assert.ok(result.error.message.includes('逗号'))
  assert.equal(result.error.excerptLines.length, 3)
  assert.ok(result.error.excerptLines.some((item) => item.isErrorLine))
})

test('非法 JSON：属性名未加双引号会明确定位并提示双引号', () => {
  const input = '{\n  name: "test"\n}'
  const result = parseJsonDetailed(input)
  assert.equal(result.ok, false)
  assert.equal(result.error.line, 2)
  assert.equal(result.error.column, 3)
  assert.ok(
    result.error.message.includes('双引号') ||
      result.error.message.includes('逗号')
  )
})

test('非法 JSON：多余的尾随逗号定位到右花括号', () => {
  const input = '{\n  "a": 1,\n}'
  const result = parseJsonDetailed(input)
  assert.equal(result.ok, false)
  assert.equal(result.error.line, 3)
  assert.equal(result.error.column, 1)
  assert.ok(result.error.message.length > 0)
})

test('非法 JSON：字符串未闭合会提示内容不完整', () => {
  const input = '{"name": "unterminated'
  const result = parseJsonDetailed(input)
  assert.equal(result.ok, false)
  assert.ok(
    result.error.message.includes('不完整') ||
      result.error.message.includes('字符串')
  )
})

test('非法 JSON：空内容与多余尾随内容均有明确提示', () => {
  const empty = parseJsonDetailed('   ')
  assert.equal(empty.ok, false)
  assert.equal(empty.empty, true)
  assert.ok(empty.error.message.includes('请输入'))

  const extra = parseJsonDetailed('{"a":1} extra')
  assert.equal(extra.ok, false)
  assert.equal(extra.error.line, 1)
  assert.ok(extra.error.position >= 7)
  assert.ok(extra.error.message.includes('多余') || extra.error.message.includes('非法字符'))
})

test('转义与反转义：特殊字符可往返还原', () => {
  const raw = '{"a":"含"引号"与\\n换行\\t制表","emoji":"🚀","path":"C:\\\\temp"}'
  const escaped = escapeJsonText(raw)
  assert.ok(escaped.startsWith('"'))
  assert.ok(escaped.endsWith('"'))
  assert.ok(escaped.includes('\\"'))
  assert.ok(escaped.includes('\\n'))
  assert.ok(escaped.includes('\\\\'))
  assert.equal(unescapeJsonText(escaped), raw)
})

test('反转义：兼容无外层引号的转义文本与 Unicode 转义', () => {
  assert.equal(unescapeJsonText('{\\"a\\":1,\\"b\\":\\"x\\"}'), '{"a":1,"b":"x"}')
  assert.equal(unescapeJsonText('\\u4e2d\\u6587'), '中文')
  assert.equal(unescapeJsonText('{"a":1}'), '{"a":1}')
  assert.equal(unescapeJsonText(''), '')
})

test('高亮输出：标签类型正确且对 HTML 做安全转义', () => {
  const html = highlightJson('{"key":"<script>alert(1)</script>","n":12,"ok":true,"v":null}')
  assert.ok(html.includes('tok-key'))
  assert.ok(html.includes('tok-string'))
  assert.ok(html.includes('tok-number'))
  assert.ok(html.includes('tok-boolean'))
  assert.ok(html.includes('tok-null'))
  assert.ok(html.includes('&lt;script&gt;'))
  assert.equal(html.includes('<script>'), false)
  assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;')
})

test('辅助函数：行列换算与文本统计', () => {
  assert.deepEqual(indexToLineColumn('ab\ncd', 5), { line: 2, column: 3, lineStart: 3 })
  assert.deepEqual(getTextStats('a\nb\nc'), { characters: 5, lines: 3 })
  assert.deepEqual(getTextStats(''), { characters: 0, lines: 0 })
})
