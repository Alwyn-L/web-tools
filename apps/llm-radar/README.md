# LLM Radar · 中美头部大模型公司洞察

一个全新的前端 Web 项目（Vue 3 + Vue Router + Vite），用于统计与展示中美两国最顶级大模型公司的相关信息。项目采用标准前端工程化结构，包含多路由页面、全局设计规范、响应式布局、手动刷新行业动态以及完整的测试验证。

> 数据说明：本项目展示的公司信息、模型测评分值与行业动态均为**基于公开资料整理的演示快照**（截至 2026-12-25），已更新至 GPT-6.3 Astra、Claude Opus 5.6、DeepSeek-V4.1-Flash-1214、Gemini 4 Neon、Kimi K3.1 Pro 等最新公开型号；并非官方实时榜单，不同模型版本、思考档位、Agent 框架与评测版本均会导致结果差异，仅供功能展示与趋势参考。未公开的基准成绩留空（不计入该维度排名），页面底部提供可展开的数据来源链接。

## 功能总览

- **全景总览**（`/`）：关键指标卡、三大分类模块入口、综合能力 Top 3 与最新行业动态。
- **国家分类**（`/countries`）：
  - 严格按照**中国、美国**两个维度分组展示；
  - 每个国家呈现头部大模型公司列表、公司简介、核心亮点、核心模型产品（名称 / 类型 / 开源属性 / 说明）、总部与成立时间、官网入口；
  - 每家公司在卡片底部标注代表评测模型、综合评分与能力等级。
- **模型测评**（`/benchmarks`）：
  - 基于 2026 年主流评测基准：**AA Intelligence Index v5.1、Terminal-Bench 4.1、FrontierCode 2.0、Terminal-Bench-Science 0.1、Vals Index**；
  - 支持切换不同评测维度，展示当前维度的模型**排名、得分、与国家榜首的分差、测评时间、口径备注**、基准说明与参评统计；
  - 每个维度下得分按从高到低排序，并以进度条直观对比；未公开成绩的模型不计入该维度排名并在页脚列出。
- **综合能力**（`/capabilities`）：
  - 按综合评分划分 **S 旗舰领跑级（≥90）/ A 主力进阶级（85–89.9）/ B 场景专精级（<85）** 三个层级；
  - 支持按层级筛选，展示综合评分、综合排名、核心优势领域、适用场景、上下文与开源属性；
  - 支持选择最多 3 款模型加入对比，弹窗内提供**多维能力雷达图**与指标明细对比表（综合评分、5 项基准、开源属性、核心优势、适用场景）；
  - 支持 `Esc` 关闭对比弹窗。
- **手动刷新行业动态**：
  - 顶部导航栏与「最新行业动态」面板均提供「刷新动态」按钮；
  - 刷新期间按钮禁用并显示 `spinner` 与「刷新中…」，页面顶部出现进度条，导航下方与动态面板内均展示「正在拉取最新的大模型行业动态…」加载提示；
  - 刷新完成后自动更新动态列表、快照时间与「上次刷新」记录，并弹出 toast 结果反馈（新增条数 / 已是最新 / 失败原因）；
  - 请求附带时间戳参数并设置 `cache: 'no-store'`，确保绕过浏览器缓存。
- **交互与适配**：路由切换带过渡动画，完整响应式适配桌面端、平板端与移动端；表格在窄屏下支持横向滚动；支持 `prefers-reduced-motion`。

## 技术栈

- Vue 3（`<script setup>` 组合式 API）
- Vue Router 4（Hash 模式路由，静态部署无需服务端 rewrite）
- Vite 8（构建与开发服务器）
- 原生 CSS 设计变量 + 全局样式规范（`src/styles/global.css`）
- Node 内置测试运行器（`node --test`）进行数据完整性与工具函数测试

## 目录结构

```text
apps/llm-radar/
├── public/
│   ├── favicon.svg
│   └── data/
│       ├── llm-data.json        # 公司 / 模型 / 基准 / 能力层级基础快照
│       └── news.json            # 最新行业动态快照
├── src/
│   ├── components/
│   │   ├── AppHeader.vue        # 顶部导航、导航切换与刷新动态按钮、加载提示
│   │   ├── CompanyCard.vue      # 公司信息卡（简介、核心模型、代表评测）
│   │   ├── ModelCompare.vue     # 模型对比弹窗（雷达图 + 指标明细）
│   │   ├── NewsPanel.vue        # 最新行业动态列表与面板内刷新
│   │   └── ToastHost.vue        # 全局操作结果提示
│   ├── router/index.js          # 基础路由结构与页面标题
│   ├── services/llmApi.js       # 数据接口层（快照与行业动态请求）
│   ├── store/llmStore.js        # 全局响应式状态与刷新逻辑
│   ├── styles/global.css        # 全局样式规范、设计变量与通用组件样式
│   ├── utils/llm.js             # 排名、层级分组、国家汇总、雷达坐标等纯函数
│   ├── views/
│   │   ├── OverviewView.vue
│   │   ├── CountriesView.vue
│   │   ├── BenchmarksView.vue
│   │   └── CapabilitiesView.vue
│   ├── App.vue                  # 应用外壳、路由过渡、骨架屏、错误重试、页脚
│   └── main.js
├── tests/
│   ├── data.test.mjs            # 数据完整性、分组与排名准确性测试
│   └── utils.test.mjs           # 工具函数单元测试
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## 快速开始

在仓库根目录 `web-tools/` 下执行（端口固定为 `8900`）：

```powershell
# 如当前终端未配置 Node 环境变量，先执行（PowerShell）
$env:Path = "E:\soft\work\nodejs;$env:Path"

