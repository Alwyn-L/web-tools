<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import hljs from 'highlight.js/lib/common'
import { renderMarkdownDocument } from '../lib/markdown.js'

const props = defineProps({
  content: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['headings'])

const container = ref(null)
const parsed = computed(() => renderMarkdownDocument(props.content))
const html = computed(() => parsed.value.html)

watch(
  parsed,
  () => {
    emit('headings', parsed.value.headings)
  },
  { immediate: true }
)

function highlightCodeBlocks() {
  if (!container.value) {
    return
  }
  container.value.querySelectorAll('pre code').forEach((block) => {
    if (block.dataset.highlighted === 'yes') {
      return
    }
    try {
      const languageClass = [...block.classList].find((name) => name.startsWith('language-'))
      const language = languageClass ? languageClass.slice('language-'.length) : ''
      if (language && hljs.getLanguage(language)) {
        block.innerHTML = hljs.highlight(block.textContent || '', { language }).value
      } else {
        block.innerHTML = hljs.highlightAuto(block.textContent || '').value
      }
      block.classList.add('hljs')
      block.dataset.highlighted = 'yes'
    } catch {
      // 高亮失败时保留纯文本代码块
    }
  })
}

function refreshHighlight() {
  nextTick(highlightCodeBlocks)
}

watch(html, refreshHighlight)
onMounted(refreshHighlight)
</script>

<template>
  <div ref="container" class="markdown-body" v-html="html"></div>
</template>
