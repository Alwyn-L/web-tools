<script setup>
defineProps({
  name: {
    type: String,
    required: true
  },
  size: {
    type: [Number, String],
    default: 16
  }
})
</script>

<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <template v-if="name === 'braces'">
      <path d="M8 3c-2 0-3 1-3 3v3c0 1.5-.8 2.5-2 3 1.2.5 2 1.5 2 3v3c0 2 1 3 3 3" />
      <path d="M16 3c2 0 3 1 3 3v3c0 1.5.8 2.5 2 3-1.2.5-2 1.5-2 3v3c0 2-1 3-3 3" />
    </template>
    <template v-else-if="name === 'format'">
      <path d="M4 6h16M4 12h10M4 18h13" />
      <path d="M18 10l3 3-3 3" />
    </template>
    <template v-else-if="name === 'compress'">
      <path d="M4 6h16M4 12h16M4 18h16" />
      <path d="M9 9l-3 3 3 3M15 9l3 3-3 3" />
    </template>
    <template v-else-if="name === 'escape'">
      <path d="M9 5l-5 7 5 7M15 5l5 7-5 7" />
      <path d="M13 4l-2 16" />
    </template>
    <template v-else-if="name === 'unescape'">
      <path d="M4 7h6M4 12h10M4 17h7" />
      <path d="M15 14l4 4-4 4M19 18h-5" />
    </template>
    <template v-else-if="name === 'spark'">
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z" />
      <path d="M19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </template>
    <template v-else-if="name === 'trash'">
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
      <path d="M10 11v6M14 11v6" />
    </template>
    <template v-else-if="name === 'copy'">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </template>
    <template v-else-if="name === 'check'">
      <path d="M20 6L9 17l-5-5" />
    </template>
    <template v-else-if="name === 'alert'">
      <path d="M12 3l9.5 17h-19L12 3z" />
      <path d="M12 9v5M12 17h.01" />
    </template>
  </svg>
</template>

<style scoped>
.app-icon {
  display: block;
  flex-shrink: 0;
}
</style>