# 安装依赖（首次或新增依赖后执行）
npm install

# 启动开发服务器（apps/llm-radar）
npm run dev:llm-radar

# 生产构建
npm run build -w @web-tools/llm-radar

# 预览生产构建
npm run preview:llm-radar

# 运行单元测试
npm run test -w @web-tools/llm-radar
```

也可以直接进入本目录执行：

```powershell
cd apps/llm-radar
npm run dev
npm run build
npm run preview
npm test
```

启动后访问：

- 本机：`http://localhost:8900/`
- 局域网：`http://10.20.31.63:8900/`

## 数据刷新与扩展

### 静态快照模式（默认）

- 基础数据：`public/data/llm-data.json`（公司、核心模型、代表评测模型、基准定义、能力层级、数据来源 `meta.sources`）。
- 行业动态：`public/data/news.json`（`items` 数组，`publishedAt` 建议使用 `YYYY-MM-DD`）。
- 点击「刷新动态」时会重新请求 `data/news.json?_ts=时间戳`，若替换了该文件或由部署平台更新，页面会立即展示最新内容并提示新增条数。

### 接入真实行业资讯接口

可在启动或构建时设置环境变量 `VITE_NEWS_API_URL`（需支持跨域并返回 `{ source, updatedAt, items: [...] }` 结构）：

```powershell
$env:VITE_NEWS_API_URL = "https://example.com/api/llm-news"
npm run dev:llm-radar
```

### 更新基础快照

直接编辑 `public/data/llm-data.json` 并保持字段结构不变即可；修改后请运行 `npm run test -w @web-tools/llm-radar` 校验数据完整性（例如每个公司必须恰有 1 款代表评测模型、模型层级需与综合评分阈值一致、模型引用的基准 ID 必须存在且分值在 0–100 之间）。`models[].scores` 支持缺省或省略未公开的基准项，并在 `models[].scoreNotes` 中记录评测版本 / 思考档位 / Agent 框架等口径差异；确认更新的时间写入 `meta.snapshot` 与 `meta.verifiedAt`。

### 2026-12 数据快照覆盖

- 中国 6 家：深度求索（DeepSeek-V4.1-Flash-1214）、阿里通义千问（Qwen4-Max）、字节豆包（Seed 2.2 Turbo）、智谱（GLM-5.4）、月之暗面（Kimi K3.1 Pro）、百度文心（ERNIE 5.5 Flash Preview）
- 美国 5 家：OpenAI（GPT-6.3 Astra）、Anthropic（Claude Opus 5.6）、Google DeepMind（Gemini 4 Neon）、Meta AI（Muse Ember 1.1）、xAI（Grok 4.6）
- 说明：Meta 已于 2026 年将前沿模型切换至 Muse 系列（Llama 5 尚未发布）；xAI 当前公开旗舰仍为 Grok 4.6（Grok 4.8 尚未正式发布）；字节 Seed 2.2 Turbo 官方尚未公布标准基准表，因此 `scores` 为空并在能力摘要中标注第三方参考数据。

## 测试与验证

- 单元测试：`npm run test -w @web-tools/llm-radar`
  - `data.test.mjs`：校验国家分组（中国 6 家 / 美国 5 家）、公司与模型字段完整性、最新代表型号（GPT-6.3 Astra / Claude Opus 5.6 / DeepSeek-V4.1-Flash-1214 等）、公司—模型关联、综合能力层级分布（S 4 / A 5 / B 2）、5 项基准榜首 / 参与数量 / 排序结果、行业动态字段与时间排序。
  - `utils.test.mjs`：校验国家元数据、基准排名与分差、综合评分排序与层级分组、国家汇总指标、雷达图坐标与多边形生成、日期格式化。
- 浏览器功能验证清单：
  1. 点击顶部「刷新动态」或动态面板按钮：可观察到按钮加载态、顶部进度条、加载提示条，结束后出现成功 toast 并更新「上次刷新」时间；
  2. 「国家分类」：确认中国 6 家、美国 5 家，卡片内核心模型与代表评测信息正确；
  3. 「模型测评」：逐个切换 5 个基准维度，确认排名、得分、口径备注、测评时间与未公开提示更新且最高分模型与数据一致；
  4. 「综合能力」：筛选 S/A/B 层级，选择 2–3 款模型加入对比，确认雷达图与指标对比表正确渲染；
  5. 响应式：在桌面（≥1280px）、平板（约 768px）与手机（约 390px）尺寸下确认布局无横向溢出（表格容器内部滚动）、导航与按钮可正常操作。

## 部署

构建产物位于 `apps/llm-radar/dist/`，可直接部署到任意静态托管服务（Nginx、对象存储、Vercel、Netlify 等）。路由采用 Hash 模式（`/#/countries` 等），无需额外配置服务端回退规则；如需使用 History 模式，请将 `src/router/index.js` 中的 `createWebHashHistory` 替换为 `createWebHistory` 并为服务器配置回退到 `index.html`。

## 浏览器兼容性

已在 Chromium 内核浏览器（Chrome / Edge）完成桌面、平板与移动视口验证；代码使用标准 ES2020+、CSS Grid、Flexbox、`backdrop-filter`（非关键增强）与 CSS 变量，兼容现代 Chrome、Edge、Firefox、Safari。
