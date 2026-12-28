# web-tools

前端页面通用，采用 npm workspaces 管理多个 Vue 子项目。

## 目录结构

```text
web-tools/
├── package.json          # 根工作区配置与统一脚本
└── apps/
    ├── weknora-embed/    # WeKnora 网页嵌入（端口 8896）
    ├── mock-project/     # 调试文档中心（端口 8897）
    ├── commit-hub/       # GitLab 提交汇总中心（端口 8898）
    ├── json-parser/      # JSON 解析工具（端口 8899）
    ├── llm-radar/        # 中美大模型公司洞察（端口 8900）
    └── wechat-agent/     # 公众号自动更新 Agent + 飞书协作（端口 8901）
```

## 启动命令

在项目根目录执行：

```powershell
# 如当前终端未配置 Node 环境变量，先执行（PowerShell）
$env:Path = "E:\soft\work\nodejs;$env:Path"

# 安装依赖
npm install

# 一条命令同时启动全部子项目（8896-8901）
npm run dev:all

# 启动默认子项目（apps/weknora-embed）
npm run dev

# 也可以显式指定子项目
npm run dev:weknora-embed

# 启动调试文档中心（apps/mock-project）
npm run dev:mock-project

# 启动提交汇总中心（apps/commit-hub）
npm run dev:commit-hub

# 启动 JSON 解析工具（apps/json-parser）
npm run dev:json-parser

# 启动中美大模型公司洞察（apps/llm-radar）
npm run dev:llm-radar

# 启动公众号自动更新 Agent + 飞书协作（apps/wechat-agent）
npm run dev:wechat-agent

# 构建所有子项目
npm run build

# 预览生产构建（weknora-embed）
npm run preview
# 或
npm start

# 预览 mock-project 生产构建
npm run preview:mock-project

# 预览 commit-hub 生产构建
npm run preview:commit-hub

# 预览 json-parser 生产构建
npm run preview:json-parser

# 预览 llm-radar 生产构建
npm run preview:llm-radar

# 预览 wechat-agent 生产构建
npm run preview:wechat-agent

# 运行 wechat-agent 生产服务（dist + API，Windows 常驻推荐）
npm run start:wechat-agent

# 运行 JSON 解析工具单元测试
npm run test -w @web-tools/json-parser

# 运行中美大模型洞察单元测试
npm run test -w @web-tools/llm-radar

# 运行公众号 Agent 单元/接口测试
npm run test:wechat-agent
```

启动后访问：

- WeKnora 嵌入页：`http://10.20.31.63:8896/`
- Mock Docs 调试文档：`http://10.20.31.63:8897/`
- Commit Hub 提交汇总：`http://10.20.31.63:8898/`
- JSON 解析工具：`http://10.20.31.63:8899/`
- 中美大模型公司洞察（LLM Radar）：`http://10.20.31.63:8900/`
- 公众号自动更新 Agent + 飞书协作：`http://10.20.31.63:8901/`（本地 `http://127.0.0.1:8901/`）

## 子项目说明

- `apps/weknora-embed`：WeKnora 智能助手嵌入页
  - 开发/预览端口：`8896`
  - 嵌入代理与 Webhook 服务位于 `apps/weknora-embed/server/`
  - Logo 与背景图可替换 `apps/weknora-embed/public/brand/` 下的 `logo.jpg`、`background.jpg`
  - 嵌入页样式覆盖位于 `apps/weknora-embed/server/weknora-custom.css`

- `apps/mock-project`：Mock Docs 调试文档中心
  - 开发/预览端口：`8897`
  - 支持按目录树集中管理 Markdown 调试文档，在线预览与编辑
  - 文档与目录直接保存在 `apps/mock-project/docs/` 下，可按目录结构手动新建、保存、删除
  - 默认所有访客为只读模式，仅可查看文档；点击侧边栏「编辑解锁」输入管理口令后，当前浏览器才可编辑、新建、重命名、删除
  - 管理口令配置在 `apps/mock-project/server/admin-config.js`，也可通过环境变量 `MOCK_DOCS_ADMIN_TOKEN` 覆盖
  - 所有写操作接口均由后端校验管理口令，未解锁时返回 401
  - 文件系统接口位于 `apps/mock-project/server/docs-api.js`
  - 背景支持替换：内置 3 套浅色科技风背景，可在左下角「背景」处切换；替换 `apps/mock-project/public/backgrounds/` 下的 `bg-aurora.jpg`、`bg-circuit.jpg`、`bg-glass.jpg` 即可自定义
  - 文档阅读页左侧自动生成 Markdown 标题目录（TOC），支持点击跳转与滚动高亮

