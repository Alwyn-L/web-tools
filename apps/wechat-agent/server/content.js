import { ApiError } from './errors.js'

/**
 * 内容生产纯函数：选题池、权重校验、标题打分、公众号 HTML 排版、封面 SVG、
 * 以及每日定时计算。所有函数均为确定性逻辑，便于单元测试与离线演示。
 */

export const CATEGORY_META = {
  hot: { id: 'hot', label: '热点解读', color: '#e0455a' },
  practical: { id: 'practical', label: '干货避坑', color: '#1f9d74' },
  emotion: { id: 'emotion', label: '情绪共鸣', color: '#8b5cf6' }
}

export const TOPIC_SEED = [
  {
    id: 'topic-hot-gpt63',
    title: 'GPT-6.3 Astra 发布后，这 3 类岗位正在被重构',
    summary: '从音视频原生理解到 Persistent 长程模式，拆解新模型对内容、研发与运营岗位的真实影响。',
    category: 'hot',
    source: '36氪 / OpenAI',
    baseScore: 96,
    publishedAt: '2026-12-25'
  },
  {
    id: 'topic-hot-deepseek',
    title: 'DeepSeek-V4.1-Flash-1214 开源：1M 上下文 + CUA 的性价比有多高',
    summary: '对比 OpenAI、Claude 与国产旗舰，给出一张可落地的模型选型表。',
    category: 'hot',
    source: '量子位 / DeepSeek',
    baseScore: 94,
    publishedAt: '2026-12-25'
  },
  {
    id: 'topic-hot-seed22',
    title: '字节 Seed 2.2 Turbo 没公布跑分，为什么仍值得关注',
    summary: '从 1024K 上下文、音频输入与多模态 Agent 看字节的落地路线。',
    category: 'hot',
    source: '机器之心 / 火山引擎',
    baseScore: 90,
    publishedAt: '2026-12-24'
  },
  {
    id: 'topic-practical-tools',
    title: '5 个免费 AI 工具，让我每天少干 2 小时',
    summary: '覆盖选题、排版、配图与会议纪要，每个工具附真实使用场景与避坑提示。',
    category: 'practical',
    source: '公众号常青选题库',
    baseScore: 95,
    publishedAt: '2026-12-23'
  },
  {
    id: 'topic-practical-prompt',
    title: '公众号选题没流量？这 7 个标题模板直接套',
    summary: '数字 + 结果、悬念 + 反转、身份 + 警告等模板，附 2026 年实测案例。',
    category: 'practical',
    source: '公众号常青选题库',
    baseScore: 93,
    publishedAt: '2026-12-22'
  },
  {
    id: 'topic-practical-ip',
    title: '公众号自动更新避坑：IP 白名单、草稿箱与群发限制一次讲清',
    summary: '个人未认证订阅号 48001、认证号每日 1 次群发，以及为什么建议“先草稿再人工发表”。',
    category: 'practical',
    source: '公众号常青选题库',
    baseScore: 91,
    publishedAt: '2026-12-21'
  },
  {
    id: 'topic-practical-agent',
    title: '从 0 搭一个每日更新的公众号 Agent：Windows 任务计划 + 飞书审核',
    summary: '用任务计划程序、草稿箱接口和飞书审批串起最小可用闭环。',
    category: 'practical',
    source: '公众号常青选题库',
    baseScore: 89,
    publishedAt: '2026-12-20'
  },
  {
    id: 'topic-emotion-35',
    title: '月薪 3 万的 AI 工程师，正在被月薪 8 千的 Agent 取代？',
    summary: '从岗位技能要求变化看普通人的机会与焦虑，给出三条可执行的升级路径。',
    category: 'emotion',
    source: '知乎热榜',
    baseScore: 92,
    publishedAt: '2026-12-24'
  },
  {
    id: 'topic-emotion-30days',
    title: '我让 AI 自动写公众号 30 天，结果出乎意料',
    summary: '真实记录点击率、掉粉与人工审稿成本，复盘哪些环节不能全自动。',
    category: 'emotion',
    source: '公众号热榜',
    baseScore: 90,
    publishedAt: '2026-12-23'
  },
  {
    id: 'topic-emotion-career',
    title: '35 岁以后，千万别再这样投简历',
    summary: '结合 AI 岗位招聘数据，聊聊中年职场人的转型方向与简历写法。',
    category: 'emotion',
    source: '知乎热榜',
    baseScore: 86,
    publishedAt: '2026-12-22'
  }
]

