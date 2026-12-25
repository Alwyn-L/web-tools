<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from './components/Icon.vue'
import {
  escapeHtml,
  escapeJsonText,
  formatJson,
  getTextStats,
  highlightJson,
  minifyJson,
  parseJsonDetailed,
  unescapeJsonText
} from './utils/json.js'

const SAMPLE_JSON = `{
  "code": 0,
  "message": "TRANSACTION SUCCESSFUL",
  "requestId": "F219700055",
  "data": {
    "merchantId": "8551246798",
    "terminalId": "981329147",
    "amount": 100.00,
    "currency": "USD",
    "items": [
      { "name": "充值订单", "quantity": 1, "price": 100.00 },
      { "name": "手续费", "quantity": 1, "price": 0.00 }
    ],
    "customer": {
      "name": "张三",
      "vip": true,
      "remark": null
    }
  }
}`

const input = ref('')
const indent = ref('2')
const autoParse = ref(true)
const result = ref({ text: '', kind: 'empty', label: '', notice: '' })
const error = ref(null)
const copied = ref(false)
const activeAction = ref('')
let parseTimer = null
let copyTimer = null

const inputStats = computed(() => getTextStats(input.value))
const resultStats = computed(() => getTextStats(result.value.text))
const lineNumbers = computed(() => {
  const count = resultStats.value.lines
  return Array.from({ length: count }, (_, index) => index + 1)
})
const resultHtml = computed(() => {
  if (!result.value.text) {
    return ''
  }
  if (result.value.kind === 'json') {
    return highlightJson(result.value.text)
  }
  return `<span class="tok-string">${escapeHtml(result.value.text)}</span>`
})
const statusInfo = computed(() => {
  if (!input.value.trim()) {
    return { type: 'idle', text: '等待输入' }
  }
  if (error.value) {
    return {
      type: 'error',
      text: `语法错误 · 第 ${error.value.line} 行第 ${error.value.column} 列`
    }
  }
  if (result.value.kind === 'json') {
    return { type: 'ok', text: 'JSON 合法' }
  }
  if (result.value.kind === 'text') {
    return { type: 'warn', text: result.value.label || '已处理' }
  }
  return { type: 'idle', text: '等待输入' }
})
const errorCaret = computed(() => {
  if (!error.value) {
    return ''
  }
  return `${' '.repeat(Math.max(0, error.value.column - 1))}^`
})

function setResult(next) {
  result.value = next
  error.value = null
}

function setError(message) {
  error.value = {
    message,
    rawMessage: '',
    line: 1,
    column: 1,
    lineText: '',
    excerptLines: []
  }
  result.value = { text: '', kind: 'empty', label: '', notice: '' }
}

function applyParseError(parsed) {
  error.value = parsed.error
  result.value = { text: '', kind: 'empty', label: '', notice: '' }
}

/** 格式化：解析输入并以指定缩进展示 */
function runFormat({ fromAction = false } = {}) {
  if (!input.value.trim()) {
    setError('请输入或粘贴需要解析的 JSON 内容')
    return false
  }
  const parsed = parseJsonDetailed(input.value)
  if (!parsed.ok) {
    applyParseError(parsed)
    return false
  }
  setResult({
    text: formatJson(parsed.value, indent.value),
    kind: 'json',
    label: '格式化',
    notice: parsed.notice || ''
  })
  if (fromAction) {
    activeAction.value = 'format'
  }
  return true
}

/** 序列化：将结构化 JSON 压缩为单行字符串 */
function runSerialize() {
  const parsed = parseJsonDetailed(input.value)
  if (!parsed.ok) {
    applyParseError(parsed)
    return
  }
  setResult({
    text: minifyJson(parsed.value),
    kind: 'json',
    label: '序列化（单行压缩）',
    notice: parsed.notice || ''
  })
  activeAction.value = 'serialize'
}

/** 转义：把 JSON 内容转为带双引号的转义字符串字面量 */
function runEscape() {
  if (!input.value.trim()) {
    setError('请输入需要转义的 JSON 内容')
    return
  }
  const parsed = parseJsonDetailed(input.value)
  // 合法 JSON 且非自动反转义结果时，先压缩为标准单行形式再转义，避免携带多余空白
  const base =
    parsed.ok && !parsed.auto ? minifyJson(parsed.value) : input.value.trim()
  setResult({
    text: escapeJsonText(base),
    kind: 'text',
    label: '转义结果',
    notice: '已转义为 JSON 字符串字面量，可直接复制到代码或日志中'
  })
  activeAction.value = 'escape'
}

