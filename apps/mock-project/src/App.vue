<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from './components/Icon.vue'
import TreeNode from './components/TreeNode.vue'
import MarkdownView from './components/MarkdownView.vue'
import { docsApi, getAdminToken, saveAdminToken } from './api.js'

const BACKGROUND_STORAGE_KEY = 'mock-docs-background'
const BACKGROUNDS = [
  { id: 'aurora', name: '流光蓝韵', url: '/backgrounds/bg-aurora.jpg' },
  { id: 'circuit', name: '星链矩阵', url: '/backgrounds/bg-circuit.jpg' },
  { id: 'glass', name: '玻璃波浪', url: '/backgrounds/bg-glass.jpg' }
]

const tree = ref({ name: '文档库', path: '', children: [] })
const treeLoading = ref(false)
const selectedDocPath = ref('')
const selectedFolderPath = ref('')
const currentDoc = ref(null)
const docLoading = ref(false)
const editing = ref(false)
const draft = ref('')
const saving = ref(false)
const deleteBusyPath = ref('')
const toast = ref(null)
const createDialog = ref(null)
const createInput = ref(null)
const creating = ref(false)
const renameDialog = ref(null)
const renameInput = ref(null)
const renaming = ref(false)
const isAdmin = ref(false)
const activeBackgroundId = ref(BACKGROUNDS[0].id)
const docScrollRef = ref(null)
const tocHeadings = ref([])
const activeHeadingId = ref('')
let scrollRaf = null
const authDialog = ref(false)
const authInput = ref(null)
const authToken = ref('')
const authError = ref('')
const verifying = ref(false)
let toastTimer = null

const totalDocCount = computed(() => countDocs(tree.value.children))
const activeBackground = computed(
  () =>
    BACKGROUNDS.find((item) => item.id === activeBackgroundId.value) ||
    BACKGROUNDS[0]
)

function selectBackground(id) {
  if (!BACKGROUNDS.some((item) => item.id === id)) {
    return
  }
  activeBackgroundId.value = id
  try {
    localStorage.setItem(BACKGROUND_STORAGE_KEY, id)
  } catch {
    // 忽略本地存储不可用的情况
  }
}