export function validateWeights(input) {
  const source = input && typeof input === 'object' ? input : {}
  const result = {}
  for (const key of ['hot', 'practical', 'emotion']) {
    const value = Number(source[key])
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new ApiError(400, 'INVALID_WEIGHTS', '选题权重必须是 0–100 的整数')
    }
    if (!Number.isInteger(value)) {
      throw new ApiError(400, 'INVALID_WEIGHTS', '选题权重必须是整数')
    }
    result[key] = value
  }
  const total = result.hot + result.practical + result.emotion
  if (total !== 100) {
    throw new ApiError(400, 'INVALID_WEIGHTS', `选题权重之和必须等于 100，当前为 ${total}`)
  }
  return result
}

export function scoreTopic(topic, weights) {
  const weight = Number(weights?.[topic.category] ?? 0)
  // 权重越高，该类选题的加权分越高；40 为基准权重
  const weighted = Number(((Number(topic.baseScore) || 0) * (0.6 + weight / 100)).toFixed(2))
  return weighted
}

export function selectTopic(topics, weights, nowIso) {
  const candidates = (topics || [])
    .filter((topic) => !topic.used)
    .map((topic) => ({
      topic,
      weightedScore: scoreTopic(topic, weights),
      recency: topic.publishedAt || ''
    }))
  if (!candidates.length) {
    return null
  }
  candidates.sort((a, b) => {
    if (b.weightedScore !== a.weightedScore) {
      return b.weightedScore - a.weightedScore
    }
    if (b.recency !== a.recency) {
      return b.recency.localeCompare(a.recency)
    }
    return String(a.topic.id).localeCompare(String(b.topic.id))
  })
  const picked = candidates[0]
  return {
    topic: picked.topic,
    weightedScore: picked.weightedScore,
    evaluatedAt: nowIso || new Date().toISOString()
  }
}

export function mergeSeedTopics(existingTopics) {
  const existing = Array.isArray(existingTopics) ? existingTopics : []
  const keys = new Set(existing.map((topic) => `${topic.title}::${topic.category}`))
  const additions = TOPIC_SEED.filter((topic) => !keys.has(`${topic.title}::${topic.category}`)).map(
    (topic) => ({ ...topic, used: false, usedAt: null, usedDraftId: null })
  )
  return { topics: [...existing, ...additions], added: additions.length }
}

/* ------------------------------ 标题评分 ------------------------------ */

export function buildTitleCandidates(topic) {
  const short = topic.title.replace(/[。！!？?]/g, '')
  const templates = [
    `${short}（附 3 个可直接套用的模板）`,
    `我试了 7 天：${short}，结论和你想的不一样`,
    `别再踩坑了：${short}，一篇讲透`,
    `${short}：普通人能抓住的 3 个机会`,
    `2026 最新：${short}，看完少走 2 年弯路`,
    `${short}，为什么现在必须看懂？`,
    `实测 ${short}：3 个工具 + 1 套流程，效率翻倍`,
    `从 0 到 1 拆解：${short}，建议收藏`,
    `${short}？先看完这 5 个真相`,
    `AI 时代生存指南：${short}`
  ]
  const unique = [...new Set(templates)].slice(0, 10)
  return unique.map((text, index) => ({
    id: `title-${index + 1}`,
    text: text.slice(0, 64),
    ...scoreTitle(text)
  }))
}