/** 反转义：还原转义字符，并在结果为合法 JSON 时自动格式化 */
function runUnescape() {
  if (!input.value.trim()) {
    setError('请输入需要反转义的文本')
    return
  }
  const unescaped = unescapeJsonText(input.value)
  const parsed = parseJsonDetailed(unescaped)
  if (parsed.ok) {
    setResult({
      text: formatJson(parsed.value, indent.value),
      kind: 'json',
      label: '反转义并格式化',
      notice: '已完成反转义并格式化为标准 JSON'
    })
  } else {
    setResult({
      text: unescaped,
      kind: 'text',
      label: '反转义结果（非合法 JSON）',
      notice: '已完成反转义，但结果不是合法 JSON，已按文本展示'
    })
  }
  activeAction.value = 'unescape'
}

function loadSample() {
  input.value = SAMPLE_JSON
  activeAction.value = 'format'
  runFormat()
}

function clearAll() {
  input.value = ''
  error.value = null
  result.value = { text: '', kind: 'empty', label: '', notice: '' }
  activeAction.value = ''
  copied.value = false
}

async function copyResult() {
  const text = result.value.text
  if (!text) {
    return
  }
  let success = false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      success = true
    }
  } catch {
    success = false
  }
  if (!success) {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      success = document.execCommand('copy')
      document.body.removeChild(textarea)
    } catch {
      success = false
    }
  }
  if (success) {
    copied.value = true
    if (copyTimer) {
      clearTimeout(copyTimer)
    }
    copyTimer = setTimeout(() => {
      copied.value = false
    }, 1800)
  }
}

// 输入或缩进变化时自动解析（带防抖，保证输入流畅）
watch([input, indent], () => {
  if (!autoParse.value) {
    return
  }
  if (parseTimer) {
    clearTimeout(parseTimer)
  }
  if (!input.value.trim()) {
    error.value = null
    result.value = { text: '', kind: 'empty', label: '', notice: '' }
    return
  }
  parseTimer = setTimeout(() => {
    runFormat()
  }, 160)
})

watch(autoParse, (enabled) => {
  if (enabled && input.value.trim()) {
    runFormat()
  }
})

/** 快捷键：Ctrl/Cmd + Enter 手动格式化 */
function handleShortcut(event) {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault()
    runFormat({ fromAction: true })
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleShortcut)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleShortcut)
  if (parseTimer) {
    clearTimeout(parseTimer)
  }
  if (copyTimer) {
    clearTimeout(copyTimer)
  }
})
</script>

