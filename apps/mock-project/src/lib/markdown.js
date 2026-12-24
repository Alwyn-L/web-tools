import { marked } from 'marked'
import DOMPurify from 'dompurify'

marked.setOptions({
  gfm: true,
  breaks: true
})

function extractPlainText(tokens) {
  if (!Array.isArray(tokens)) {
    return ''
  }
  return tokens
    .map((token) => {
      if (!token) {
        return ''
      }
      if (token.type === 'text' || token.type === 'codespan' || token.type === 'escape') {
        return token.text || ''
      }
      if (Array.isArray(token.tokens)) {
        return extractPlainText(token.tokens)
      }
      return token.text || ''
    })
    .join('')
    .trim()
}

export function renderMarkdownDocument(source) {
  const headings = []
  const renderer = new marked.Renderer()
  renderer.heading = function heading(token) {
    const innerHtml = this.parser.parseInline(token.tokens || [])
    const text = extractPlainText(token.tokens) || String(token.text || '').trim()
    const id = `doc-heading-${headings.length + 1}`
    headings.push({
      id,
      level: Math.min(6, Math.max(1, Number(token.depth) || 1)),
      text
    })
    return `<h${token.depth} id="${id}" class="md-heading">${innerHtml}</h${token.depth}>\n`
  }

  const html = marked.parse(source || '', { async: false, renderer })
  return {
    html: DOMPurify.sanitize(html),
    headings
  }
}

export function renderMarkdown(source) {
  return renderMarkdownDocument(source).html
}