function restoreBackground() {
  try {
    const stored = localStorage.getItem(BACKGROUND_STORAGE_KEY)
    if (stored && BACKGROUNDS.some((item) => item.id === stored)) {
      activeBackgroundId.value = stored
    }
  } catch {
    // 忽略本地存储不可用的情况
  }
}
const currentDocNode = computed(() =>
  currentDoc.value
    ? { type: 'doc', name: currentDoc.value.name, path: currentDoc.value.path }
    : null
)
const activeFolderPath = computed(() =>
  selectedDocPath.value ? '' : selectedFolderPath.value
)
const folderDisplayName = computed(() => {
  if (!selectedFolderPath.value) {
    return '文档库'
  }
  return selectedFolderPath.value.split('/').pop()
})
const createPreviewPath = computed(() => {
  const dialog = createDialog.value
  if (!dialog) {
    return ''
  }
  const parent = (dialog.parentPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
  const name = (dialog.name || '').trim()
  if (!name) {
    return parent ? `${parent}/...` : '...'
  }
  const fileName =
    dialog.type === 'doc' && !/\.md$/i.test(name) ? `${name}.md` : name
  return parent ? `${parent}/${fileName}` : fileName
})
const selectedFolderNode = computed(() =>
  selectedFolderPath.value
    ? findTreeNode(tree.value.children, selectedFolderPath.value)
    : null
)
const renamePreviewPath = computed(() => {
  const dialog = renameDialog.value
  if (!dialog) {
    return ''
  }
  const parent = dialog.path.includes('/')
    ? dialog.path.slice(0, dialog.path.lastIndexOf('/'))
    : ''
  const name = (dialog.name || '').trim()
  if (!name) {
    return parent ? `${parent}/...` : '...'
  }
  return parent ? `${parent}/${name}` : name
})
const tocRootLevel = computed(() => {
  if (!tocHeadings.value.length) {
    return 1
  }
  return Math.min(...tocHeadings.value.map((item) => item.level))
})
const showToc = computed(
  () => Boolean(currentDoc.value) && !editing.value && tocHeadings.value.length > 0
)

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

function countDocs(nodes) {
  return (nodes || []).reduce(
    (total, node) =>
      total + (node.type === 'doc' ? 1 : countDocs(node.children)),
    0
  )
}

function findTreeNode(nodes, targetPath) {
  for (const node of nodes || []) {
    if (node.path === targetPath) {
      return node
    }
    if (node.children) {
      const found = findTreeNode(node.children, targetPath)
      if (found) {
        return found
      }
    }
  }
  return null
}

function parentPathOf(path) {
  if (!path || !path.includes('/')) {
    return ''
  }
  return path.slice(0, path.lastIndexOf('/'))
}

function formatTime(ms) {
  if (!ms) {
    return ''
  }
  return new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function showToast(message, type = 'success') {
  toast.value = { message, type }
  if (toastTimer) {
    clearTimeout(toastTimer)
  }
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 2600)
}

function handleApiError(err) {
  if (err && (err.status === 401 || err.status === 403)) {
    saveAdminToken('')
    isAdmin.value = false
    editing.value = false
    draft.value = ''
    createDialog.value = null
    renameDialog.value = null
  }
  showToast(err?.message || '操作失败', 'error')
}

async function verifyStoredAdmin() {
  const token = getAdminToken()
  if (!token) {
    isAdmin.value = false
    return
  }
  try {
    await docsApi.verifyAdmin(token)
    isAdmin.value = true
  } catch {
    saveAdminToken('')
    isAdmin.value = false
  }
}

function openAuthDialog() {
  authToken.value = ''
  authError.value = ''
  authDialog.value = true
  nextTick(() => {
    authInput.value?.focus()
  })
}

function closeAuthDialog() {
  if (verifying.value) {
    return
  }
  authDialog.value = false
}

async function submitAuth() {
  const token = authToken.value.trim()
  if (!token) {
    authError.value = '请输入管理口令'
    return
  }
  verifying.value = true
  authError.value = ''
  try {
    await docsApi.verifyAdmin(token)
    saveAdminToken(token)
    isAdmin.value = true
    authDialog.value = false
    authToken.value = ''
    showToast('已解锁编辑权限')
  } catch (err) {
    authError.value = err.message || '口令不正确'
  } finally {
    verifying.value = false
  }
}

function lockAdmin() {
  if (
    editing.value &&
    !window.confirm('当前有未保存的修改，确定退出编辑模式吗？')
  ) {
    return
  }
  saveAdminToken('')
  isAdmin.value = false
  editing.value = false
  draft.value = ''
  createDialog.value = null
  renameDialog.value = null
  showToast('已退出编辑，当前为只读模式')
}

async function loadTree() {
  treeLoading.value = true
  try {
    tree.value = await docsApi.getTree()
  } catch (err) {
    showToast(err.message, 'error')
  } finally {
    treeLoading.value = false
  }
}

async function loadDoc(path, { openEdit = false } = {}) {
  docLoading.value = true
  tocHeadings.value = []
  activeHeadingId.value = ''
  try {
    const data = await docsApi.getFile(path)
    currentDoc.value = data
    selectedDocPath.value = data.path
    selectedFolderPath.value = parentPathOf(data.path)
    editing.value = openEdit
    draft.value = openEdit ? data.content : ''
  } catch (err) {
    showToast(err.message, 'error')
  } finally {
    docLoading.value = false
  }
}

function handleSelectDoc(node) {
  if (selectedDocPath.value === node.path && currentDoc.value) {
    return
  }
  loadDoc(node.path)
}

function handleSelectFolder(node) {
  selectedDocPath.value = ''
  selectedFolderPath.value = node.path
  currentDoc.value = null
  editing.value = false
  draft.value = ''
}

function selectRoot() {
  selectedDocPath.value = ''
  selectedFolderPath.value = ''
  currentDoc.value = null
  editing.value = false
  draft.value = ''
}

function openCreateDialog(type) {
  if (!isAdmin.value) {
    openAuthDialog()
    return
  }
  createDialog.value = {
    type,
    parentPath: selectedFolderPath.value || '',
    name: ''
  }
  nextTick(() => {
    createInput.value?.focus()
  })
}

function closeCreateDialog() {
  if (creating.value) {
    return
  }
  createDialog.value = null
}

async function submitCreate() {
  const dialog = createDialog.value
  if (!dialog || creating.value) {
    return
  }
  const name = dialog.name.trim()
  if (!name) {
    showToast('请输入名称', 'error')
    return
  }
  if (/[\\/:*?"<>|]/.test(name)) {
    showToast('名称不能包含 \\ / : * ? " < > |', 'error')
    return
  }

  const parent = (dialog.parentPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
  const fullPath = parent ? `${parent}/${name}` : name
  creating.value = true

  try {
    if (dialog.type === 'folder') {
      const data = await docsApi.createFolder(fullPath)
      await loadTree()
      selectedDocPath.value = ''
      currentDoc.value = null
      editing.value = false
      draft.value = ''
      selectedFolderPath.value = data.path
      createDialog.value = null
      showToast('目录已创建')
    } else {
      const docName = name.replace(/\.md$/i, '')
      const docPath = `${parent ? `${parent}/` : ''}${docName}.md`
      const starter = `# ${docName}\n\n> 在这里记录接口说明、调试步骤与常见问题。\n\n## 说明\n\n`
      const data = await docsApi.saveFile(docPath, starter)
      await loadTree()
      await loadDoc(data.path, { openEdit: true })
      createDialog.value = null
      showToast('文档已创建，可直接编辑')
    }
  } catch (err) {
    handleApiError(err)
  } finally {
    creating.value = false
  }
}

function openRenameDialog(node) {
  if (!isAdmin.value) {
    openAuthDialog()
    return
  }
  if (!node || node.type !== 'folder') {
    return
  }
  renameDialog.value = { path: node.path, name: node.name }
  nextTick(() => {
    renameInput.value?.focus()
    renameInput.value?.select()
  })
}

function closeRenameDialog() {
  if (renaming.value) {
    return
  }
  renameDialog.value = null
}

async function submitRename() {
  const dialog = renameDialog.value
  if (!dialog || renaming.value) {
    return
  }
  const newName = dialog.name.trim()
  if (!newName) {
    showToast('请输入目录名称', 'error')
    return
  }
  if (/[\\/:*?"<>|]/.test(newName)) {
    showToast('目录名称不能包含 \\ / : * ? " < > |', 'error')
    return
  }
  if (newName === dialog.path.split('/').pop()) {
    renameDialog.value = null
    return
  }

  const oldPath = dialog.path
  renaming.value = true
  try {
    const data = await docsApi.renameFolder(oldPath, newName)
    const newPath = data.path
    const remapPath = (value) => {
      if (value === oldPath) {
        return newPath
      }
      if (value.startsWith(`${oldPath}/`)) {
        return `${newPath}${value.slice(oldPath.length)}`
      }
      return value
    }

    if (selectedDocPath.value) {
      const updatedDocPath = remapPath(selectedDocPath.value)
      if (updatedDocPath !== selectedDocPath.value) {
        selectedDocPath.value = updatedDocPath
        if (currentDoc.value) {
          currentDoc.value = { ...currentDoc.value, path: updatedDocPath }
        }
      }
    }
    if (selectedFolderPath.value) {
      selectedFolderPath.value = remapPath(selectedFolderPath.value)
    }

    await loadTree()
    renameDialog.value = null
    showToast('目录已重命名')
  } catch (err) {
    handleApiError(err)
  } finally {
    renaming.value = false
  }
}

function startEdit() {
  if (!currentDoc.value || !isAdmin.value) {
    return
  }
  draft.value = currentDoc.value.content
  editing.value = true
}

function cancelEdit() {
  editing.value = false
  draft.value = ''
}

async function saveDoc() {
  if (!currentDoc.value || saving.value) {
    return
  }
  saving.value = true
  try {
    const data = await docsApi.saveFile(currentDoc.value.path, draft.value)
    currentDoc.value = {
      ...currentDoc.value,
      content: draft.value,
      mtime: data.mtime,
      name: data.name
    }
    editing.value = false
    draft.value = ''
    await loadTree()
    showToast('文档已保存')
  } catch (err) {
    handleApiError(err)
  } finally {
    saving.value = false
  }
}

async function handleDelete(node) {
  if (!node || deleteBusyPath.value) {
    return
  }
  if (!isAdmin.value) {
    openAuthDialog()
    return
  }
  if (node.type === 'folder') {
    const docCount = countDocs(node.children)
    if (docCount > 0) {
      showToast(
        `该目录下存在 ${docCount} 篇文档，请先删除文档后再删除目录`,
        'error'
      )
      return
    }
  }

  const label =
    node.type === 'folder'
      ? `目录「${node.name}」及其下所有内容`
      : `文档「${node.name}」`
  if (!window.confirm(`确定删除${label}吗？此操作会同步删除磁盘文件。`)) {
    return
  }

  deleteBusyPath.value = node.path
  try {
    await docsApi.deleteNode(node.path)
    if (
      selectedDocPath.value === node.path ||
      selectedDocPath.value.startsWith(`${node.path}/`)
    ) {
      selectedDocPath.value = ''
      currentDoc.value = null
      editing.value = false
      draft.value = ''
    }
    if (
      selectedFolderPath.value === node.path ||
      selectedFolderPath.value.startsWith(`${node.path}/`)
    ) {
      selectedFolderPath.value = ''
    }
    await loadTree()
    showToast('已删除')
  } catch (err) {
    handleApiError(err)
  } finally {
    deleteBusyPath.value = ''
  }
}

async function refreshAll() {
  if (editing.value) {
    showToast('请先保存或取消编辑后再刷新', 'error')
    return
  }
  await loadTree()
  if (selectedDocPath.value) {
    await loadDoc(selectedDocPath.value)
  }
  showToast('已刷新')
}

function handleKeydown(event) {
  if (
    (event.ctrlKey || event.metaKey) &&
    event.key.toLowerCase() === 's' &&
    editing.value
  ) {
    event.preventDefault()
    saveDoc()
    return
  }
  if (event.key === 'Escape') {
    if (createDialog.value && !creating.value) {
      createDialog.value = null
      return
    }
    if (renameDialog.value && !renaming.value) {
      renameDialog.value = null
      return
    }
    if (authDialog.value && !verifying.value) {
      authDialog.value = false
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  restoreBackground()
  loadTree()
  verifyStoredAdmin()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (toastTimer) {
    clearTimeout(toastTimer)
  }
  if (scrollRaf) {
    window.cancelAnimationFrame(scrollRaf)
    scrollRaf = null
  }
})
</script>

<template>
  <div
    class="app-shell"
    :style="{ '--app-bg-image': `url(${activeBackground.url})` }"
  >
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">
          <Icon name="book" :size="21" />
        </div>
        <div class="brand-text">
          <h1>Mock Docs</h1>
          <p>调试文档中心</p>
        </div>
      </div>

      <div class="sidebar-actions">
        <template v-if="isAdmin">
          <button class="btn btn-primary btn-sm" type="button" @click="openCreateDialog('doc')">
            <Icon name="file-plus" :size="15" />
            <span>新建文档</span>
          </button>
          <button class="btn btn-ghost btn-sm" type="button" @click="openCreateDialog('folder')">
            <Icon name="folder-plus" :size="15" />
            <span>新建目录</span>
          </button>
        </template>
        <button
          class="icon-btn"
          type="button"
          title="刷新目录"
          :disabled="treeLoading"
          @click="refreshAll"
        >
          <Icon name="refresh" :size="16" :class="{ spinning: treeLoading }" />
        </button>
      </div>

      <div class="sidebar-label">
        <span>文档目录</span>
        <span class="doc-count">{{ totalDocCount }} 篇</span>
      </div>

      <nav class="tree-panel">
        <div
          class="tree-root-row"
          :class="{ active: !selectedDocPath && selectedFolderPath === '' }"
          @click="selectRoot"
        >
          <Icon name="book" :size="16" />
          <span>全部文档</span>
        </div>

        <div v-if="treeLoading && !tree.children.length" class="tree-placeholder">
          正在加载目录…
        </div>
        <template v-else-if="tree.children.length">
          <TreeNode
            v-for="node in tree.children"
            :key="node.path"
            :node="node"
            :depth="0"
            :active-path="selectedDocPath"
            :active-folder-path="activeFolderPath"
            :can-edit="isAdmin"
            @select-doc="handleSelectDoc"
            @select-folder="handleSelectFolder"
            @rename="openRenameDialog"
            @delete="handleDelete"
          />
        </template>
        <div v-else class="tree-placeholder">
          暂无文档，点击上方按钮新建
        </div>
      </nav>

      <footer class="sidebar-footer">
        <div class="admin-row">
          <span class="footer-dot" :class="{ admin: isAdmin }"></span>
          <span class="admin-status-text">
            {{ isAdmin ? '管理员模式 · 可编辑' : '只读模式 · 仅可查看' }}
          </span>
          <button
            v-if="isAdmin"
            class="mini-btn"
            type="button"
            @click="lockAdmin"
          >
            退出编辑
          </button>
          <button
            v-else
            class="mini-btn primary"
            type="button"
            @click="openAuthDialog"
          >
            <Icon name="lock" :size="12" />
            <span>编辑解锁</span>
          </button>
        </div>
        <div class="bg-switcher">
          <span class="bg-switcher-label">背景</span>
          <div class="bg-options">
            <button
              v-for="background in BACKGROUNDS"
              :key="background.id"
              type="button"
              class="bg-option"
              :class="{ active: activeBackgroundId === background.id }"
              :title="`${background.name}（可替换 public/backgrounds 下同名图片）`"
              :aria-label="background.name"
              :style="{ backgroundImage: `url(${background.url})` }"
              @click="selectBackground(background.id)"
            ></button>
          </div>
        </div>
        <div class="footer-path">保存目录：apps/mock-project/docs</div>
      </footer>
    </aside>

    <main class="workspace">
      <template v-if="currentDoc || docLoading">
        <header class="doc-toolbar">
          <div class="doc-heading">
            <div class="doc-title-row">
              <h2>{{ currentDoc?.name || '加载中…' }}</h2>
              <span v-if="editing" class="editing-badge">编辑中</span>
            </div>
            <p v-if="currentDoc" class="doc-path">
              {{ currentDoc.path }}
              <span class="path-dot">·</span>
              更新于 {{ formatTime(currentDoc.mtime) }}
            </p>
          </div>

          <div v-if="currentDoc" class="doc-actions">
            <template v-if="isAdmin">
              <template v-if="!editing">
                <button class="btn btn-soft" type="button" @click="startEdit">
                  <Icon name="edit" :size="15" />
                  <span>编辑</span>
                </button>
                <button
                  class="icon-btn danger"
                  type="button"
                  title="删除文档"
                  @click="handleDelete(currentDocNode)"
                >
                  <Icon name="trash" :size="16" />
                </button>
              </template>
              <template v-else>
                <button
                  class="btn btn-ghost"
                  type="button"
                  :disabled="saving"
                  @click="cancelEdit"
                >
                  取消
                </button>
                <button
                  class="btn btn-primary"
                  type="button"
                  :disabled="saving"
                  @click="saveDoc"
                >
                  <Icon name="save" :size="15" />
                  <span>{{ saving ? '保存中…' : '保存' }}</span>
                </button>
              </template>
            </template>
            <span v-else class="readonly-badge">
              <Icon name="lock" :size="13" />
              <span>只读模式</span>
            </span>
          </div>
        </header>

        <div
          ref="docScrollRef"
          class="doc-scroll"
          :class="{ 'editing-mode': editing }"
          @scroll.passive="handleDocScroll"
        >
          <div v-if="docLoading" class="doc-loading">
            <span class="spinner"></span>
            <span>正在打开文档…</span>
          </div>
          <div
            v-else-if="currentDoc"
            class="doc-layout"
            :class="{ 'is-editing': editing }"
          >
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

            <article class="doc-paper" :class="{ 'is-editing': editing }">
              <div v-if="editing" class="editor-wrap">
                <textarea
                  v-model="draft"
                  class="md-editor"
                  spellcheck="false"
                  placeholder="使用 Markdown 编写调试文档…"
                ></textarea>
                <div class="editor-status">
                  <span>支持 Markdown 语法 · 自动保存至对应目录</span>
                  <span>{{ draft.length }} 字符 · Ctrl + S 保存</span>
                </div>
              </div>
              <MarkdownView
                v-else
                :content="currentDoc.content"
                @headings="handleHeadings"
              />
            </article>
          </div>
        </div>
      </template>

      <section v-else class="empty-state">
        <div class="empty-art">
          <Icon :name="selectedFolderPath ? 'folder' : 'book'" :size="36" />
        </div>
        <h2>{{ selectedFolderPath ? folderDisplayName : '欢迎使用 Mock Docs' }}</h2>
        <p v-if="selectedFolderPath">
          当前目录：{{ selectedFolderPath }}
          <br />
          在此目录下新建文档或子目录，或从左侧选择已有文档查看。
        </p>
        <p v-else>
          集中管理各项目的调试文档，支持 Markdown 可视化阅读与在线编辑。
          <br />
          从左侧选择一篇文档，或直接新建目录与文档。
        </p>
        <div v-if="isAdmin" class="empty-actions">
          <button class="btn btn-primary" type="button" @click="openCreateDialog('doc')">
            <Icon name="file-plus" :size="16" />
            <span>新建文档</span>
          </button>
          <button class="btn btn-ghost" type="button" @click="openCreateDialog('folder')">
            <Icon name="folder-plus" :size="16" />
            <span>新建目录</span>
          </button>
        </div>
        <div v-if="isAdmin && selectedFolderPath" class="empty-folder-actions">
          <button
            class="btn btn-ghost btn-sm"
            type="button"
            :disabled="!selectedFolderNode"
            @click="openRenameDialog(selectedFolderNode)"
          >
            <Icon name="edit" :size="14" />
            <span>重命名目录</span>
          </button>
          <button
            class="btn btn-ghost btn-sm btn-danger"
            type="button"
            :disabled="!selectedFolderNode"
            @click="handleDelete(selectedFolderNode)"
          >
            <Icon name="trash" :size="14" />
            <span>删除目录</span>
          </button>
        </div>
        <div v-if="!isAdmin" class="readonly-tip">
          <Icon name="lock" :size="14" />
          <span>当前为只读模式，仅可查看文档</span>
          <button class="link-btn" type="button" @click="openAuthDialog">
            管理员登录
          </button>
        </div>
      </section>
    </main>

    <transition name="modal">
      <div
        v-if="createDialog"
        class="modal-backdrop"
        @click.self="closeCreateDialog"
      >
        <form class="modal-card" @submit.prevent="submitCreate">
          <div class="modal-head">
            <div class="modal-icon">
              <Icon
                :name="createDialog.type === 'folder' ? 'folder-plus' : 'file-plus'"
                :size="20"
              />
            </div>
            <div class="modal-title">
              <h3>{{ createDialog.type === 'folder' ? '新建目录' : '新建文档' }}</h3>
              <p>
                {{
                  createDialog.type === 'folder'
                    ? '创建新的目录结构，支持直接输入多级父目录'
                    : '在指定目录下创建 Markdown 文档，创建后可立即编辑'
                }}
              </p>
            </div>
            <button
              class="icon-btn"
              type="button"
              title="关闭"
              @click="closeCreateDialog"
            >
              <Icon name="close" :size="16" />
            </button>
          </div>

          <div class="modal-body">
            <label class="field">
              <span>所属目录（可留空）</span>
              <input
                v-model="createDialog.parentPath"
                type="text"
                placeholder="留空表示根目录，可输入多级目录，如 TMS/Device"
              />
            </label>

            <label class="field">
              <span>{{ createDialog.type === 'folder' ? '目录名称' : '文档名称' }}</span>
              <div class="input-with-suffix">
                <input
                  ref="createInput"
                  v-model="createDialog.name"
                  type="text"
                  :placeholder="createDialog.type === 'folder' ? '例如：Device' : '例如：接口调试记录'"
                />
                <span v-if="createDialog.type === 'doc'" class="input-suffix">.md</span>
              </div>
            </label>

            <p class="create-preview">
              将创建：<code>{{ createPreviewPath }}</code>
            </p>
          </div>

          <div class="modal-actions">
            <button
              class="btn btn-ghost"
              type="button"
              :disabled="creating"
              @click="closeCreateDialog"
            >
              取消
            </button>
            <button class="btn btn-primary" type="submit" :disabled="creating">
              {{ creating ? '创建中…' : '确认创建' }}
            </button>
          </div>
        </form>
      </div>
    </transition>

    <transition name="modal">
      <div
        v-if="renameDialog"
        class="modal-backdrop"
        @click.self="closeRenameDialog"
      >
        <form class="modal-card" @submit.prevent="submitRename">
          <div class="modal-head">
            <div class="modal-icon">
              <Icon name="edit" :size="20" />
            </div>
            <div class="modal-title">
              <h3>重命名目录</h3>
              <p>仅修改当前目录名称，目录下的文档路径会同步更新</p>
            </div>
            <button
              class="icon-btn"
              type="button"
              title="关闭"
              @click="closeRenameDialog"
            >
              <Icon name="close" :size="16" />
            </button>
          </div>

          <div class="modal-body">
            <div class="field">
              <span>当前目录</span>
              <div class="create-preview">
                <code>{{ renameDialog.path }}</code>
              </div>
            </div>

            <label class="field">
              <span>新目录名称</span>
              <input
                ref="renameInput"
                v-model="renameDialog.name"
                type="text"
                placeholder="请输入新的目录名称"
              />
            </label>

            <p class="create-preview">
              重命名为：<code>{{ renamePreviewPath }}</code>
            </p>
          </div>

          <div class="modal-actions">
            <button
              class="btn btn-ghost"
              type="button"
              :disabled="renaming"
              @click="closeRenameDialog"
            >
              取消
            </button>
            <button class="btn btn-primary" type="submit" :disabled="renaming">
              {{ renaming ? '保存中…' : '确认修改' }}
            </button>
          </div>
        </form>
      </div>
    </transition>

    <transition name="modal">
      <div
        v-if="authDialog"
        class="modal-backdrop"
        @click.self="closeAuthDialog"
      >
        <form class="modal-card" @submit.prevent="submitAuth">
          <div class="modal-head">
            <div class="modal-icon">
              <Icon name="lock" :size="20" />
            </div>
            <div class="modal-title">
              <h3>管理员登录</h3>
              <p>输入管理口令后可在当前浏览器编辑文档，其他访客仅可查看</p>
            </div>
            <button
              class="icon-btn"
              type="button"
              title="关闭"
              @click="closeAuthDialog"
            >
              <Icon name="close" :size="16" />
            </button>
          </div>

          <div class="modal-body">
            <label class="field">
              <span>管理口令</span>
              <input
                ref="authInput"
                v-model="authToken"
                type="password"
                autocomplete="current-password"
                placeholder="请输入管理员编辑口令"
              />
            </label>
            <p v-if="authError" class="auth-error">{{ authError }}</p>
          </div>

          <div class="modal-actions">
            <button
              class="btn btn-ghost"
              type="button"
              :disabled="verifying"
              @click="closeAuthDialog"
            >
              取消
            </button>
            <button class="btn btn-primary" type="submit" :disabled="verifying">
              {{ verifying ? '验证中…' : '确认解锁' }}
            </button>
          </div>
        </form>
      </div>
    </transition>

    <transition name="toast">
      <div v-if="toast" class="toast" :class="toast.type">
        <Icon :name="toast.type === 'error' ? 'alert' : 'check'" :size="16" />
        <span>{{ toast.message }}</span>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.app-shell {
  position: relative;
  display: flex;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background: #eef3fb;
}

.app-shell::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: var(--app-bg-image);
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  transition: opacity 0.35s ease;
  pointer-events: none;
}

.app-shell::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 22% 14%, rgba(255, 255, 255, 0.58), transparent 58%),
    linear-gradient(180deg, rgba(245, 248, 253, 0.5), rgba(239, 244, 251, 0.68));
  pointer-events: none;
}

/* 侧边栏 */
.sidebar {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 312px;
  flex-shrink: 0;
  padding: 20px 14px 14px;
  border-right: 1px solid #e4eaf2;
  background: rgba(252, 253, 255, 0.8);
  backdrop-filter: blur(16px) saturate(1.15);
  box-shadow: 2px 0 18px rgba(31, 51, 92, 0.04);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 6px 18px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, #4169f5 0%, #6d8cff 100%);
  color: #ffffff;
  box-shadow: 0 6px 14px rgba(65, 105, 245, 0.24);
}

.brand-text h1 {
  margin: 0;
  color: #1f2a3d;
  font-size: 17px;
  font-weight: 650;
  letter-spacing: 0.2px;
}

.brand-text p {
  margin: 3px 0 0;
  color: #8a97ab;
  font-size: 12px;
}

.sidebar-actions {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 2px 16px;
}

.sidebar-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px 8px;
  color: #95a1b3;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.8px;
}

.doc-count {
  font-weight: 500;
  letter-spacing: 0;
  color: #a3aebe;
}

.tree-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 2px 12px;
}

