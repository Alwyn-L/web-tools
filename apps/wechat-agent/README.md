# WeChat Agent · 公众号自动更新与飞书协作

基于 DeepSeek 分享页 `https://chat.deepseek.com/share/2edwezmsimu6be0v6h` 的需求梳理，落地的可运行全栈项目：

- 每天按定时/手动跑内容流水线：选题收集 → 权重筛选（热点 40% / 干货 40% / 情绪 20%）→ AI 写作 → 10 个标题打分 → 封面 SVG → 公众号兼容 HTML → 草稿箱 → 可选飞书审核。
- 只推公众号草稿、不自动群发；群发前保留人工审核与手动发表确认。
- 完整飞书 OAuth 授权、未授权弹窗（「检测到你在使用飞书相关功能，请授权」）、「去授权」、「取消链接」、令牌加密与撤销补偿。
- 未配置真实凭证时自动进入**演示模式**（模拟飞书授权页 + 本地草稿 + 模板写作），配置凭证后自动切换**实时模式**。

完整需求梳理与落地方案（架构、授权状态机、前后端契约、技术选型、分步实施、测试验收、运行保障）见 [docs/SOLUTION.md](./docs/SOLUTION.md)。

## 快速开始

在仓库根目录执行（PowerShell 示例）：

```powershell
# 如终端未配置 Node 环境变量
$env:Path = "E:\soft\work\nodejs;$env:Path"

# 启动开发服务（Vite 同时提供 /api/* 与前端，端口 8901）
npm run dev:wechat-agent

# 或：构建并用独立 Node 服务运行（生产推荐）
npm run build -w @web-tools/wechat-agent
npm run start:wechat-agent

# 单元/接口测试（24 项）
npm run test:wechat-agent
```

打开 `http://127.0.0.1:8901/`。首次启动自动生成 `data/store.json` 并补齐内置选题池。

### 凭证配置（`.env`）

项目会自动读取 `apps/wechat-agent/.env`（开发 `dev`、预览 `preview`、生产 `start` 均生效）；已存在且非空的环境变量优先，不会被 `.env` 覆盖。目录中已生成 `.env`（本地占位、默认演示模式）与 `.env.example` 模板，填入真实凭证后重启服务即可切换对应模块为实时模式。`.env` 已加入 `.gitignore`，请勿提交真实密钥。

## 页面

| 路由 | 页面 | 关键操作 |
| --- | --- | --- |
| `/` | 运行总览 | 立即生成今日草稿、查看流水线 8 步、最新草稿、发送飞书审核、运行记录、约束提示 |
| `/topics` | 选题库 | 权重与可用量、分类筛选、刷新选题、用指定选题生成草稿 |
| `/drafts` | 草稿箱 | 草稿列表与预览、10 个标题候选及评分、推送草稿箱、发送飞书审核、标记已手动发表 |
| `/feishu` | 飞书集成 | 授权状态/账号信息、「去授权」、「取消链接」、能力卡片、授权流程、审计日志 |
| `/settings` | 设置 | 定时时间、自动推送/自动通知、选题权重、内容来源、运行模式、配置检查清单、部署命令 |
| `/mock-feishu-authorize?state=...` | 飞书授权（演示模式） | 模拟 OAuth 同意页：同意授权 / 取消授权 |

## 运行模式

| 模块 | 演示模式（默认） | 实时模式（自动切换条件） |
| --- | --- | --- |
| 飞书 OAuth | 跳转本地模拟授权页，state/PKCE/单次消费逻辑与真实流程一致 | 配置 `FEISHU_APP_ID` + `FEISHU_APP_SECRET` |
| 公众号草稿 | 生成 `mock_media_*`，草稿保存在本地 | 配置 `WECHAT_APP_ID` + `WECHAT_APP_SECRET`（另需 `WECHAT_COVER_URL`） |
| AI 写作 | 确定性模板写作（与实时输出结构一致） | 配置 `LLM_API_KEY`（OpenAI 兼容接口，失败自动回退模板） |