<template>
  <div class="app">
    <div class="bg-glow glow-a" aria-hidden="true"></div>
    <div class="bg-glow glow-b" aria-hidden="true"></div>
    <div class="bg-grid" aria-hidden="true"></div>

    <header class="topbar">
      <div class="brand">
        <div class="brand-icon">
          <Icon name="braces" :size="24" />
        </div>
        <div class="brand-text">
          <h1>
            JSON 解析工具
            <span class="brand-badge">DEV TOOL</span>
          </h1>
          <p>格式化 · 语法校验 · 序列化压缩 · 转义 / 反转义</p>
        </div>
      </div>
      <div class="topbar-tags" aria-hidden="true">
        <span class="tag">实时解析</span>
        <span class="tag">精准错误定位</span>
        <span class="tag">本地处理</span>
      </div>
    </header>

    <main class="workspace">
      <!-- 操作功能区 -->
      <section class="action-panel" aria-label="操作功能区">
        <div class="action-group">
          <button
            type="button"
            class="btn btn-primary"
            :class="{ 'is-active': activeAction === 'format' }"
            title="解析并格式化 JSON（Ctrl/Cmd + Enter）"
            @click="runFormat({ fromAction: true })"
          >
            <Icon name="format" :size="15" />
            <span>格式化</span>
          </button>
          <button
            type="button"
            class="btn"
            :class="{ 'is-active': activeAction === 'serialize' }"
            title="将结构化 JSON 压缩为单行字符串"
            @click="runSerialize"
          >
            <Icon name="compress" :size="15" />
            <span>序列化压缩</span>
          </button>
          <button
            type="button"
            class="btn"
            :class="{ 'is-active': activeAction === 'escape' }"
            title="将 JSON 转义为带引号的字符串字面量"
            @click="runEscape"
          >
            <Icon name="escape" :size="15" />
            <span>转义</span>
          </button>
          <button
            type="button"
            class="btn"
            :class="{ 'is-active': activeAction === 'unescape' }"
            title="还原已转义的 JSON 文本"
            @click="runUnescape"
          >
            <Icon name="unescape" :size="15" />
            <span>反转义</span>
          </button>
        </div>

        <div class="action-divider" aria-hidden="true"></div>

        <div class="action-group action-options">
          <label class="option-label">
            <span>缩进</span>
            <select v-model="indent" class="indent-select" aria-label="缩进空格数">
              <option value="2">2 空格</option>
              <option value="4">4 空格</option>
            </select>
          </label>
          <label class="switch">
            <input v-model="autoParse" type="checkbox" />
            <span class="switch-track" aria-hidden="true"></span>
            <span>自动解析</span>
          </label>
        </div>

        <div class="action-group action-tools">
          <button type="button" class="btn btn-ghost" @click="loadSample">
            <Icon name="spark" :size="15" />
            <span>示例</span>
          </button>
          <button type="button" class="btn btn-ghost" @click="clearAll">
            <Icon name="trash" :size="15" />
            <span>清空</span>
          </button>
        </div>
      </section>

      <!-- 输入区 / 结果展示区 -->
      <div class="panels">
        <section class="panel input-panel" aria-label="输入区域">
          <header class="panel-head">
            <div class="panel-title">
              <span class="panel-dot input-dot"></span>
              <h2>输入区域</h2>
            </div>
            <span class="status-pill" :class="`is-${statusInfo.type}`">
              <span class="status-dot"></span>
              {{ statusInfo.text }}
            </span>
          </header>
          <div class="input-body">
            <textarea
              v-model="input"
              class="json-input"
              spellcheck="false"
              autocomplete="off"
              autocapitalize="off"
              placeholder='在此粘贴 JSON 字符串，例如：&#10;{"code":0,"message":"success","data":{"id":1}}'
              aria-label="JSON 输入框"
            ></textarea>
          </div>
          <footer class="panel-foot">
            <span>{{ inputStats.lines }} 行 · {{ inputStats.characters }} 字符</span>
            <span class="foot-hint">
              {{
                autoParse
                  ? '输入后自动解析 · 自动识别转义 JSON 字符串'
                  : '自动解析已关闭，请点击「格式化」手动解析'
              }}
            </span>
          </footer>
        </section>

        <section class="panel result-panel" aria-label="结果展示区">
          <header class="panel-head">
            <div class="panel-title">
              <span class="panel-dot result-dot"></span>
              <h2>结果展示区</h2>
              <span v-if="result.label" class="result-label">{{
                result.label
              }}</span>
            </div>
            <button
              type="button"
              class="btn btn-sm"
              :disabled="!result.text"
              @click="copyResult"
            >
              <Icon :name="copied ? 'check' : 'copy'" :size="14" />
              <span>{{ copied ? '已复制' : '复制结果' }}</span>
            </button>
          </header>

          <div class="result-body" aria-live="polite">
            <!-- 语法错误提示 -->
            <div v-if="error" class="error-card">
              <div class="error-head">
                <span class="error-icon">
                  <Icon name="alert" :size="18" />
                </span>
                <div class="error-text">
                  <strong>{{ error.message }}</strong>
                  <span class="error-location">
                    错误位置：第 {{ error.line }} 行，第
                    {{ error.column }} 列
                    <template v-if="error.position >= 0">
                      （字符下标 {{ error.position }}）
                    </template>
                  </span>
                </div>
              </div>
              <p v-if="error.rawMessage" class="error-raw">
                引擎信息：{{ error.rawMessage }}
              </p>
              <div v-if="error.excerptLines.length" class="error-excerpt">
                <div class="excerpt-title">错误上下文</div>
                <div
                  v-for="item in error.excerptLines"
                  :key="item.lineNumber"
                  class="excerpt-row"
                  :class="{ 'is-error-row': item.isErrorLine }"
                >
                  <span class="excerpt-no">{{ item.lineNumber }}</span>
                  <pre class="excerpt-code">{{
                    item.content || ' '
                  }}</pre>
                </div>
                <div class="excerpt-row caret-row">
                  <span class="excerpt-no"></span>
                  <pre class="excerpt-code caret-code">{{ errorCaret }}</pre>
                </div>
              </div>
            </div>

            <!-- 格式化 / 序列化 / 转义 / 反转义 结果 -->
            <template v-else-if="result.text">
              <div v-if="result.notice" class="notice-bar">
                <Icon name="check" :size="14" />
                <span>{{ result.notice }}</span>
              </div>
              <div class="code-viewer" :class="`kind-${result.kind}`">
                <div class="line-gutter" aria-hidden="true">
                  <span v-for="num in lineNumbers" :key="num">{{ num }}</span>
                </div>
                <pre class="code-pre"><code v-html="resultHtml"></code></pre>
              </div>
            </template>

            <!-- 空状态 -->
            <div v-else class="empty-result">
              <div class="empty-icon">
                <Icon name="braces" :size="30" />
              </div>
              <h3>等待解析 JSON</h3>
              <p>
                在左侧输入或粘贴 JSON 字符串，合法内容会自动格式化并语法高亮；语法错误将精准定位到行、列并给出提示。
              </p>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                @click="loadSample"
              >
                <Icon name="spark" :size="14" />
                <span>填入示例 JSON</span>
              </button>
            </div>
          </div>

          <footer class="panel-foot">
            <span v-if="result.text"
              >{{ resultStats.lines }} 行 · {{ resultStats.characters }} 字符</span
            >
            <span v-else>尚无结果</span>
            <span class="foot-hint">
              {{
                result.kind === 'json'
                  ? '语法高亮 · 层级缩进'
                  : result.kind === 'text'
                    ? '纯文本结果 · 可复制到代码或日志'
                    : ''
              }}
            </span>
          </footer>
        </section>
      </div>
    </main>

    <footer class="app-footer">
      所有解析与转换均在浏览器本地完成，数据不会上传服务器
    </footer>
  </div>
