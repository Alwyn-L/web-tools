<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from './components/Icon.vue'
import TreeNode from './components/TreeNode.vue'
import MarkdownView from './components/MarkdownView.vue'
import { docsApi } from './api.js'

const BACKGROUND_STORAGE_KEY = 'mock-docs-background'
const BACKGROUNDS = [
  { id: 'aurora', url: '/backgrounds/bg-aurora.jpg' },
  { id: 'circuit', url: '/backgrounds/bg-circuit.jpg' },
  { id: 'glass', url: '/backgrounds/bg-glass.jpg' }
]

const tree = ref({ name: '密级文档', path: '', children: [] })
const treeLoading = ref(true)
const treeError = ref('')
const currentDoc = ref(null)
const docLoading = ref(false)
const docError = ref('')
const activeBackground = ref(BACKGROUNDS[0])
const docScrollRef = ref(null)
const tocHeadings = ref([])
const activeHeadingId = ref('')
let docRequestId = 0
let scrollRaf = null

const firstDocAvailable = computed(() => Boolean(findFirstDoc(tree.value.children)))
const tocRootLevel = computed(() => {
  if (!tocHeadings.value.length) {
    return 1
  }
  return Math.min(...tocHeadings.value.map((item) => item.level))
})
const showToc = computed(
  () => Boolean(currentDoc.value) && tocHeadings.value.length > 0
)

function restoreBackground() {
  try {
    const stored = localStorage.getItem(BACKGROUND_STORAGE_KEY)
    const matched = BACKGROUNDS.find((item) => item.id === stored)
    if (matched) {
      activeBackground.value = matched
    }
  } catch {
    // 忽略本地存储不可用的情况
  }
}

function findFirstDoc(nodes) {
  for (const node of nodes || []) {
    if (node.type === 'doc') {
      return node
    }
    if (node.type === 'folder') {
      const found = findFirstDoc(node.children)
      if (found) {
        return found
      }
    }
  }
  return null
}