export function scoreTitle(title) {
  const text = String(title || '').trim()
  const reasons = []
  let score = 20
  const length = [...text].length
  if (/\d/.test(text)) {
    score += 15
    reasons.push('包含具体数字')
  }
  const persona = ['普通人', '职场', '程序员', '35 岁', 'AI 工程师', '打工人', '新手', '运营']
  if (persona.some((word) => text.includes(word))) {
    score += 15
    reasons.push('命中具体人群标签')
  }
  const benefit = ['少干', '省下', '免费', '涨粉', '避坑', '收入', '效率', '机会', '收藏']
  if (benefit.some((word) => text.includes(word))) {
    score += 15
    reasons.push('明确利益点')
  }
  const curiosity = ['正在被', '危险', '真相', '没想到', '为什么', '别再', '出乎意料', '直接套']
  if (curiosity.some((word) => text.includes(word))) {
    score += 15
    reasons.push('触发好奇或痛点')
  }
  if (length >= 14 && length <= 30) {
    score += 20
    reasons.push('长度适合公众号列表展示')
  } else if (length > 30) {
    score += 5
    reasons.push('标题偏长，可能被截断')
  } else {
    reasons.push('标题偏短，信息量不足')
  }
  score = Math.max(0, Math.min(100, score))
  return { score, reasons }
}

export function pickBestTitle(candidates) {
  const list = Array.isArray(candidates) ? candidates : []
  if (!list.length) {
    return null
  }
  return [...list].sort((a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)))[0]
}

/* ------------------------------ 文章生成 ------------------------------ */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function escapeXml(value) {
  return escapeHtml(value)
}

export function buildMockArticle(topic, title) {
  const categoryLabel = CATEGORY_META[topic.category]?.label || '精选'
  const sections = [
    {
      heading: '为什么这件事值得现在看',
      paragraphs: [
        `过去一周，围绕「${topic.title}」的讨论明显升温。${topic.summary}`,
        '对大多数读者来说，真正重要的不是新闻本身，而是它会不会改变你的工作方式、收入结构或内容选题。'
      ]
    },
    {
      heading: '3 个关键变化',
      paragraphs: [
        '第一，能力门槛正在从“会用工具”转向“能定义问题并验收结果”。同样一句指令，能否拆成可验证的步骤，决定了产出质量。',
        '第二，成本结构发生变化。模型调用、内容生产与审核流程都可以被编排，但低质量自动化的代价也在放大。',
        '第三，人工审核仍然是性价比最高的一步。尤其在公众号场景，标题、封面与事实核查建议保留人工确认。'
      ]
    },
    {
      heading: '给你的可执行清单',
      paragraphs: [
        '1. 固定每天 30 分钟，把重复劳动列出来并标出可自动化的部分。',
        '2. 先做一个最小闭环：抓取选题 → 生成初稿 → 人工审核 → 存草稿箱。',
        '3. 把审核与通知接入团队常用工具，例如飞书审批与消息卡片。'
      ]
    }
  ]
  const cta = '如果这篇内容对你有帮助，欢迎点个「在看」或转发给同样在做内容的朋友；星标公众号，明天继续更新。'
  const digest = `${categoryLabel}｜${topic.summary}`.slice(0, 110)
  const contentHtml = renderWechatHtml({ title, digest, topic, sections, cta })
  return {
    title,
    digest,
    sections,
    cta,
    contentHtml,
    coverSvg: renderCoverSvg({ title, category: topic.category, source: topic.source })
  }
}

export function renderWechatHtml({ title, digest, topic, sections, cta }) {
  const sectionHtml = (sections || [])
    .map(
      (section) => `
    <section style="margin: 0 0 22px;">
      <h2 style="margin: 0 0 10px; font-size: 18px; font-weight: 700; line-height: 1.5; color: #1b1f2a;">${escapeHtml(section.heading)}</h2>
      ${(section.paragraphs || [])
        .map(
          (paragraph) =>
            `<p style="margin: 0 0 10px; font-size: 15px; line-height: 1.85; color: #333a4a;">${escapeHtml(paragraph)}</p>`
        )
        .join('\n      ')}
    </section>`
    )
    .join('')
  return `<section style="max-width: 680px; margin: 0 auto; padding: 8px 4px; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;">
  <p style="margin: 0 0 6px; font-size: 12px; letter-spacing: 0.08em; color: #1f9d74;">${escapeHtml(
    CATEGORY_META[topic?.category]?.label || '每日精选'
  )}</p>
  <h1 style="margin: 0 0 12px; font-size: 24px; line-height: 1.4; font-weight: 750; color: #121417;">${escapeHtml(
    title
  )}</h1>
  <p style="margin: 0 0 18px; padding: 10px 12px; background: #f3f7f5; border-left: 3px solid #1f9d74; font-size: 13px; line-height: 1.7; color: #4a5568;">${escapeHtml(
    digest
  )}</p>
  ${sectionHtml}
  <section style="margin: 26px 0 0; padding: 14px 16px; border-radius: 10px; background: #f5f7fb;">
    <p style="margin: 0; font-size: 14px; line-height: 1.8; color: #2b3445;">${escapeHtml(cta)}</p>
  </section>
  <p style="margin: 18px 0 0; font-size: 12px; line-height: 1.7; color: #8a93a6;">选题来源：${escapeHtml(
    topic?.source || 'AI 内容助手'
  )} · 本文由 AI 生成并经人工审核后发布</p>
</section>`
}

