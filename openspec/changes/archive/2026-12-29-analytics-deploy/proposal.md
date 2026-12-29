# Proposal

## Why

StudyPal 目前已有统计卡片、趋势图、AI 对话与 JWT 登录，但首页学习数据仍来自前端硬编码 mock，缺乏真实落库的学习记录、长期学习日历与正向激励的成就体系；同时项目代码虽已具备本地运行能力，却缺少可交付给服务器环境的标准容器化部署配置与运维手册。本变更将学习统计迁移到数据库 SQL 聚合、重构左侧菜单为「学习数据 / AI 对话建议 / 学习目标」三大业务入口，并补齐 Docker/Nginx 部署配置包。

## What Changes

- 新增**学习记录表与 Alembic 迁移（`0003`）**：新建 `study_records` 表（snake_case：`id`、`user_id`、`study_date`、`minutes`、`created_at`），只建新表不动已有 `users`/`conversations`/`messages` 表；提供幂等演示种子脚本（为无学习记录的用户生成过去 35 天的确定性学习记录，保证首次打开图表与日历即有数据），以及 `POST /api/analytics/records` 学习分钟打卡录入接口。
- 新增 **FastAPI 数据库聚合统计接口**（均 Bearer JWT 鉴权、仅统计当前登录用户数据，使用 SQL `SUM`/`COUNT`/按日期分组聚合）：`GET /api/analytics/summary`（累计分钟、活跃天数、连续学习天数、今日分钟）、`GET /api/analytics/calendar`（指定周数范围内逐日日期与聚合分钟，无记录日期补 0）、`GET /api/analytics/trends`（与现有 `TrendChart` 组件 `TrendPoint` 结构一致的周 7 点 / 月 4 周聚合序列）、`GET /api/analytics/achievements`（按 6 条固定规则实时计算成就解锁状态、当前进度与目标阈值）。
- 新增**学习日历热力图组件 `StudyCalendar`**：网格热力图展示每日学习分钟分布，按 0 / 低 / 中 / 较高 / 高 5 档 Tailwind 背景色阶渲染，配颜色图例与 `title` 悬浮提示（日期 + 分钟数），支持窄屏横向滚动与全 0 数据兜底。
- 新增**成就系统面板 `AchievementPanel`**：网格展示徽章卡片，已解锁成就高亮显示并带解锁标识，未解锁显示当前进度 / 目标值进度条（复用静态 Tailwind 类查找表或宽度档位，零内联 style）；接口加载失败展示可读错误提示。
- **BREAKING（导航与主区域结构重塑）**：左侧导航栏**严格改为且仅保留 3 项，依次为「学习数据」「AI 对话建议」「学习目标」**，移除原「概览 / AI 对话 / 每日目标 / AI 建议 / 学习趋势」5 项锚点滚动导航与四模块同页概览布局，改为**三菜单互斥视图切换**（不引入路由库），登录后默认选中第 1 项「学习数据」。各菜单内容归属如下：
  1. **学习数据**（`study-data`，默认视图）：后端聚合指标卡（直接复用现有 `StatCards` 组件）+ `StudyCalendar` 学习日历 + `AchievementPanel` 成就系统 + 趋势图 `TrendChart`（数据源由 mock 切换为后端 `/api/analytics/trends` 聚合数据，组件本身不改）+ **原静态 `AiSuggestionPanel` 建议面板保留在本页底部**（`ai/study-suggestions` 主规范行为不受影响、无需修改）。
  2. **AI 对话建议**（`ai-assistant`）：直接复用现有 MiniMax 流式 AI 对话页 `ChatPage`（历史会话、Markdown、流式功能原样保留，`learningContext` 中的今日/本周分钟数改用聚合 summary 数据）。
  3. **学习目标**（`study-goals`）：直接复用现有 `DailyGoalList` 每日目标清单组件（保持本地勾选状态，通过回调继续同步给 `ChatPage` 的上下文快照）。移动端菜单抽屉点击任意 3 项后关闭抽屉并切换到对应视图。