function formatTime(ms) {
  if (!ms) {
    return ''
  }
  return new Date(ms).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function tocIndent(level) {
  return `${(Math.max(1, level) - tocRootLevel.value) * 14 + 10}px`
}

function handleHeadings(headings) {
  tocHeadings.value = headings || []
  activeHeadingId.value = tocHeadings.value[0]?.id || ''
}

function scrollToHeading(id) {
  const scroller = docScrollRef.value
  if (!scroller || !id) {
    return
  }
  const target = scroller.querySelector(`#${id}`)
  if (!target) {
    return
  }
  const top =
    target.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop -
    16
  scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  activeHeadingId.value = id
}

function updateActiveHeading() {
  const scroller = docScrollRef.value
  if (!scroller || !tocHeadings.value.length) {
    return
  }
  const containerTop = scroller.getBoundingClientRect().top
  let currentId = tocHeadings.value[0].id
  for (const heading of tocHeadings.value) {
    const el = scroller.querySelector(`#${heading.id}`)
    if (!el) {
      continue
    }
    if (el.getBoundingClientRect().top - containerTop <= 120) {
      currentId = heading.id
    } else {
      break
    }
  }
  activeHeadingId.value = currentId
}

function handleDocScroll() {
  if (scrollRaf) {
    return
  }
  scrollRaf = window.requestAnimationFrame(() => {
    scrollRaf = null
    updateActiveHeading()
  })
}

async function loadDoc(path) {
  const requestId = ++docRequestId
  docLoading.value = true
  docError.value = ''
  tocHeadings.value = []
  activeHeadingId.value = ''
  try {
    const data = await docsApi.getClassifiedFile(path)
    if (requestId === docRequestId) {
      currentDoc.value = data
    }
  } catch (err) {
    if (requestId === docRequestId) {
      docError.value = err.message || '加载密级文档失败'
    }
  } finally {
    if (requestId === docRequestId) {
      docLoading.value = false
    }
  }
}

async function loadTree({ autoOpen = true } = {}) {
  treeLoading.value = true
  treeError.value = ''
  try {
    tree.value = await docsApi.getClassifiedTree()
    if (autoOpen) {
      const firstDoc = findFirstDoc(tree.value.children)
      if (firstDoc) {
        await loadDoc(firstDoc.path)
      } else {
        currentDoc.value = null
      }
    }
  } catch (err) {
    treeError.value = err.message || '加载密级目录失败'
  } finally {
    treeLoading.value = false
  }
}

function handleSelectDoc(node) {
  if (currentDoc.value?.path === node.path) {
    return
  }
  loadDoc(node.path)
}

onMounted(() => {
  document.title = '密级文档 · 安全阅读中心'
  restoreBackground()
  loadTree()
})

onBeforeUnmount(() => {
  document.title = 'Mock Docs · 调试文档中心'
  if (scrollRaf) {
    window.cancelAnimationFrame(scrollRaf)
    scrollRaf = null
  }
})
</script>

<template>
  <div
    class="classified-shell"
    :style="{ '--app-bg-image': `url(${activeBackground.url})` }"
  >
    <aside class="sidebar">
      <nav class="tree-panel" aria-label="密级文档目录">
        <div v-if="treeLoading && !tree.children.length" class="tree-placeholder">
          正在加载目录…
        </div>
        <div v-else-if="treeError" class="sidebar-error">
          <span>{{ treeError }}</span>
          <button class="retry-btn" type="button" @click="loadTree()">
            重试
          </button>
        </div>
        <template v-else-if="tree.children.length">
          <TreeNode
            v-for="node in tree.children"
            :key="node.path"
            :node="node"
            :depth="0"
            :active-path="currentDoc?.path || ''"
            active-folder-path=""
            :can-edit="false"
            @select-doc="handleSelectDoc"
          />
        </template>
        <div v-else class="tree-placeholder">暂无密级文档</div>
      </nav>
    </aside>

    <main class="workspace">
      <template v-if="currentDoc || docLoading">
        <header class="doc-toolbar">
          <div class="doc-heading">
            <div class="doc-title-row">
              <h2>{{ currentDoc?.name || '加载中…' }}</h2>
            </div>
            <p v-if="currentDoc" class="doc-path">
              密级文档 / {{ currentDoc.path }}
              <span class="path-dot">·</span>
              更新于 {{ formatTime(currentDoc.mtime) }}
            </p>
          </div>
          <div class="doc-actions">
            <span class="readonly-badge">
              <Icon name="lock" :size="13" />
              <span>只读模式</span>
            </span>
          </div>
        </header>

        <div
          ref="docScrollRef"
          class="doc-scroll"
          @scroll.passive="handleDocScroll"
        >
          <div v-if="docError" class="doc-error" role="alert">
            <Icon name="alert" :size="15" />
            <span>{{ docError }}</span>
          </div>
          <div v-if="docLoading && !currentDoc" class="doc-loading">
            <span class="spinner"></span>
            <span>正在打开文档…</span>
          </div>
          <div v-else-if="currentDoc" class="doc-layout">
            <aside v-if="showToc" class="doc-toc">
              <div class="doc-toc-title">文档目录</div>
              <nav class="doc-toc-list">
                <button
                  v-for="heading in tocHeadings"
                  :key="heading.id"
                  type="button"
                  class="doc-toc-item"
                  :class="{ active: activeHeadingId === heading.id }"
                  :style="{ paddingLeft: tocIndent(heading.level) }"
                  :title="heading.text"
                  @click="scrollToHeading(heading.id)"
                >
                  {{ heading.text }}
                </button>
              </nav>
            </aside>
            <article class="doc-paper">
              <MarkdownView
                :content="currentDoc.content"
                @headings="handleHeadings"
              />
            </article>
          </div>
        </div>
      </template>

      <section v-else class="empty-state">
        <div v-if="docError" class="doc-error empty-error" role="alert">
          <Icon name="alert" :size="15" />
          <span>{{ docError }}</span>
        </div>
        <div class="empty-art">
          <Icon name="lock" :size="34" />
        </div>
        <h2>
          {{
            firstDocAvailable ? '请选择左侧密级文档' : '暂无可阅读的密级文档'
          }}
        </h2>
        <p v-if="!firstDocAvailable">
          请将 Markdown 文档放入
          <code>apps/mock-project/docs/密级文档/</code>
          目录后刷新页面，主界面不会显示这些文档。
        </p>
        <p v-else>从左侧目录中选择一篇密级文档开始只读阅读。</p>
      </section>
    </main>
  </div>
</template>

<style scoped>
.classified-shell {
  position: relative;
  display: flex;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background: #eef3fb;
}

.classified-shell::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: var(--app-bg-image);
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  pointer-events: none;
}

.classified-shell::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 22% 14%, rgba(255, 255, 255, 0.58), transparent 58%),
    linear-gradient(180deg, rgba(245, 248, 253, 0.5), rgba(239, 244, 251, 0.68));
  pointer-events: none;
}

.sidebar {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 312px;
  flex-shrink: 0;
  min-height: 0;
  padding: 20px 14px 14px;
  border-right: 1px solid #e4eaf2;
  background: rgba(252, 253, 255, 0.8);
  backdrop-filter: blur(16px) saturate(1.15);
  box-shadow: 2px 0 18px rgba(31, 51, 92, 0.04);
}

.tree-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 2px 12px;
}

.tree-placeholder {
  padding: 14px 12px;
  color: #a0adbf;
  font-size: 12.5px;
  line-height: 1.6;
}