export function renderCoverSvg({ title, category, source }) {
  const meta = CATEGORY_META[category] || CATEGORY_META.hot
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim()
  const lines = []
  const maxPerLine = 14
  for (let i = 0; i < cleanTitle.length && lines.length < 3; i += maxPerLine) {
    lines.push(cleanTitle.slice(i, i + maxPerLine))
  }
  const textLines = lines
    .map(
      (line, index) =>
        `<text x="48" y="${190 + index * 56}" font-size="38" font-weight="700" fill="#ffffff" font-family="'PingFang SC','Microsoft YaHei',sans-serif">${escapeXml(
          line
        )}</text>`
    )
    .join('\n  ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="383" viewBox="0 0 900 383">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#102a43"/>
      <stop offset="1" stop-color="${meta.color}"/>
    </linearGradient>
  </defs>
  <rect width="900" height="383" rx="24" fill="url(#bg)"/>
  <circle cx="760" cy="86" r="150" fill="#ffffff" opacity="0.08"/>
  <circle cx="820" cy="300" r="110" fill="#ffffff" opacity="0.06"/>
  <rect x="48" y="52" width="176" height="38" rx="19" fill="#ffffff" opacity="0.16"/>
  <text x="136" y="77" text-anchor="middle" font-size="18" font-weight="600" fill="#ffffff" font-family="'PingFang SC','Microsoft YaHei',sans-serif">${escapeXml(
    meta.label
  )}</text>
  ${textLines}
  <text x="48" y="340" font-size="18" fill="#ffffff" opacity="0.78" font-family="'PingFang SC','Microsoft YaHei',sans-serif">${escapeXml(
    source || 'AI 内容助手'
  )} · 每日更新</text>
</svg>`
}

/* ------------------------------ 定时计算 ------------------------------ */

export function parseScheduleTime(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(value || ''))
  if (!match) {
    throw new ApiError(400, 'INVALID_SCHEDULE', '定时时间格式必须为 HH:mm')
  }
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) {
    throw new ApiError(400, 'INVALID_SCHEDULE', '定时时间超出范围')
  }
  return { hour, minute }
}

export function shanghaiDateKey(date) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function shanghaiClock(date) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]))
  return `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`
}

export function isScheduleDue(scheduleTime, date, lastScheduledDate) {
  parseScheduleTime(scheduleTime)
  const dateKey = shanghaiDateKey(date)
  return shanghaiClock(date) === scheduleTime && lastScheduledDate !== dateKey
}

export function computeNextRun(scheduleTime, now = new Date()) {
  const { hour, minute } = parseScheduleTime(scheduleTime)
  // 以 Asia/Shanghai 计算：先取当地日期时间，再求下一次触发点
  const nowDateKey = shanghaiDateKey(now)
  const nowClock = shanghaiClock(now)
  const [nowHour, nowMinute] = nowClock.split(':').map(Number)
  let targetDateKey = nowDateKey
  if (nowHour > hour || (nowHour === hour && nowMinute >= minute)) {
    const next = new Date(`${nowDateKey}T00:00:00+08:00`)
    next.setUTCDate(next.getUTCDate() + 1)
    targetDateKey = shanghaiDateKey(next)
  }
  const target = new Date(`${targetDateKey}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+08:00`)
  return target.toISOString()
}