.tree-root-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 0 12px;
  margin-bottom: 4px;
  border-radius: 9px;
  color: #46556d;
  font-size: 13.5px;
  font-weight: 550;
  cursor: pointer;
  user-select: none;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.tree-root-row:hover {
  background: #f0f4fb;
  color: #243044;
}

.tree-root-row.active {
  background: #eaf1ff;
  color: #2f5fe0;
}

.tree-placeholder {
  padding: 14px 12px;
  color: #a0adbf;
  font-size: 12.5px;
  line-height: 1.6;
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 8px 0;
  border-top: 1px solid #edf1f7;
  color: #9aa7b9;
  font-size: 11px;
}

.admin-row {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
}

.admin-status-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #7f8da1;
  font-size: 11.5px;
}

.footer-dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 50%;
  background: #b7c2d2;
  box-shadow: 0 0 0 3px rgba(148, 163, 184, 0.12);
}

.footer-dot.admin {
  background: #34c38f;
  box-shadow: 0 0 0 3px rgba(52, 195, 143, 0.14);
}

.mini-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-shrink: 0;
  height: 24px;
  padding: 0 8px;
  border: 1px solid #dfe6f0;
  border-radius: 7px;
  background: #ffffff;
  color: #66758c;
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.mini-btn:hover {
  border-color: #cbd7e8;
  background: #f5f8fc;
  color: #2f4159;
}