- **交付生产部署配置包（Docker + Compose + Nginx + 手册），明确只验证配置与生产构建，不在本机实测 Docker 容器运行、不做外部平台发布**：
  - 编写 `backend/Dockerfile`（基于 `python:3.12-slim`，安装 `requirements.txt`，非 root 或精简运行 `uvicorn`，启动前执行 `alembic upgrade head`）、`backend/.dockerignore`（**必须排除 `.env`、`data/`、`.venv`、`__pycache__`，防止本地真实 API Key 和 SQLite 数据库被打进镜像**）。
  - 编写根目录 `Dockerfile.frontend`（多阶段：Node 构建阶段支持 `VITE_BASE` 与 `VITE_API_BASE_URL` 构建参数，生产运行阶段用 `nginx:alpine` 托管静态文件）、`deploy/nginx.conf`（**配置 `/api` 反向代理到后端服务，并对流式接口显式关闭代理缓冲 `proxy_buffering off`、开启 HTTP/1.1 长连接与长读超时以支持 SSE；根路径跳转到前端 base 路径**）、`docker-compose.yml`（前端 Nginx 服务 + 后端服务编排，使用命名卷持久化 `backend/data` SQLite 数据库，通过环境变量/`env_file` 注入 `MINIMAX_API_KEY`、`JWT_SECRET_KEY` 等密钥且禁止把真实值写死在 compose 文件里）。
  - 调整 `vite.config.ts` 支持 `VITE_BASE` 环境变量（默认值保持 `'/MyWebsite/'` 不变，容器/生产部署时可通过 `VITE_BASE=/` 构建根路径产物），保证默认开发与普通 `npm run build` 行为不回归。
  - 编写 `deploy/README.md` 部署手册（服务器前置要求、`.env` 环境变量配置清单与密钥生成方法、构建启动/查看日志/升级迁移/停止与回滚命令、Nginx SSE 注意事项、本机未安装 Docker 故未实测容器运行的诚实声明）。

## Capabilities

### New Capabilities

- `analytics/study-records`: 后端 `study_records` 表与 `0003` 迁移、幂等种子脚本、打卡录入接口（参数与未来日期校验、鉴权）及 summary/calendar/trends 三组 SQL 聚合统计接口行为（含空数据 0 值与日期补零规则）。
- `analytics/achievements`: 后端成就规则计算接口（6 条固定阈值规则、当前进度与目标值、Bearer 鉴权与用户隔离）及前端 `AchievementPanel` 徽章/进度展示与加载异常兜底。
- `analytics/study-calendar`: 前端 `StudyCalendar` 热力图组件的网格渲染、分钟数色阶映射、图例与日期提示、横向滚动与全 0 边界表现。
- `analytics/stats-panel`: 「学习数据」默认统计面板组合行为，包括聚合 StatCards、聚合驱动的趋势图、日历与成就的组装、底部保留原 `AiSuggestionPanel`，以及聚合接口加载中、失败/401 重试或空数据状态处理。
- `ops/deployment`: 容器化部署配置文件与手册的交付规范，包括后端与前端 Dockerfile、构建上下文排除密钥与数据库的 `.dockerignore`、支持 SSE 的 Nginx 反代配置、`docker-compose.yml` 环境变量与数据卷编排、部署文档完备性以及本机验证范围限定（生产构建与静态配置核查通过，不实测 Docker 容器运行、不执行外部平台发布）。

### Modified Capabilities

- `ui/dashboard-shell`: **整体替换原有导航与四模块同页布局需求（REMOVED 原 3 条导航/布局需求并 ADDED 3 条三菜单视图需求，保留未改动的「复用亮暗主题切换」需求不动）**：
  - REMOVED `Dashboard 入口与整体布局`、`桌面端左侧导航定位与高亮`、`移动端导航抽屉交互`（均按规范附 Reason 与 Migration 指向新需求）；
  - ADDED 新需求承接认证门禁与工作台框架、左侧严格 3 菜单「学习数据 / AI 对话建议 / 学习目标」固定顺序与默认第 1 项选中、三菜单互斥视图切换（含各菜单对应页面内容归属与移动端抽屉切换收起）及亮暗/无内联 style 约束。
- `analytics/study-trends`: `MODIFIED` 需求「周/月周期切换」——保留「周趋势 / 月趋势」双 Tab、默认选中「周趋势」、仅一个标签激活的交互，将数据源措辞由本地 mock 数据更新为后端聚合统计接口返回的周/月趋势数据（`TrendChart` 组件代码本身不改，仅父组件传入聚合接口数据）。保留原有两个场景名称；其余两条 SVG 映射与空/零兜底需求不动。

## Out-of-Scope / NOT Doing（不做清单）

- **实时通知**：不做 WebSocket 实时推送、站内消息中心、浏览器 Notification 弹窗、成就解锁即时弹窗推送或 SSE 统计推送；统计数据在用户进入/切换页面或手动刷新时请求。
- **数据导出**：不做 CSV/Excel/PDF/JSON 文件导出、下载按钮或报表导出接口。
- **外部平台真实发布与本机 Docker 实测**：不在本机安装 Docker、不执行 `docker build` / `docker compose up`（本机当前无 Docker CLI），不推送到 GitHub Pages / gh-pages 分支，不部署到任何外部云服务器或 PaaS 平台，不修改生产 DNS/域名。
- **既有学习面板数据源全面入库**：除趋势图改为读取聚合 trends 接口外，「学习目标」页的每日目标清单继续使用前端本地勾选状态（不建 `study_goals` 表、不改勾选入库逻辑）；首页静态 `AiSuggestionPanel` 保留原 mock 文案行为不改。
- **目标打卡与学习时长录入前端表单页**：`POST /api/analytics/records` 仅交付后端接口（供测试与后续接入使用），本期不新增单独的打卡表单页面或计时器组件；成就解锁规则固定写死为配置的 6 条，不做后台可视化自定义成就配置。
- **其他安全与架构重构**：不改动 JWT 双 Token 刷新策略与 Profile 接口；不引入前端路由库 `react-router-dom`；MiniMax API Key 仍只从后端环境变量读取。