</template>

<style scoped>
.app {
  position: relative;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 26px 28px 18px;
  overflow: hidden;
  background:
    radial-gradient(1200px 600px at 12% -10%, rgba(91, 139, 245, 0.14), transparent 60%),
    radial-gradient(900px 520px at 92% 6%, rgba(94, 234, 212, 0.08), transparent 60%),
    #080d18;
}

.bg-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(148, 163, 184, 0.05) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 163, 184, 0.05) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.7), transparent 82%);
  pointer-events: none;
}

.bg-glow {
  position: absolute;
  border-radius: 999px;
  filter: blur(90px);
  opacity: 0.5;
  pointer-events: none;
}

.glow-a {
  width: 420px;
  height: 420px;
  top: -160px;
  left: -120px;
  background: rgba(91, 139, 245, 0.28);
}

.glow-b {
  width: 360px;
  height: 360px;
  right: -120px;
  bottom: -120px;
  background: rgba(94, 234, 212, 0.16);
}

/* 顶栏 */
.topbar {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  width: 100%;
  max-width: 1500px;
  margin: 0 auto 18px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 14px;
}

.brand-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  flex-shrink: 0;
  border: 1px solid rgba(122, 162, 247, 0.32);
  border-radius: 14px;
  background: linear-gradient(145deg, rgba(122, 162, 247, 0.22), rgba(94, 234, 212, 0.08));
  color: #a8c4ff;
  box-shadow: 0 8px 26px rgba(34, 66, 140, 0.28);
}

.brand-text h1 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 21px;
  font-weight: 650;
  letter-spacing: 0.4px;
  color: #eef3fb;
}

.brand-badge {
  padding: 2px 8px;
  border: 1px solid rgba(122, 162, 247, 0.28);
  border-radius: 999px;
  background: rgba(122, 162, 247, 0.1);
  color: #9db8f8;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.9px;
}