- `apps/commit-hub`：Commit Hub GitLab 提交汇总中心
  - 开发/预览端口：`8898`
  - 「提交记录」视图同样仅显示当前登录账号的提交记录，按项目汇总，支持项目切换、搜索、作者/时间筛选、提交详情展开
  - 定时轮询自动同步 + 页面「立即同步 GitLab」手动同步
  - 配置方式：复制模板并编辑 `apps/commit-hub/config/gitlab.json`
    - 模板：`apps/commit-hub/config/gitlab.example.json`
    - 字段：`gitlabUrl`、`token`、`pollIntervalSeconds`、`maxPagesPerProject`（单项目拉取页数上限，`20` 可覆盖约 2000 条历史提交）、`projects`（`id` 支持项目 ID 或 `group/project` 路径，`name` 为展示名称）
    - 可选 `currentUser`：显式绑定当前账号（`{ "name": "张三", "emails": ["zhangsan@example.com", "zhangsan-personal@example.com"] }`），可通过 `emails` 配置多个提交邮箱（含历史个人邮箱）以避免漏统计；未配置时自动使用 GitLab Token 调用 `/api/v4/user` 识别当前登录账号
    - 也支持环境变量覆盖：`GITLAB_URL`、`GITLAB_TOKEN`、`GITLAB_PROJECTS`（格式 `id|名称,id|名称`）、`GITLAB_POLL_INTERVAL`、`COMMIT_HUB_USER_EMAIL`、`COMMIT_HUB_USER_NAME`
  - 本地数据保存在 `apps/commit-hub/data/store.json`
  - 「周统计」视图仅统计当前登录账号的提交记录：按自然周（周一 00:00:00 至周日 23:59:59）倒序排列（最近的在前面），展示每周提交数、每日分布、代码增删、项目分布与提交明细，并自动补齐空白周
  - 「季度总结」视图按自然季度（Q1 1–3 月、Q2 4–6 月、Q3 7–9 月、Q4 10–12 月）汇总所有项目提交，按季度倒序展示；支持年份切换、仅我的提交 / 全部账号切换，可展开查看项目分布、月度分布与按项目分组的提交内容，并支持一键复制季度总结文本
  - 周统计与季度统计均自动排除 `Merge branch` / `Merge remote-tracking branch` 分支合并提交，仅保留实际开发提交
  - 通用接口：`GET /api/commits/stats` 获取当前账号周统计；`GET /api/commits/quarters?year=2026&scope=mine|all` 获取季度统计；`POST /api/commits/ingest` 可主动推送提交记录（设置 `COMMITS_INGEST_TOKEN` 后需携带 `X-Ingest-Token`）；`GET /api/commits/data` 查询汇总数据；`POST /api/commits/sync` 手动触发同步（请求体支持 `{ "full": true }` 忽略上次同步时间做全量回填，也可配合 `projectId` 仅回填单个项目）
  - 单元测试：`npm run test -w @web-tools/commit-hub`（覆盖跨月周、跨年周、账号过滤、空白周、每日分布、代码量统计与季度边界/项目聚合）
  - 后端实现位于 `apps/commit-hub/server/commits-api.js`，周统计算法位于 `apps/commit-hub/server/weekly-stats.js`，季度统计算法位于 `apps/commit-hub/server/quarter-stats.js`

- `apps/json-parser`：JSON 解析工具
  - 开发/预览端口：`8899`
  - 输入区支持粘贴任意 JSON 字符串，自动格式化并以层级缩进 + 语法高亮展示
  - 内置合法性校验：非法 JSON 精准提示错误所在行、列、字符下标，并展示错误上下文与指示箭头
  - 支持序列化（压缩为单行字符串）、转义（转为带引号字符串字面量）、反转义（自动识别并还原合法 JSON 后格式化）
  - 支持 2 / 4 空格缩进、自动解析开关、示例数据、清空、一键复制结果、`Ctrl/Cmd + Enter` 快捷格式化
  - 智能解析：自动识别外层引号包裹或内部反斜杠转义的 JSON 字符串并还原展示
  - 核心解析与校验函数位于 `apps/json-parser/src/utils/json.js`，界面位于 `apps/json-parser/src/App.vue`
  - 单元测试：`npm run test -w @web-tools/json-parser`（覆盖格式化、压缩序列化、错误定位、转义/反转义、语法高亮与智能解析）