.mini-btn.primary {
  border-color: #d6e2ff;
  background: #eef4ff;
  color: #3560e8;
}

.mini-btn.primary:hover {
  border-color: #bfd0ff;
  background: #e5eeff;
}

.footer-path {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #a4b0c1;
  font-size: 10.5px;
}

.bg-switcher {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bg-switcher-label {
  color: #9aa7b9;
  font-size: 11px;
}

.bg-options {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.bg-option {
  width: 36px;
  height: 24px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 7px;
  background-color: #eaf0f9;
  background-size: cover;
  background-position: center;
  box-shadow: inset 0 0 0 1px rgba(31, 51, 92, 0.08);
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.bg-option:hover {
  transform: translateY(-1px);
  border-color: #b9ccfa;
}

.bg-option.active {
  border-color: #4169f5;
  box-shadow: 0 0 0 2px rgba(65, 105, 245, 0.18);
}

/* 工作区 */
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

.editing-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eef3ff;
  color: #3b6cf6;
  font-size: 11px;
  font-weight: 600;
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
  padding: 24px 32px 36px;
}

.doc-scroll.editing-mode {
  overflow: hidden;
}

.doc-layout {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 22px;
  max-width: 1180px;
  margin: 0 auto;
}

.doc-layout.is-editing {
  height: 100%;
}

.doc-layout.is-editing .doc-paper {
  flex: 1;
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
  max-width: 940px;
  margin: 0;
  padding: 34px 44px 42px;
  border: 1px solid #e8eef6;
  border-radius: 18px;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(20, 40, 80, 0.03),
    0 12px 32px rgba(31, 51, 92, 0.05);
}

.doc-paper.is-editing {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 0;
  overflow: hidden;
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
  animation: spin 0.8s linear infinite;
}

.editor-wrap {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
}

.md-editor {
  flex: 1;
  min-height: 0;
  width: 100%;
  padding: 28px 36px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: #2b3648;
  font-family: "JetBrains Mono", "Cascadia Code", "SFMono-Regular", Consolas,
    "Liberation Mono", monospace;
  font-size: 13.5px;
  line-height: 1.85;
}

.md-editor::placeholder {
  color: #aab5c5;
}

.editor-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 24px;
  border-top: 1px solid #edf1f7;
  background: #fafbfd;
  color: #93a0b3;
  font-size: 12px;
}

/* 空状态 */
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
  margin: 0 0 24px;
  max-width: 460px;
  color: #8290a4;
  font-size: 13.5px;
  line-height: 1.8;
}