.brand-text p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 12.5px;
  letter-spacing: 0.2px;
}

.topbar-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.tag {
  padding: 5px 10px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.6);
  color: var(--text-sub);
  font-size: 11.5px;
  white-space: nowrap;
}

/* 主体布局 */
.workspace {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
  flex: 1;
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
}

/* 操作功能区 */
.action-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding: 12px 16px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
  background: linear-gradient(180deg, rgba(18, 28, 49, 0.88), rgba(12, 19, 35, 0.88));
  box-shadow: 0 12px 30px rgba(2, 6, 18, 0.36);
  backdrop-filter: blur(12px);
}

.action-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.action-divider {
  width: 1px;
  height: 22px;
  background: var(--border-soft);
}

.action-options {
  gap: 14px;
}

.action-tools {
  margin-left: auto;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 10px;
  background: rgba(30, 41, 64, 0.72);
  color: #c8d4e6;
  font-size: 12.5px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    color 0.18s ease,
    transform 0.18s ease,
    box-shadow 0.18s ease;
}

.btn:hover:not(:disabled) {
  border-color: rgba(122, 162, 247, 0.42);
  background: rgba(45, 62, 96, 0.78);
  color: #eef3fb;
  transform: translateY(-1px);
}

.btn:active:not(:disabled) {
  transform: translateY(0);
}

.btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.btn:focus-visible,
.indent-select:focus-visible,
.json-input:focus-visible {
  outline: 2px solid rgba(122, 162, 247, 0.65);
  outline-offset: 1px;
}

.btn-primary {
  border-color: rgba(122, 162, 247, 0.5);
  background: linear-gradient(135deg, rgba(91, 139, 245, 0.92), rgba(92, 163, 232, 0.86));
  color: #f7faff;
  box-shadow: 0 6px 18px rgba(48, 91, 196, 0.34);
}

.btn-primary:hover:not(:disabled) {
  border-color: rgba(168, 196, 255, 0.72);
  background: linear-gradient(135deg, rgba(107, 154, 255, 0.98), rgba(106, 180, 245, 0.92));
  color: #ffffff;
  box-shadow: 0 8px 22px rgba(48, 91, 196, 0.44);
}

.btn.is-active:not(.btn-primary) {
  border-color: rgba(122, 162, 247, 0.5);
  background: rgba(122, 162, 247, 0.16);
  color: #dbe8ff;
}

.btn-ghost {
  border-color: transparent;
  background: transparent;
  color: var(--text-sub);
}

.btn-ghost:hover:not(:disabled) {
  border-color: var(--border-soft);
  background: rgba(148, 163, 184, 0.08);
}

.btn-sm {
  height: 28px;
  padding: 0 10px;
  border-radius: 8px;
  font-size: 11.5px;
}

.option-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-sub);
  font-size: 12px;
}

.indent-select {
  height: 30px;
  padding: 0 24px 0 9px;
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 8px;
  background: rgba(13, 21, 38, 0.85);
  color: #cdd9ea;
  font-size: 12px;
  cursor: pointer;
}

.switch {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-sub);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.switch input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.switch-track {
  position: relative;
  width: 34px;
  height: 19px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 999px;
  background: rgba(30, 41, 64, 0.9);
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.switch-track::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: #8b9bb1;
  transition:
    transform 0.2s ease,
    background-color 0.2s ease;
}

.switch input:checked + .switch-track {
  border-color: rgba(122, 162, 247, 0.58);
  background: rgba(91, 139, 245, 0.42);
}

.switch input:checked + .switch-track::after {
  transform: translateX(15px);
  background: #eaf1ff;
}

.switch input:focus-visible + .switch-track {
  outline: 2px solid rgba(122, 162, 247, 0.6);
  outline-offset: 2px;
}

/* 输入与结果面板 */
.panels {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 14px;
  flex: 1;
  min-height: 0;
}

.panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 560px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
  background: var(--bg-panel);
  box-shadow: 0 18px 44px rgba(2, 6, 18, 0.4);
  backdrop-filter: blur(14px);
  overflow: hidden;
  transition:
    border-color 0.22s ease,
    box-shadow 0.22s ease;
}