.sidebar-error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 12px;
  color: #c04a4a;
  font-size: 12.5px;
  line-height: 1.6;
}

.retry-btn {
  height: 28px;
  padding: 0 10px;
  border: 1px solid #dfe6f0;
  border-radius: 7px;
  background: #ffffff;
  color: #66758c;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.retry-btn:hover {
  border-color: #cbd7e8;
  background: #f5f8fc;
  color: #2f4159;
}

.workspace {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

.doc-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 28px;
  border-bottom: 1px solid #e6ecf4;
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(8px);
}

.doc-heading {
  min-width: 0;
}

.doc-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.doc-title-row h2 {
  margin: 0;
  color: #1e293b;
  font-size: 17px;
  font-weight: 650;
  line-height: 1.45;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.doc-path {
  margin: 5px 0 0;
  color: #93a0b3;
  font-size: 12px;
  line-height: 1.5;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.path-dot {
  margin: 0 4px;
  color: #c3ccda;
}

.doc-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.readonly-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border: 1px solid #e3e9f2;
  border-radius: 999px;
  background: #f7f9fc;
  color: #7c8ba1;
  font-size: 12px;
  font-weight: 500;
}

.doc-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 22px 24px 36px 20px;
}

.doc-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  margin: 0 0 16px;
  padding: 10px 12px;
  border: 1px solid #f4dada;
  border-radius: 10px;
  background: #fef5f5;
  color: #b93c3c;
  font-size: 12.5px;
  line-height: 1.5;
}

.empty-error {
  width: 100%;
  max-width: 460px;
  margin: 0 0 20px;
  text-align: left;
}

.doc-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 60px 0;
  color: #8c99ab;
  font-size: 13.5px;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid #dbe4f2;
  border-top-color: #4169f5;
  border-radius: 50%;
  animation: classified-spin 0.8s linear infinite;
}

@keyframes classified-spin {
  to {
    transform: rotate(360deg);
  }
}

.doc-layout {
  display: flex;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 20px;
  width: 100%;
  max-width: none;
  margin: 0;
}

.doc-toc {
  position: sticky;
  top: 0;
  width: 206px;
  flex-shrink: 0;
  max-height: calc(100vh - 150px);
  overflow-y: auto;
  padding: 14px 8px 12px;
  border: 1px solid #e8eef6;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 6px 20px rgba(31, 51, 92, 0.04);
}

.doc-toc-title {
  padding: 0 10px 10px;
  color: #95a1b3;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.8px;
}

.doc-toc-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.doc-toc-item {
  width: 100%;
  padding: 6px 10px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: #66758c;
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
  word-break: break-word;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.doc-toc-item:hover {
  background: #f2f6ff;
  color: #2f5fe0;
}

.doc-toc-item.active {
  background: #eaf1ff;
  color: #2f5fe0;
  font-weight: 600;
}

.doc-paper {
  flex: 1;
  min-width: 0;
  max-width: none;
  margin: 0;
  padding: 34px 44px 42px;
  border: 1px solid #e8eef6;
  border-radius: 18px;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(20, 40, 80, 0.03),
    0 12px 32px rgba(31, 51, 92, 0.05);
}

.empty-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px;
  text-align: center;
}

.empty-art {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 84px;
  height: 84px;
  margin-bottom: 22px;
  border: 1px solid #e3ebfa;
  border-radius: 26px;
  background: linear-gradient(145deg, #ffffff 0%, #eef4ff 100%);
  color: #4169f5;
  box-shadow:
    0 10px 24px rgba(65, 105, 245, 0.1),
    inset 0 1px 0 #ffffff;
}

.empty-state h2 {
  margin: 0 0 10px;
  color: #223047;
  font-size: 20px;
  font-weight: 650;
}

.empty-state p {
  max-width: 460px;
  margin: 0;
  color: #8290a4;
  font-size: 13.5px;
  line-height: 1.8;
}

.empty-state code {
  padding: 2px 6px;
  border-radius: 6px;
  background: #f1f5fb;
  color: #c84b70;
  font-family: "JetBrains Mono", "Cascadia Code", "SFMono-Regular", Consolas,
    monospace;
  font-size: 0.88em;
}

@media (max-width: 1100px) {
  .doc-toc {
    display: none;
  }
}

@media (max-width: 900px) {
  .sidebar {
    width: 250px;
  }

  .doc-scroll {
    padding: 20px 18px 28px;
  }

  .doc-paper {
    padding: 26px 24px 32px;
  }
}

@media (max-width: 720px) {
  .classified-shell {
    flex-direction: column;
  }

  .sidebar {
    width: 100%;
    max-height: 36vh;
    border-right: none;
    border-bottom: 1px solid #e4eaf2;
  }

  .doc-toolbar {
    padding: 13px 16px;
  }
}
</style>