.empty-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.empty-folder-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}

.empty-folder-actions .btn-danger:hover:not(:disabled) {
  border-color: #f6d0d0;
  background: #fdf1f1;
  color: #dc4c4c;
}

.readonly-tip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-top: 16px;
  padding: 8px 12px;
  border: 1px solid #e6ecf4;
  border-radius: 10px;
  background: #fafbfd;
  color: #8b98ab;
  font-size: 12.5px;
}

.link-btn {
  padding: 0;
  border: none;
  background: transparent;
  color: #4169f5;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
}

.link-btn:hover {
  text-decoration: underline;
}

/* 通用按钮 */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 550;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.btn:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

.btn-sm {
  height: 32px;
  padding: 0 10px;
  border-radius: 9px;
  font-size: 12.5px;
}

.btn-primary {
  background: linear-gradient(135deg, #4169f5 0%, #5d82ff 100%);
  color: #ffffff;
  box-shadow: 0 5px 12px rgba(65, 105, 245, 0.22);
}

.btn-primary:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 7px 16px rgba(65, 105, 245, 0.28);
}

.btn-soft {
  border-color: #dbe5ff;
  background: #f0f5ff;
  color: #3560e8;
}

.btn-soft:hover:not(:disabled) {
  border-color: #bfd0ff;
  background: #e7efff;
}