.panel:focus-within {
  border-color: var(--border-strong);
  box-shadow:
    0 18px 44px rgba(2, 6, 18, 0.44),
    0 0 0 1px rgba(122, 162, 247, 0.14);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border-soft);
  background: rgba(11, 18, 33, 0.62);
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.panel-title h2 {
  margin: 0;
  color: #dce6f5;
  font-size: 13.5px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.panel-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.input-dot {
  background: #7aa2f7;
  box-shadow: 0 0 10px rgba(122, 162, 247, 0.7);
}

.result-dot {
  background: #5eead4;
  box-shadow: 0 0 10px rgba(94, 234, 212, 0.6);
}

.result-label {
  padding: 2px 8px;
  border: 1px solid rgba(122, 162, 247, 0.24);
  border-radius: 999px;
  background: rgba(122, 162, 247, 0.1);
  color: #a9c3ff;
  font-size: 10.5px;
  white-space: nowrap;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 70%;
  padding: 4px 10px;
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.7);
  color: var(--text-sub);
  font-size: 11.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition:
    color 0.2s ease,
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #7b8aa1;
  flex-shrink: 0;
}

.status-pill.is-ok {
  border-color: rgba(139, 212, 156, 0.32);
  background: rgba(139, 212, 156, 0.09);
  color: #a6e0b8;
}

.status-pill.is-ok .status-dot {
  background: #8bd49c;
  box-shadow: 0 0 8px rgba(139, 212, 156, 0.7);
}

.status-pill.is-error {
  border-color: rgba(247, 118, 142, 0.35);
  background: rgba(247, 118, 142, 0.1);
  color: #ff9db0;
}

.status-pill.is-error .status-dot {
  background: #f7768e;
  box-shadow: 0 0 8px rgba(247, 118, 142, 0.7);
}

.status-pill.is-warn {
  border-color: rgba(230, 192, 123, 0.32);
  background: rgba(230, 192, 123, 0.09);
  color: #ecd09b;
}

.status-pill.is-warn .status-dot {
  background: #e6c07b;
}

.input-body {
  flex: 1;
  display: flex;
  min-height: 0;
  background: rgba(8, 14, 27, 0.52);
}

.json-input {
  width: 100%;
  height: 100%;
  min-height: 440px;
  padding: 16px 18px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: #dbe6f5;
  caret-color: #7aa2f7;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.72;
  tab-size: 2;
}

.json-input::placeholder {
  color: #55647c;
}

.result-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: rgba(8, 14, 27, 0.52);
}

.notice-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 16px;
  border-bottom: 1px solid rgba(139, 212, 156, 0.16);
  background: rgba(139, 212, 156, 0.07);
  color: #a9dcb9;
  font-size: 11.5px;
}

.code-viewer {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.72;
}

.line-gutter {
  position: sticky;
  left: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  min-width: 46px;
  padding: 16px 10px 16px 12px;
  border-right: 1px solid rgba(148, 163, 184, 0.1);
  background: rgba(10, 17, 32, 0.94);
  color: #4d5d76;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.72;
  text-align: right;
  user-select: none;
}

.line-gutter span {
  display: block;
  height: 1.72em;
  line-height: 1.72em;
}

.code-pre {
  margin: 0;
  padding: 16px 18px;
  color: #cbd7e8;
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.72;
  tab-size: 2;
  white-space: pre;
  word-break: normal;
}

.code-pre code {
  font-family: inherit;
}

.code-viewer.kind-text .code-pre {
  white-space: pre-wrap;
  word-break: break-all;
}

/* JSON 语法高亮配色（低饱和科技色） */
.code-pre :deep(.tok-key) {
  color: #8fb4ff;
}

.code-pre :deep(.tok-string) {
  color: #a5d6a7;
}

.code-pre :deep(.tok-number) {
  color: #e8c58a;
}

.code-pre :deep(.tok-boolean) {
  color: #b9a8f5;
}

.code-pre :deep(.tok-null) {
  color: #8b9ab2;
  font-style: italic;
}

.code-pre :deep(.tok-punct) {
  color: #8b9ab2;
}

/* 错误提示卡片 */
.error-card {
  flex: 1;
  overflow: auto;
  padding: 16px 18px 20px;
  animation: fade-slide 0.22s ease;
}

