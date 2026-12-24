<script setup>
import { ref } from 'vue'
import Icon from './Icon.vue'

defineOptions({ name: 'TreeNode' })

const props = defineProps({
  node: {
    type: Object,
    required: true
  },
  depth: {
    type: Number,
    default: 0
  },
  activePath: {
    type: String,
    default: ''
  },
  activeFolderPath: {
    type: String,
    default: ''
  },
  canEdit: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['select-doc', 'select-folder', 'rename', 'delete'])

const expanded = ref(true)

function toggle() {
  expanded.value = !expanded.value
}

function handleFolderClick() {
  if (!expanded.value) {
    expanded.value = true
  }
  emit('select-folder', props.node)
}

function handleDocClick() {
  emit('select-doc', props.node)
}
</script>

<template>
  <div class="tree-node">
    <template v-if="node.type === 'folder'">
      <div
        class="tree-row folder-row"
        :class="{ active: activeFolderPath === node.path }"
        :style="{ paddingLeft: `${12 + depth * 16}px` }"
        @click="handleFolderClick"
      >
        <button
          type="button"
          class="chevron-btn"
          :class="{ open: expanded }"
          :aria-label="expanded ? '收起目录' : '展开目录'"
          @click.stop="toggle"
        >
          <Icon name="chevron" :size="14" />
        </button>
        <Icon name="folder" :size="16" class="row-icon folder-icon" />
        <span class="row-label" :title="node.name">{{ node.name }}</span>
        <div v-if="canEdit" class="row-actions">
          <button
            type="button"
            class="row-action"
            title="重命名目录"
            @click.stop="emit('rename', node)"
          >
            <Icon name="edit" :size="14" />
          </button>
          <button
            type="button"
            class="row-action"
            title="删除目录"
            @click.stop="emit('delete', node)"
          >
            <Icon name="trash" :size="14" />
          </button>
        </div>
      </div>

      <div v-show="expanded" class="tree-children">
        <TreeNode
          v-for="child in node.children"
          :key="child.path"
          :node="child"
          :depth="depth + 1"
          :active-path="activePath"
          :active-folder-path="activeFolderPath"
          :can-edit="canEdit"
          @select-doc="emit('select-doc', $event)"
          @select-folder="emit('select-folder', $event)"
          @rename="emit('rename', $event)"
          @delete="emit('delete', $event)"
        />
        <div
          v-if="!node.children || !node.children.length"
          class="tree-empty"
          :style="{ paddingLeft: `${54 + depth * 16}px` }"
        >
          暂无内容
        </div>
      </div>
    </template>

    <div
      v-else
      class="tree-row doc-row"
      :class="{ active: activePath === node.path }"
      :style="{ paddingLeft: `${12 + depth * 16}px` }"
      @click="handleDocClick"
    >
      <span class="chevron-spacer"></span>
      <Icon name="file" :size="16" class="row-icon file-icon" />
      <span class="row-label" :title="node.name">{{ node.name }}</span>
      <div v-if="canEdit" class="row-actions">
        <button
          type="button"
          class="row-action"
          title="删除文档"
          @click.stop="emit('delete', node)"
        >
          <Icon name="trash" :size="14" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tree-node {
  width: 100%;
}

.tree-row {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  min-height: 34px;
  padding-top: 7px;
  padding-bottom: 7px;
  padding-right: 8px;
  border-radius: 9px;
  color: #4b5a70;
  font-size: 13.5px;
  cursor: pointer;
  user-select: none;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.chevron-btn,
.chevron-spacer,
.row-icon {
  margin-top: 1px;
}

.row-actions {
  align-self: flex-start;
  margin-top: -3px;
}

.tree-row:hover {
  background: #f0f4fb;
  color: #243044;
}

.tree-row.active {
  background: #eaf1ff;
  color: #2f5fe0;
  font-weight: 500;
}

.chevron-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.chevron-btn:hover {
  background: rgba(148, 163, 184, 0.16);
  color: #64748b;
}

.chevron-btn .app-icon {
  transition: transform 0.16s ease;
}

.chevron-btn.open .app-icon {
  transform: rotate(90deg);
}

.chevron-spacer {
  display: inline-block;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.row-icon {
  flex-shrink: 0;
}

.folder-icon {
  color: #6b8afd;
}

.file-icon {
  color: #91a3bd;
}

.tree-row.active .folder-icon,
.tree-row.active .file-icon {
  color: #3b6cf6;
}

.row-label {
  flex: 1;
  min-width: 0;
  line-height: 1.45;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
}

.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.tree-row:hover .row-actions,
.tree-row.active .row-actions {
  opacity: 1;
}

.row-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #a6b2c3;
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    color 0.15s ease,
    background-color 0.15s ease;
}

.row-action:hover {
  background: #eef3ff;
  color: #3b6cf6;
}

.row-action[title='删除文档']:hover,
.row-action[title='删除目录']:hover {
  background: #fdecec;
  color: #e5484d;
}

.tree-empty {
  padding: 5px 0 5px 0;
  color: #b0bac9;
  font-size: 12px;
}
</style>