## 默认约定（Review 时可调整）

- **种子数据策略**：新增命令行脚本 `backend/scripts/seed_study_records.py`（或 `backend/seed_study_records.py`），幂等逻辑为「仅对当前在 `study_records` 中没有任何记录的用户生成过去 35 天记录」，使用固定随机种子保证可重现，包含最近连续学习日以便「连续学习」类成就在演示中可见；在部署文档中说明演示环境可选执行该种子脚本，正式环境可不执行。
- **连续学习天数规则**：单日 `SUM(minutes) > 0` 记为活跃日；若今天为活跃日则从今天往前连续计数，否则从昨天往前连续计数（今天尚未学习不归零，若最近一次活跃日早于昨天则连续天数为 0）。
- **学习日历色阶阈值**：当日 0 分钟为灰阶（level 0），1–29 分钟为浅绿/浅靛蓝 1 档，30–59 分钟为 2 档，60–119 分钟为 3 档，≥120 分钟为最深 4 档；色板使用与主题一致的 indigo 色阶（`bg-indigo-100` / `200` / `400` / `600` + `dark:` 适配）。
- **Docker 运行拓扑**：Nginx 容器对外暴露 80 端口（映射宿主机如 `${APP_PORT:-8080}:80`），托管前端静态文件并把 `/api/` 反代到 `backend:8000`（SSE 路径共用同一反代但全局关闭 `proxy_buffering` 或针对 `/api/chat/stream` location 精确关闭）；FastAPI 启动命令前先执行 `alembic upgrade head`。`vite.config.ts` 的 `base` 读取 `process.env.VITE_BASE || '/MyWebsite/'`，Nginx 配置默认按根路径 `VITE_BASE=/` 提供静态服务并将非 `/api` 请求回退到 `index.html`。

## Impact

- **数据库**：Alembic 从 `0002` 升级到 `0003` 仅新增 `study_records` 一张表及索引（SQLite 文件本地已备份规范同前；回滚执行 `alembic downgrade 0002` 只删 `study_records`，`users`、对话历史均不受影响）。
- **后端代码**：修改 `models.py`（追加 `StudyRecord`）、`main.py`（挂载 analytics 路由；CORS `allow_methods` 已含 GET/POST 无需改）。新增 `alembic/versions/0003_add_study_records.py`、`app/routers/analytics.py`、`app/schemas_analytics.py`、`seed_study_records.py`、pytest 文件 `tests/test_analytics.py`（全部使用隔离临时 SQLite 库测试 SQL 聚合与规则，不污染开发库）。零新增 Python 包依赖。
- **前端代码**：
  - 修改：`Sidebar.tsx`（`NAV_ITEMS` 改为严格 3 项）、`Dashboard.tsx`（替换锚点滚动与 overview/chat 切换为 3 菜单 `activeMenu` 视图状态，默认 `'study-data'`）、`vite.config.ts`（仅 `base` 支持 `VITE_BASE` 覆盖，默认不变）；`package.json` **无新增 npm 依赖**（复用已装组件与图标 SVG）。
  - 新增：`src/types/analytics.ts`、`src/services/analyticsApi.ts`（**直接复用现有 `apiFetch`**，不新建请求封装——新建前执行复用检查）、`src/components/analytics/StudyDataView.tsx`（「学习数据」面板组合）、`StudyCalendar.tsx`、`AchievementPanel.tsx`（组件全 PascalCase；也可将趋势图 `TrendChart` 保留原路径不动复用）。
- **部署配置交付（新文件，不改动现有本地运行配置）**：`backend/Dockerfile`、`backend/.dockerignore`、`Dockerfile.frontend`、`deploy/nginx.conf`、`docker-compose.yml`、`deploy/README.md`。部署验证任务限定为：静态审查配置完整性 + 常规 `npm run build` + `VITE_BASE=/ npx vite build` 生产构建验证产物路径 + `docker-compose.yml` YAML 解析校验（用 Python `yaml` 或 Node 脚本解析确认语法合法），**明确记录本机未运行 Docker 容器**。
- **回滚方案**：
  - 导航与前端回滚：`git revert` 本变更前端提交即可恢复 ai-chat 版本的左侧 5 项与双视图切换；新增 analytics 组件未被引用不影响构建。
  - 数据库回滚：先备份 `backend/data/studypal.db`（复制到已忽略的 `backend/data/` 目录下 `.bak` 文件），执行 `alembic downgrade 0002` 仅删除 `study_records` 表，用户账号、JWT、AI 对话历史完全保留；或保留该空表仅回滚代码（旧代码不查询它，互不影响）。
  - 部署配置回滚：Docker/compose/Nginx/手册均为新增独立文件，回滚直接删除或 `git revert` 即可，不影响项目现有开发启动脚本与配置。