.error-head {
  display: flex;
  align-items: flex-start;
  gap: 11px;
}

.error-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border: 1px solid rgba(247, 118, 142, 0.32);
  border-radius: 10px;
  background: rgba(247, 118, 142, 0.12);
  color: #ff9db0;
}

.error-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.error-text strong {
  color: #ffd0d9;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.45;
}

.error-location {
  color: #e39aa8;
  font-size: 12px;
}

.error-raw {
  margin: 12px 0 0;
  padding: 9px 12px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 9px;
  background: rgba(15, 23, 42, 0.6);
  color: #8fa0b8;
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.6;
  word-break: break-word;
}

.error-excerpt {
  margin-top: 14px;
  border: 1px solid rgba(247, 118, 142, 0.18);
  border-radius: 12px;
  background: rgba(12, 18, 34, 0.86);
  overflow: auto;
}

.excerpt-title {
  padding: 8px 13px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.1);
  color: var(--text-muted);
  font-size: 11px;
  letter-spacing: 0.5px;
}

.excerpt-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 2px 13px;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.7;
}

.excerpt-row.is-error-row {
  background: rgba(247, 118, 142, 0.1);
}

.excerpt-no {
  width: 26px;
  flex-shrink: 0;
  color: #5a6a82;
  text-align: right;
  user-select: none;
}

.excerpt-code {
  margin: 0;
  color: #b8c7dd;
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
  white-space: pre;
}

.is-error-row .excerpt-code {
  color: #ffc2cd;
}

.caret-row {
  padding-bottom: 8px;
}

.caret-code {
  color: #f7768e;
  font-weight: 700;
}

/* 空状态 */
.empty-result {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 36px 28px;
  text-align: center;
}

.empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 60px;
  border: 1px solid rgba(122, 162, 247, 0.24);
  border-radius: 18px;
  background: radial-gradient(circle at 30% 20%, rgba(122, 162, 247, 0.2), rgba(94, 234, 212, 0.06));
  color: #9db8f8;
}

.empty-result h3 {
  margin: 4px 0 0;
  color: #d9e4f4;
  font-size: 15px;
  font-weight: 600;
}

.empty-result p {
  max-width: 420px;
  margin: 0;
  color: var(--text-muted);
  font-size: 12.5px;
  line-height: 1.75;
}

.panel-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 16px;
  border-top: 1px solid var(--border-soft);
  background: rgba(11, 18, 33, 0.62);
  color: var(--text-muted);
  font-size: 11px;
}

.foot-hint {
  color: #8191a8;
  text-align: right;
}

.app-footer {
  position: relative;
  z-index: 1;
  padding-top: 14px;
  color: #5b6a81;
  font-size: 11px;
  text-align: center;
  letter-spacing: 0.3px;
}

@keyframes fade-slide {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 响应式：中等屏幕收窄间距 */
@media (max-width: 1180px) {
  .app {
    padding: 20px 18px 14px;
  }

  .topbar-tags {
    display: none;
  }

  .panel {
    min-height: 500px;
  }
}

/* 响应式：小屏纵向堆叠 */
@media (max-width: 900px) {
  .app {
    padding: 16px 12px 12px;
  }

  .topbar {
    margin-bottom: 12px;
  }

  .brand-icon {
    width: 40px;
    height: 40px;
    border-radius: 12px;
  }

  .brand-text h1 {
    font-size: 18px;
  }

  .brand-text p {
    font-size: 11.5px;
  }

  .action-panel {
    padding: 10px 12px;
    gap: 8px 10px;
  }

  .action-divider {
    display: none;
  }

  .action-tools {
    margin-left: 0;
  }

  .panels {
    grid-template-columns: minmax(0, 1fr);
  }

  .panel {
    min-height: 0;
  }

  .json-input {
    min-height: 260px;
    max-height: 44vh;
  }

  .result-body {
    min-height: 300px;
    max-height: 60vh;
  }
}

@media (max-width: 520px) {
  .btn {
    height: 32px;
    padding: 0 10px;
    font-size: 12px;
  }

  .action-group {
    gap: 6px;
  }

  .panel-head {
    padding: 10px 12px;
  }

  .panel-foot {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 8px 12px;
  }

  .foot-hint {
    text-align: left;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