也可用 `FEISHU_MODE=mock|live`、`WECHAT_MODE=mock|live`、`LLM_MODE=mock|live` 强制模式。

## 环境变量

| 变量 | 说明 |
| --- | --- |
| `AGENT_PORT` | 服务端口，默认 `8901` |
| `AGENT_DATA_DIR` | 数据目录，默认 `apps/wechat-agent/data` |
| `APP_BASE_URL` | 外部访问地址，如 `https://agent.example.com`，用于默认回调地址 |
| `FEISHU_APP_ID` / `FEISHU_APP_SECRET` | 飞书应用凭证；配置后飞书进入实时模式 |
| `FEISHU_REDIRECT_URI` | 飞书回调地址，需与开发者后台安全设置一致，如 `http://127.0.0.1:8901/api/feishu/callback` |
| `FEISHU_SCOPES` | 默认 `auth:user.id:read contact:user.base:readonly offline_access`；同步多维表格需追加 `bitable:app` |
| `FEISHU_TOKEN_KEY` | 令牌 AES-256-GCM 加密密钥，生产环境必须改为高强度随机值 |
| `FEISHU_APPROVAL_CODE` | 可选；配置后草稿审核走飞书审批实例，否则发送消息卡片 |
| `FEISHU_NOTIFY_OPEN_ID` | 可选；指定接收通知的 open_id（默认发给授权人） |
| `FEISHU_BITABLE_APP_TOKEN` / `FEISHU_BITABLE_TABLE_ID` | 可选；多维表格同步目标 |
| `WECHAT_APP_ID` / `WECHAT_APP_SECRET` | 认证公众号凭证；配置后公众号进入实时模式 |
| `WECHAT_COVER_URL` | 实时推送封面素材地址（jpg/png）；站内 SVG 封面仅用于预览 |
| `WECHAT_AUTHOR` | 公众号文章作者名，默认 `AI 内容助手` |
| `LLM_API_KEY` / `LLM_MODEL` / `LLM_API_BASE` | 可选；OpenAI 兼容写作模型配置，默认 `deepseek-chat` / `https://api.deepseek.com/v1` |
| `AGENT_SCHEDULER=0` | 关闭进程内定时调度（测试或仅靠外部任务计划触发时使用） |

> 以上变量均可写入 `apps/wechat-agent/.env`；命令行显示的进程环境变量优先于 `.env`。留空表示未配置，对应模块保持演示模式。

## 接入真实凭证的步骤

### 1. 飞书自建应用

1. 在飞书开放平台创建企业自建应用，记下 `App ID` 与 `App Secret`。
2. 「安全设置 → 重定向 URL」添加：`http://127.0.0.1:8901/api/feishu/callback`（生产替换为域名）。
3. 「权限管理」申请并发布：
   - `auth:user.id:read`
   - `contact:user.base:readonly`
   - `offline_access`（获取 `refresh_token`，令牌可自动续期）
   - 如需同步多维表格：`bitable:app`
4. 如发送消息通知：开启「机器人」能力并发布版本；如走审批：创建审批定义并配置 `FEISHU_APPROVAL_CODE`（审批定义需包含 `draft_title`、`draft_digest`、`draft_id` 三个 input 控件，否则保持留空使用消息卡片）。
5. 配置环境变量 `FEISHU_APP_ID`、`FEISHU_APP_SECRET`、`FEISHU_REDIRECT_URI`、`FEISHU_TOKEN_KEY` 后重启服务。

### 2. 认证微信公众号

1. 确认公众号为**认证服务号或认证订阅号**（个人未认证订阅号无草稿箱/发布权限，调用报 48001）。
2. 「设置与开发 → 基本配置」获取 `AppID` / `AppSecret`，并把服务器公网 IP 加入 **IP 白名单**（否则获取 access_token 报 40164/61004）。
3. 配置 `WECHAT_APP_ID`、`WECHAT_APP_SECRET`、`WECHAT_COVER_URL`（jpg/png）后重启服务。
4. 本项目只调用草稿箱接口（`material/add_material` + `draft/add`），不调用群发接口；请到公众号后台人工审核后手动发表，再回到草稿箱点击「标记已手动发表」。

