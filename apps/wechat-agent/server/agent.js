import { ApiError } from './errors.js'
import { randomToken } from './store.js'
import {
  buildMockArticle,
  buildTitleCandidates,
  computeNextRun,
  isScheduleDue,
  mergeSeedTopics,
  pickBestTitle,
  renderCoverSvg,
  renderWechatHtml,
  scoreTopic,
  selectTopic,
  shanghaiDateKey
} from './content.js'

const STEP_DEFINITIONS = [
  { id: 'collect', label: '选题收集' },
  { id: 'select', label: '选题筛选' },
  { id: 'write', label: 'AI 写作' },
  { id: 'titles', label: '标题打分' },
  { id: 'cover', label: '封面生成' },
  { id: 'render', label: '排版渲染' },
  { id: 'push', label: '推送公众号草稿箱' },
  { id: 'notify', label: '飞书审核通知' }
]

const STEP_INDEX = Object.fromEntries(STEP_DEFINITIONS.map((step, index) => [step.id, index]))

export function createAgentService({
  store,
  config,
  wechat,
  feishu,
  fetchImpl = fetch,
  now = () => new Date()
}) {
  let running = false
  let schedulerTimer = null
  let lastRevokeCheck = 0

  function nowIso() {
    return now().toISOString()
  }

  async function generateSections(topic, workingTitle) {
    const fallback = buildMockArticle(topic, workingTitle)
    if (config.modes?.llm !== 'live') {
      return { ...fallback, generator: 'mock', warning: '' }
    }
    try {
      const response = await fetchImpl(`${config.llm.apiBase}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.llm.apiKey}`,
          'Content-Type': 'application/json; charset=utf-8'
        },
        body: JSON.stringify({
          model: config.llm.model,
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                '你是微信公众号主笔。请输出 JSON：{"digest":"摘要，80字内","sections":[{"heading":"小标题","paragraphs":["段落1","段落2"]}],"cta":"文末引导"}。要求 3 个 section，每个 2-3 段，中文，事实克制，不编造具体数据。'
            },
            {
              role: 'user',
              content: `选题：${topic.title}\n选题说明：${topic.summary}\n参考来源：${topic.source}\n目标标题：${workingTitle}`
            }
          ]
        })
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const payload = await response.json()
      const raw = payload.choices?.[0]?.message?.content
      const parsed = JSON.parse(raw)
      const sections = (Array.isArray(parsed.sections) ? parsed.sections : [])
        .map((section) => ({
          heading: String(section?.heading || '').slice(0, 80),
          paragraphs: (Array.isArray(section?.paragraphs) ? section.paragraphs : [])
            .map((paragraph) => String(paragraph))
            .filter(Boolean)
        }))
        .filter((section) => section.heading && section.paragraphs.length)
      if (sections.length < 2) {
        throw new Error('模型返回的 sections 不足 2 个')
      }
      return {
        title: workingTitle,
        digest: String(parsed.digest || fallback.digest).slice(0, 110),
        sections,
        cta: String(parsed.cta || fallback.cta),
        contentHtml: '',
        coverSvg: fallback.coverSvg,
        generator: 'live',
        warning: ''
      }
    } catch (err) {
      return {
        ...fallback,
        generator: 'mock',
        warning: `LLM 调用失败，已自动回退模板写作：${err.message}`
      }
    }
  }

  async function persistRun(run) {
    await store.mutate((draft) => {
      const index = draft.runs.findIndex((item) => item.id === run.id)
      if (index >= 0) {
        draft.runs[index] = structuredClone(run)
      } else {
        draft.runs.push(structuredClone(run))
      }
      if (draft.runs.length > 60) {
        draft.runs.splice(0, draft.runs.length - 60)
      }
      draft.scheduler.lastRunAt = run.finishedAt || run.startedAt
    })
  }

  async function runPipeline({ trigger = 'manual', topicId = null } = {}) {
    if (running) {
      throw new ApiError(409, 'RUN_IN_PROGRESS', '已有生成任务正在运行，请稍候再试')
    }
    running = true
    const startedAt = nowIso()
    const run = {
      id: `run_${Date.now().toString(36)}_${randomToken(4)}`,
      trigger,
      status: 'running',
      startedAt,
      finishedAt: null,
      steps: STEP_DEFINITIONS.map((step) => ({
        id: step.id,
        label: step.label,
        status: 'pending',
        detail: '',
        startedAt: null,
        finishedAt: null
      })),
      draftId: null,
      topicId: null,
      title: null,
      generator: null,
      warnings: [],
      error: null
    }
    await persistRun(run)

    const setStep = async (stepId, status, detail = '', error = null) => {
      const step = run.steps[STEP_INDEX[stepId]]
      step.status = status
      step.detail = detail
      if (status === 'running') {
        step.startedAt = nowIso()
      }
      if (status === 'success' || status === 'failed' || status === 'skipped') {
        step.finishedAt = nowIso()
      }
      if (error) {
        step.error = error
      }
      await persistRun(run)
    }

    let currentStep = 'collect'
    let draft = null
    try {
      const settingsSnapshot = await store.snapshot()
      const settings = settingsSnapshot.settings

      // 1. 选题收集
      currentStep = 'collect'
      await setStep('collect', 'running')
      let topics = settingsSnapshot.topics
      if (!topics.length) {
        await store.mutate((draftState) => {
          const merged = mergeSeedTopics(draftState.topics)
          draftState.topics = merged.topics
        })
        topics = (await store.snapshot()).topics
      }
      await setStep('collect', 'success', `选题库共 ${topics.length} 个候选，来源均为可追溯公开信息`)

      // 2. 选题筛选
      currentStep = 'select'
      await setStep('select', 'running')
      let picked
      if (topicId) {
        const explicit = topics.find((topic) => topic.id === topicId)
        if (!explicit) {
          throw new ApiError(404, 'TOPIC_NOT_FOUND', '指定的选题不存在，请刷新选题库')
        }
        picked = { topic: explicit, weightedScore: scoreTopic(explicit, settings.topicWeights) }
      } else {
        picked = selectTopic(topics, settings.topicWeights)
      }
      if (!picked) {
        throw new ApiError(409, 'NO_TOPIC_AVAILABLE', '没有可用选题，请先刷新选题库或更换已用选题')
      }
      const topic = picked.topic
      run.topicId = topic.id
      await setStep(
        'select',
        'success',
        `选中「${topic.title}」（${topic.category}，加权分 ${picked.weightedScore}）；权重：热点 ${settings.topicWeights.hot} / 干货 ${settings.topicWeights.practical} / 情绪 ${settings.topicWeights.emotion}`
      )

      // 3. AI 写作
      currentStep = 'write'
      await setStep('write', 'running')
      const article = await generateSections(topic, topic.title)
      run.generator = article.generator
      if (article.warning) {
        run.warnings.push(article.warning)
      }
      await setStep(
        'write',
        'success',
        `${article.generator === 'live' ? '实时模型生成' : '演示模式模板生成'}：${article.sections.length} 个小节，摘要 ${article.digest.length} 字${article.warning ? '（已回退）' : ''}`
      )

      // 4. 标题打分
      currentStep = 'titles'
      await setStep('titles', 'running')
      const candidates = buildTitleCandidates(topic)
      const best = pickBestTitle(candidates)
      const finalTitle = best.text
      run.title = finalTitle
      await setStep(
        'titles',
        'success',
        `${candidates.length} 个候选，最高分 ${best.score} 分《${finalTitle}》`
      )

      // 5. 封面生成
      currentStep = 'cover'
      await setStep('cover', 'running')
      const coverSvg = renderCoverSvg({ title: finalTitle, category: topic.category, source: topic.source })
      await setStep('cover', 'success', '已生成 900×383 公众号封面预览（SVG 内联样式）')

      // 6. 排版渲染
      currentStep = 'render'
      await setStep('render', 'running')
      const contentHtml = renderWechatHtml({
        title: finalTitle,
        digest: article.digest,
        topic,
        sections: article.sections,
        cta: article.cta
      })
      const draftId = `draft_${Date.now().toString(36)}_${randomToken(4)}`
      draft = {
        id: draftId,
        runId: run.id,
        title: finalTitle,
        titleCandidates: candidates,
        chosenTitleId: best.id,
        titleScore: best.score,
        digest: article.digest,
        sections: article.sections,
        cta: article.cta,
        contentHtml,
        coverSvg,
        generator: article.generator,
        topicId: topic.id,
        topicSnapshot: {
          title: topic.title,
          category: topic.category,
          source: topic.source
        },
        status: 'generated',
        wechat: null,
        feishuReview: null,
        publishedAt: null,
        warnings: [...run.warnings],
        createdAt: nowIso(),
        updatedAt: nowIso()
      }
      run.draftId = draftId
      await store.mutate((draftState) => {
        draftState.drafts.push(draft)
        const targetTopic = draftState.topics.find((item) => item.id === topic.id)
        if (targetTopic) {
          targetTopic.used = true
          targetTopic.usedAt = nowIso()
          targetTopic.usedDraftId = draftId
        }
      })
      await setStep('render', 'success', `已生成公众号兼容 HTML（${contentHtml.length} 字符）并保存草稿 ${draftId}`)

      // 7. 推送公众号草稿箱
      currentStep = 'push'
      if (!settings.autoPushDraft) {
        await setStep('push', 'skipped', '设置中已关闭自动推送，可稍后在草稿箱手动推送')
      } else {
        await setStep('push', 'running')
        const pushResult = await wechat.pushDraft(draft)
        draft.status = 'pushed'
        draft.wechat = pushResult
        draft.updatedAt = nowIso()
        await store.mutate((draftState) => {
          const target = draftState.drafts.find((item) => item.id === draft.id)
          if (target) {
            target.status = draft.status
            target.wechat = pushResult
            target.updatedAt = draft.updatedAt
          }
        })
        await setStep(
          'push',
          'success',
          `${pushResult.mode === 'mock' ? '演示模式' : '实时接口'}：media_id=${pushResult.mediaId}${pushResult.warning ? `；${pushResult.warning}` : ''}`
        )
      }

      // 8. 飞书审核通知（可选）
      currentStep = 'notify'
      if (!settings.notifyFeishu) {
        await setStep('notify', 'skipped', '未开启飞书通知；可在草稿箱点击「发送飞书审核」按提示授权发送')
      } else {
        await setStep('notify', 'running')
        try {
          const action = await feishu.performAction({ feature: 'draft_review', draftId: draft.id })
          draft.feishuReview = {
            status: 'pending',
            channel: action.mode === 'mock' ? 'mock' : 'feishu',
            sentAt: action.createdAt,
            instanceId: action.externalId
          }
          await setStep('notify', 'success', action.detail)
        } catch (err) {
          if (err.code === 'FEISHU_AUTH_REQUIRED' || err.code === 'FEISHU_TOKEN_EXPIRED') {
            run.warnings.push('飞书未授权，已跳过审核通知；授权后可在草稿箱手动发送')
            await setStep('notify', 'skipped', '检测到飞书未授权，已跳过通知；可点击「发送飞书审核」触发授权')
          } else {
            run.warnings.push(`飞书通知失败：${err.message}`)
            await setStep('notify', 'skipped', `飞书通知未发送：${err.message}`)
          }
        }
      }

      run.status = 'success'
      run.finishedAt = nowIso()
      await persistRun(run)
      return { run, draft }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : err?.message || '未知错误'
      run.error = message
      run.status = 'failed'
      run.finishedAt = nowIso()
      const step = run.steps[STEP_INDEX[currentStep]]
      if (step && step.status !== 'success' && step.status !== 'skipped') {
        step.status = 'failed'
        step.detail = message
        step.finishedAt = nowIso()
        step.error = err.code || 'PIPELINE_ERROR'
      }
      await persistRun(run)
      return { run, draft }
    } finally {
      running = false
    }
  }

  async function pushDraft(draftId) {
    const snapshot = await store.snapshot()
    const draft = snapshot.drafts.find((item) => item.id === draftId)
    if (!draft) {
      throw new ApiError(404, 'DRAFT_NOT_FOUND', '找不到指定草稿，请刷新后重试')
    }
    if (draft.status === 'published') {
      throw new ApiError(409, 'DRAFT_ALREADY_PUBLISHED', '该草稿已标记为手动发表，无需重复推送')
    }
    if (draft.wechat?.mediaId) {
      throw new ApiError(409, 'DRAFT_ALREADY_PUSHED', '该草稿已推送过公众号草稿箱，如需更新请重新生成草稿')
    }
    const result = await wechat.pushDraft(draft)
    let updated = null
    await store.mutate((draftState) => {
      const target = draftState.drafts.find((item) => item.id === draftId)
      if (target) {
        target.status = target.status === 'review_sent' ? 'review_sent' : 'pushed'
        target.wechat = result
        target.updatedAt = nowIso()
        updated = structuredClone(target)
      }
    })
    return updated || { ...draft, status: 'pushed', wechat: result }
  }

  async function markPublished(draftId) {
    const snapshot = await store.snapshot()
    const draft = snapshot.drafts.find((item) => item.id === draftId)
    if (!draft) {
      throw new ApiError(404, 'DRAFT_NOT_FOUND', '找不到指定草稿，请刷新后重试')
    }
    let updated = null
    await store.mutate((draftState) => {
      const target = draftState.drafts.find((item) => item.id === draftId)
      if (target) {
        if (target.status !== 'published') {
          target.status = 'published'
          target.publishedAt = nowIso()
          target.updatedAt = nowIso()
        }
        updated = structuredClone(target)
      }
    })
    return updated || draft
  }

  async function listDrafts() {
    const snapshot = await store.snapshot()
    return [...snapshot.drafts].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  }

  async function getDraft(draftId) {
    const snapshot = await store.snapshot()
    return snapshot.drafts.find((item) => item.id === draftId) || null
  }

  async function listRuns() {
    const snapshot = await store.snapshot()
    return [...snapshot.runs].sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
  }

  async function getRun(runId) {
    const snapshot = await store.snapshot()
    return snapshot.runs.find((item) => item.id === runId) || null
  }

  async function getTopics() {
    const snapshot = await store.snapshot()
    if (!snapshot.topics.length) {
      await refreshTopics()
      return getTopics()
    }
    const weights = snapshot.settings.topicWeights
    return [...snapshot.topics]
      .map((topic) => ({
        ...topic,
        weight: weights[topic.category] ?? 0,
        weightedScore: scoreTopic(topic, weights)
      }))
      .sort((a, b) => {
        if (a.used !== b.used) {
          return a.used ? 1 : -1
        }
        return b.weightedScore - a.weightedScore
      })
  }

  async function refreshTopics() {
    let result = { added: 0, total: 0 }
    await store.mutate((draftState) => {
      const merged = mergeSeedTopics(draftState.topics)
      draftState.topics = merged.topics
      result = { added: merged.added, total: merged.topics.length }
    })
    return {
      ...result,
      usedCount: (await store.snapshot()).topics.filter((topic) => topic.used).length
    }
  }

  async function getOverview() {
    const snapshot = await store.snapshot()
    const drafts = snapshot.drafts
    const runs = snapshot.runs
    const sortedRuns = [...runs].sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))
    const sortedDrafts = [...drafts].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    const current = now()
    const todayKey = shanghaiDateKey(current)
    const feishuStatus = await feishu.getStatus()
    const wechatStatus = wechat.getStatus()
    const statusCounts = drafts.reduce(
      (acc, draft) => {
        acc[draft.status] = (acc[draft.status] || 0) + 1
        return acc
      },
      { generated: 0, pushed: 0, review_sent: 0, published: 0 }
    )
    return {
      now: current.toISOString(),
      modes: {
        feishu: config.modes.feishu,
        wechat: config.modes.wechat,
        llm: config.modes.llm
      },
      feishu: feishuStatus,
      wechat: wechatStatus,
      scheduler: {
        scheduleTime: snapshot.settings.scheduleTime,
        timezone: snapshot.settings.timezone,
        lastScheduledDate: snapshot.scheduler.lastScheduledDate,
        lastRunAt: snapshot.scheduler.lastRunAt,
        nextRunAt: computeNextRun(snapshot.settings.scheduleTime, current)
      },
      stats: {
        todayRunCount: runs.filter((run) => run.startedAt && shanghaiDateKey(new Date(run.startedAt)) === todayKey).length,
        todayRunSuccess: runs.filter(
          (run) =>
            run.startedAt &&
            shanghaiDateKey(new Date(run.startedAt)) === todayKey &&
            run.status === 'success'
        ).length,
        totalRuns: runs.length,
        successRuns: runs.filter((run) => run.status === 'success').length,
        failedRuns: runs.filter((run) => run.status === 'failed').length,
        topicTotal: snapshot.topics.length,
        topicAvailable: snapshot.topics.filter((topic) => !topic.used).length,
        draftTotal: drafts.length,
        draftCounts: statusCounts
      },
      latestRun: sortedRuns[0] || null,
      latestDraft: sortedDrafts[0] || null,
      recentRuns: sortedRuns.slice(0, 5)
    }
  }

  async function schedulerTick() {
    const snapshot = await store.snapshot()
    const current = now()
    if (snapshot.feishu.revokeQueue.length > 0 && current.getTime() - lastRevokeCheck > 60 * 1000) {
      lastRevokeCheck = current.getTime()
      try {
        await feishu.processRevokeQueue()
      } catch (err) {
        console.warn('[wechat-agent] 补偿撤销队列处理失败:', err.message)
      }
    }
    if (!isScheduleDue(snapshot.settings.scheduleTime, current, snapshot.scheduler.lastScheduledDate)) {
      return null
    }
    const dateKey = shanghaiDateKey(current)
    await store.mutate((draft) => {
      draft.scheduler.lastScheduledDate = dateKey
    })
    try {
      const result = await runPipeline({ trigger: 'scheduled' })
      return result.run
    } catch (err) {
      console.warn('[wechat-agent] 定时生成失败:', err.message)
      return null
    }
  }

  function startScheduler({ intervalMs = 20000 } = {}) {
    if (schedulerTimer) {
      return () => {}
    }
    schedulerTimer = setInterval(() => {
      schedulerTick().catch((err) => console.warn('[wechat-agent] 调度器异常:', err.message))
    }, intervalMs)
    schedulerTimer.unref?.()
    schedulerTick().catch((err) => console.warn('[wechat-agent] 调度器首次检查异常:', err.message))
    return stopScheduler
  }

  function stopScheduler() {
    if (schedulerTimer) {
      clearInterval(schedulerTimer)
      schedulerTimer = null
    }
  }

  return {
    runPipeline,
    pushDraft,
    markPublished,
    listDrafts,
    getDraft,
    listRuns,
    getRun,
    getTopics,
    refreshTopics,
    getOverview,
    schedulerTick,
    startScheduler,
    stopScheduler
  }
}