.btn-ghost {
  border-color: #e0e7f1;
  background: #ffffff;
  color: #506077;
}

.btn-ghost:hover:not(:disabled) {
  border-color: #cdd8e8;
  background: #f7f9fc;
  color: #263449;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  padding: 0;
  border: 1px solid #e0e7f1;
  border-radius: 9px;
  background: #ffffff;
  color: #6b7b91;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.icon-btn:hover:not(:disabled) {
  border-color: #cdd8e8;
  background: #f5f8fc;
  color: #2f4159;
}

.icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.icon-btn.danger:hover:not(:disabled) {
  border-color: #f6d0d0;
  background: #fdf1f1;
  color: #dc4c4c;
}

.spinning {
  animation: spin 0.9s linear infinite;
}

/* 弹窗 */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(25, 38, 61, 0.32);
  backdrop-filter: blur(3px);
}

.modal-card {
  width: min(480px, 100%);
  border: 1px solid #e7edf6;
  border-radius: 18px;
  background: #ffffff;
  box-shadow: 0 24px 64px rgba(21, 37, 68, 0.2);
  overflow: hidden;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 20px 20px 12px;
}

.modal-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 12px;
  background: #eef3ff;
  color: #4169f5;
}

.modal-title {
  flex: 1;
  min-width: 0;
}