## Windows 常驻与每日定时任务

```powershell
# 常驻服务（默认 8901；可配合 pm2 / nssm 注册为开机自启服务）
npm run start:wechat-agent

# 注册 Windows 任务计划程序：每天 07:30 触发（系统时区需为 Asia/Shanghai）
powershell -ExecutionPolicy Bypass -File apps/wechat-agent/scripts/install-task.ps1

# 卸载任务
powershell -ExecutionPolicy Bypass -File apps/wechat-agent/scripts/uninstall-task.ps1
```

- 任务名：`WeChatAgent-DailyPublish`。
- 触发时执行 `scripts/run-daily.ps1`：检测 `http://127.0.0.1:8901/api/health`；未运行时自动以隐藏窗口启动 `server/standalone.js`，等待健康检查通过后调用 `POST /api/agent/run`，日志写入 `data/logs/daily.log`。
- 注意：任务计划程序使用 Windows 本地时间；请在终端中执行脚本并确保 `node` 在 PATH 中，或传入 `-NodeExe "C:\path\to\node.exe"`、`-At "07:30"`。
- 进程内调度器也会在服务常驻时按设置的 `scheduleTime` 每天触发一次；两种方式同日只跑一次（以 `scheduler.lastScheduledDate` 去重）。

## 数据、安全与排障

- 数据文件：`data/store.json`（写操作串行队列 + 临时文件原子替换）；日志：`data/logs/app.log`（超过 5MB 自动轮转为 `app.log.1`）与 `daily.log`。
- 飞书令牌使用 AES-256-GCM 加密后写入 `store.json`，接口只返回脱敏信息（如 `open_id` 掩码），不返回明文令牌。
- 修改 `FEISHU_TOKEN_KEY` 后旧令牌无法解密，需要重新授权。
- 常见错误码已映射为可执行提示：公众号 `40164/61004`（IP 白名单）、`48001`（无接口权限）、`40001/42001`（access_token 自动刷新一次后重试）；飞书 `99991679`（缺少 scope）、`99991663`（令牌失效，提示重新授权）。
- 取消链接时若飞书远程撤销失败，会加入补偿队列并在后台定时重试，同时返回 `revokePending: true` 提醒。

## 目录结构

```text
apps/wechat-agent/
├── docs/SOLUTION.md        # 完整需求梳理与落地方案（主要交付物）
├── .env                    # 本地环境变量（已 gitignore；默认演示模式占位）
├── .env.example            # 环境变量模板
├── server/                 # 后端（Node 内置 http，无额外依赖）
│   ├── api.js              # 路由分发、错误处理、Vite 插件与 createApp
│   ├── agent.js            # 8 步流水线、定时调度、草稿/运行记录
│   ├── content.js          # 选题权重、标题打分、HTML/封面生成、定时计算
│   ├── feishu.js           # OAuth(state+PKCE)、回调、取消链接、能力调用、审计
│   ├── wechat.js           # 公众号 token/封面/草稿箱与错误码映射
│   ├── store.js            # JSON 串行存储、原子写、AES-256-GCM
│   ├── standalone.js       # 生产静态资源 + API 服务
│   └── *.test.mjs          # 24 项单元/接口测试（含 .env 解析与加载）
├── scripts/                # Windows 任务计划脚本
├── src/                    # Vue 3 前端
│   ├── views/              # Dashboard / Topics / Drafts / Feishu / Settings / MockFeishuAuthorize
│   ├── components/         # Header、FeishuAuthModal、ConfirmDialog、ToastHost、PipelineSteps
│   ├── store/appStore.js   # 全局状态、授权弹窗、pending 恢复、取消链接、接口动作
│   └── services/api.js     # fetch 封装
└── data/                   # 运行时生成：store.json、logs/
```