- `apps/llm-radar`：LLM Radar 中美头部大模型公司洞察
  - 开发/预览端口：`8900`
  - 技术栈：Vue 3 + Vue Router 4（Hash 路由）+ Vite；详细启动说明见 `apps/llm-radar/README.md`
  - 四大路由视图：全景总览 `/`、国家分类 `/countries`、模型测评 `/benchmarks`、综合能力 `/capabilities`
  - 数据快照（截至 2026-12-25）：已更新至 DeepSeek-V4.1-Flash-1214、Qwen4-Max、Seed 2.2 Turbo、GLM-5.4、Kimi K3.1 Pro、ERNIE 5.5 Flash Preview、GPT-6.3 Astra、Claude Opus 5.6、Gemini 4 Neon、Muse Ember 1.1、Grok 4.6 等最新公开型号
  - 国家分类：严格按中国（6 家）/ 美国（5 家）分组，展示公司简介、核心模型产品与代表模型评测表现
  - 模型测评：基于 AA Intelligence Index v5.1、Terminal-Bench 4.1、FrontierCode 2.0、Terminal-Bench-Science 0.1、Vals Index 五大 2026 主流基准，支持维度切换查看排名、得分、分差、口径备注与测评时间；未公开成绩的模型不计入对应维度排名
  - 综合能力：按 S / A / B 三个能力层级展示综合评分、核心优势与适用场景，支持最多 3 款模型雷达图与指标横向对比
  - 手动刷新：顶部与动态面板均提供「刷新动态」按钮，展示按钮 spinner、顶部进度条、加载提示条，完成后更新行业动态并弹出结果 toast
  - 数据文件：`apps/llm-radar/public/data/llm-data.json` 与 `apps/llm-radar/public/data/news.json`，页脚提供可展开的数据来源链接；可配置 `VITE_NEWS_API_URL` 接入真实资讯接口
  - 单元测试：`npm run test -w @web-tools/llm-radar`（数据完整性、最新型号、国家分组、层级分布、基准排名准确性与工具函数）

- `apps/wechat-agent`：公众号自动更新 Agent + 飞书协作
  - 开发/预览端口：`8901`；技术栈 Vue 3 + Vue Router 4（Hash）+ Vite，后端为 Node 内置 `http` + Vite 中间件插件（无额外后端依赖）
  - 完整方案文档：`apps/wechat-agent/docs/SOLUTION.md`（需求梳理、架构、授权状态机、前后端契约、技术选型、分步实施、测试验收与上线保障）；启动与配置见 `apps/wechat-agent/README.md`
  - 核心页面：运行总览 `/`、选题库 `/topics`、草稿箱 `/drafts`、飞书集成 `/feishu`、设置 `/settings`、模拟飞书授权页 `/mock-feishu-authorize`
  - 内容流水线：选题收集 → 权重筛选（热点 40% / 干货 40% / 情绪 20%）→ AI 写作 → 10 个标题打分 → 封面 SVG → 公众号兼容 HTML → 草稿箱 → 可选飞书审核
  - 飞书授权：未授权调用飞书能力返回 409 `FEISHU_AUTH_REQUIRED`（文案「检测到你在使用飞书相关功能，请授权」），前端全局弹窗点击「去授权」跳转授权页，成功后自动恢复上次操作；「取消链接」确认后清除本地令牌并调用飞书撤销接口，失败进入补偿队列重试
  - 公众号约束：只推草稿不自动群发；认证号群发每日 1 次；个人未认证订阅号 48001；公网 IP 需加入白名单（40164）；实时模式需配置 `WECHAT_COVER_URL`
  - 双模式：未配置凭证时飞书/公众号/AI 写作自动使用演示模式（模拟授权页 + 本地草稿 + 模板写作），配置 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`LLM_API_KEY` 后自动切换实时模式
  - 数据与加密：本地数据 `apps/wechat-agent/data/store.json`（串行写队列 + 原子替换），飞书令牌 AES-256-GCM 加密存储且接口不回传；审计日志记录授权/拦截/取消链接/撤销补偿/能力调用
  - Windows 部署：`npm run start:wechat-agent` 常驻；`apps/wechat-agent/scripts/install-task.ps1` 注册每天 07:30 的 Windows 任务计划程序（`run-daily.ps1` 自动检查并启动服务后调用生成接口）
  - 凭证配置：自动读取 `apps/wechat-agent/.env`（模板 `.env.example`；`.env` 已 gitignore；已有非空环境变量优先），留空凭证保持演示模式，填写后重启自动切换实时模式
  - 单元/接口测试：`npm run test:wechat-agent`（24 项：OAuth state 单次消费与过期、PKCE 授权 URL、实时回调与撤销补偿、取消链接幂等、权限守卫、公众号错误码映射、标题打分、定时计算、`.env` 解析与加载、接口闭环）

后续新增子项目：在 `apps/` 下新建目录并提供独立 `package.json` 即可自动纳入 workspace。
