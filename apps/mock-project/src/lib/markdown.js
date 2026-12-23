import { marked } from 'marked'
import DOMPurify from 'dompurify'

marked.setOptions({
  gfm: true,
  breaks: true
})

export function renderMarkdown(source) {
  const html = marked.parse(source || '', { async: false })
  return DOMPurify.sanitize(html)
}