.modal-title h3 {
  margin: 1px 0 4px;
  color: #1f2c40;
  font-size: 16px;
  font-weight: 650;
}

.modal-title p {
  margin: 0;
  color: #8a97ab;
  font-size: 12px;
  line-height: 1.5;
}

.modal-body {
  display: grid;
  gap: 15px;
  padding: 12px 20px 4px;
}

.field {
  display: grid;
  gap: 6px;
}

.field > span {
  color: #5d6c82;
  font-size: 12.5px;
  font-weight: 550;
}

.field input {
  width: 100%;
  height: 38px;
  padding: 0 12px;
  border: 1px solid #dfe6f0;
  border-radius: 10px;
  outline: none;
  background: #fbfcfe;
  color: #263449;
  font-family: inherit;
  font-size: 13.5px;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    background-color 0.16s ease;
}

.field input::placeholder {
  color: #a8b3c3;
}

.field input:focus {
  border-color: #8fabff;
  background: #ffffff;
  box-shadow: 0 0 0 3px rgba(65, 105, 245, 0.12);
}

.input-with-suffix {
  position: relative;
}

.input-with-suffix input {
  padding-right: 44px;
}

.input-suffix {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: #9aa7b9;
  font-size: 12.5px;
  pointer-events: none;
}

.create-preview {
  margin: 0;
  padding: 9px 11px;
  border-radius: 9px;
  background: #f6f8fc;
  color: #8492a7;
  font-size: 12px;
  word-break: break-all;
}

.create-preview code {
  color: #3b5fd6;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 12px;
}

.auth-error {
  margin: -4px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: #fef4f4;
  color: #c04545;
  font-size: 12.5px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 9px;
  padding: 16px 20px 20px;
}

/* 提示消息 */
.toast {
  position: fixed;
  top: 22px;
  left: 50%;
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border: 1px solid #d9e9e2;
  border-radius: 11px;
  background: #f4fbf8;
  color: #1e7256;
  font-size: 13px;
  font-weight: 500;
  box-shadow: 0 10px 28px rgba(21, 37, 68, 0.12);
  transform: translateX(-50%);
}

.toast.error {
  border-color: #f4dada;
  background: #fef5f5;
  color: #b93c3c;
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.18s ease;
}

.modal-enter-active .modal-card,
.modal-leave-active .modal-card {
  transition: transform 0.18s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-card,
.modal-leave-to .modal-card {
  transform: translateY(8px) scale(0.98);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translate(-50%, -8px);
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 1180px) {
  .doc-toc {
    display: none;
  }
}

@media (max-width: 900px) {
  .sidebar {
    width: 258px;
  }

  .doc-toolbar {
    padding: 14px 18px;
  }

  .doc-scroll {
    padding: 18px 16px 26px;
  }

  .doc-paper {
    padding: 26px 24px 32px;
  }
}
</style>
