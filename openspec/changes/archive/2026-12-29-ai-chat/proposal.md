# Proposal

## Why

StudyPal 目前已有学习概览面板与 JWT 用户体系，但首页的 AI 建议仍是写死的静态 mock 卡片，用户无法就自己的学习情况与 AI 进行真实交互。现在接入 MiniMax 大模型打造支持流式回复、Markdown 渲染和对话历史持久化的 AI 学习助手对话页，让 AI 能结合当前用户的学习数据给出个性化建议。

## What Changes

- 新增**后端对话持久化模型与 Alembic 迁移（`0002`）**：在 SQLite 3 新建 `conversations`（会话）和 `messages`（消息）两张表（snake_case 命名），与 `users` 表外键关联；对话历史按 JWT 登录用户严格隔离。
- 新增**会话与历史消息 REST 接口**：`GET/POST /api/chat/conversations`（查询本人会话列表 / 新建会话）与 `GET /api/chat/conversations/{conversation_id}/messages`（查询指定会话的历史消息）。他人或不存在的会话统一返回 404，未携带有效 JWT 返回 401。
- 新增**流式 AI 对话接口 `POST /api/chat/stream`**：校验 JWT 与请求内容后，将用户消息存入数据库，拼装系统提示词（包含前端传来的用户学习数据摘要与最近对话历史）调用 MiniMax 兼容接口（BaseURL `https://api.minimaxi.com/v1`，默认模型 `MiniMax-M3.1-Flash`，可用环境变量 `MINIMAX_MODEL` 覆盖配置但前端不提供切换），以 **SSE（`text/event-stream`）** 向前端流式推送 `meta`（会话 id）、`delta`（增量文本）、`done`、`error` 事件并以 `data: [DONE]` 结束；流完整结束后将 AI 回复落库。
- **API Key 安全约束**：MiniMax API Key 只允许通过后端环境变量 `MINIMAX_API_KEY`（存于本地已被 `.gitignore` 忽略的 `backend/.env`）读取，严禁写入代码、前端包、规划文档或提交到 Git；前端对话接口复用 JWT 鉴权与 401 刷新机制，不直接接触大模型密钥。未配置 Key 返回 503，上游连接或响应异常在流开启前返回 502。
- 新增**前端 AI 对话页面（Chat UI）**：采用用户气泡（右/主色）与 AI 气泡（左/浅底色）的消息气泡式布局，AI 消息支持 **Markdown 渲染**（段落、标题、列表、加粗、代码块、表格）和流式增量追加显示；新消息发出和流式内容到达时**自动滚动到底部**；顶部/侧边提供「新建对话」按钮与历史会话列表（点击切换会话加载后端历史消息）。流式请求使用 `fetch` + `ReadableStream` reader 解析 SSE（原生 `EventSource` 不支持 POST 与 Authorization 头）。
- 更新**左侧导航与工作区视图切换（不引入路由库）**：左侧导航在「概览」下新增第 5 项「AI 对话」。点击「AI 对话」时右侧工作区切换为对话页面视图（隐藏概览四面板）；点击「概览/每日目标/AI 建议/学习趋势」时切回概览视图并平滑滚动到对应模块；默认激活项仍为「概览」。AI 对话页用 `React.lazy` 懒加载分包，Markdown 依赖不影响概览首屏加载。
- 新增前端 Markdown 渲染依赖 `react-markdown` 与 `remark-gfm`（安全渲染，不启用原始 HTML 注入），以及 Python 流式 HTTP 复用已安装的 `httpx`（不新增 Python 依赖）。前端仅扩展 `apiClient` 暴露不消费响应体的 `fetchWithAuth`（复用既有 Bearer 注入与 401 单飞刷新重试），供流式请求使用。

## Capabilities

### New Capabilities

- `ai/chat-persistence`: 后端对话与消息的 SQLite 存储模型、Alembic 迁移、按用户隔离的会话列表/新建/历史消息查询接口及跨用户 404、鉴权 401 错误规则。
- `ai/chat-stream`: 后端流式对话接口行为，包括 JWT 鉴权、输入校验、用户消息落库、学习数据系统提示词拼装、调用 MiniMax 流式接口转发 SSE 事件协议、完整 AI 回复落库，以及未配置密钥 503、上游异常 502、参数 422 等错误场景。
- `ai/chat-page`: 前端对话页 Chat UI 行为，包括用户/AI 气泡展示、AI 回复 Markdown 渲染、SSE 流式增量拼接、新消息与流式更新自动滚动到底部、历史会话列表切换与新建对话、发送/加载/流式错误提示与空输入拦截。

### Modified Capabilities

- `ui/dashboard-shell`: 修改需求「Dashboard 入口与整体布局」「桌面端左侧导航定位与高亮」「移动端导航抽屉交互」——左侧导航增加「AI 对话」项（共 5 项）；支持「概览工作台（overview）」与「AI 对话（chat）」两种工作区视图互斥切换，概览视图保持原四模块顺序与布局；点击概览内锚点导航项时若处于对话视图则先切回概览视图再平滑滚动定位；移动端抽屉点击「AI 对话」同样关闭抽屉并切换视图；暗色模式与无内联 style 要求不变。保留原有全部场景名称并更新/补充新场景。需求「复用亮暗主题切换」不变。

## Out-of-Scope / NOT Doing（不做清单）

- **语音输入**：不做麦克风采集、语音识别、语音播报/TTS 或任何音频控件。
- **文件上传**：不做图片、PDF、文档等文件选择、上传、预览或多模态附件对话（前端纯文本输入，Profile 头像仍走已有 URL 接口不受本变更影响）。
- **模型切换**：前端不提供模型下拉框或模型参数调节面板；后端固定使用默认模型配置（`MiniMax-M3.1-Flash`），仅运维可通过环境变量改配置。
- **其他既有模块重构**：不改 `ai/study-suggestions` 首页静态建议面板的 mock 行为（它继续保持纯 mock 零 AI 请求，与新对话页互不干扰）；不把每日目标、统计卡片、周/月趋势图的学习数据源迁移到后端入库（本次学习数据仅由前端汇总成只读上下文快照随对话请求发送给后端用于 prompt 生成，后端不建学习统计表）。
- **会话删除、重命名、分享与多模态/联网工具**：不做删除会话、重命名会话标题（标题取首条用户消息前 20 字符自动生成）、对话导出分享、联网搜索或 Function Calling 工具调用；不做流式中途手动「停止生成」按钮（发送中流式未完成期间禁用重复发送）。
- **JWT 多设备策略改动**：不改动上一轮已归档的用户登录/刷新令牌存储与互踢策略，复用现有 Bearer 认证即可。

## 默认约定（Review 时可调整）

- **学习上下文快照**：每次发消息时由前端采集当前用户的 `level`、`streak_days`（来自 `useAuth().profile`）、学习概览时长指标（来自现有统计 mock）、**用户当前勾选状态的真实每日目标列表**（通过给 `DailyGoalList` 增加可选回调 `onGoalsChange` 将最新勾选状态同步给 `Dashboard` 采集，而非死读初始 mock）和周趋势分钟数组。
- **多会话历史**：支持多会话（左侧/顶部会话列表、新建会话按钮），历史消息按 `created_at` 升序返回；对话请求携带最近最多 20 条历史消息传给模型作为上下文。
- **会话内消息长度上限**：单条用户消息 trim 后长度 1–4000 字符（空白消息前端拦截不发送，绕过前端直调 API 返回 422）。
- **MiniMax 模型 ID 确认项**：按用户提供值默认使用 `MiniMax-M3.1-Flash` 与 `https://api.minimaxi.com/v1/chat/completions`；若上游返回模型不存在错误会如实透传 502/上游错误提示，届时以控制台实际可用 model 名为准用环境变量修正。

## Impact

- **后端改动**：
  - 修改：`backend/app/models.py`（新增 `Conversation`、`Message` ORM 模型，不改 `User` 已有列）、`backend/app/main.py`（挂载 chat 路由；现有 `allow_methods` 已包含 GET/POST 足够覆盖新接口）、`backend/requirements.txt`（无需新增包，复用 `httpx`；若需要 dotenv 自动加载 `.env`，`uvicorn[standard]` 已带入 `python-dotenv` 可在启动命令 `--env-file .env` 指定，无需改 Python 代码依赖）、`backend/.env.example`（新增示例模板，仅写 `MINIMAX_API_KEY=` 空占位与 `MINIMAX_BASE_URL`/`MINIMAX_MODEL` 示例，**绝不写真实 key**）。
  - 新增：`backend/alembic/versions/0002_create_chat_tables.py`、`backend/app/schemas_chat.py`（或合并到 `schemas.py`）、`backend/app/services/` 下 MiniMax 流式客户端封装（新建前检查已有 service 代码）、`backend/app/routers/chat.py`、`backend/tests/test_chat.py`。
  - 迁移安全：初始迁移 `0001` 不动，`0002` 仅 `create_table` 新增两张表；回滚 `downgrade base` 前先备份 `.db` 文件。
- **前端改动**：
  - 修改：`package.json` / `package-lock.json`（新增 `react-markdown`、`remark-gfm` 两个运行时依赖）、`src/components/dashboard/Sidebar.tsx`（`NAV_ITEMS` 增加「AI 对话」项）、`src/components/dashboard/Dashboard.tsx`（增加 `activeView` 视图状态、懒加载 `ChatPage`、维护当前目标列表快照）、`src/components/dashboard/DailyGoalList.tsx`（仅增加可选回调 prop，保持原有渲染与默认行为不变）、`src/services/apiClient.ts`（把带 401 单飞刷新的 fetch 逻辑抽出 `fetchWithAuth` 导出，原有 `apiFetch` 复用它且行为不变）。
  - 新增：`src/types/chat.ts`、`src/services/chatApi.ts`（会话/历史接口走 `apiFetch`；SSE 流式请求走 `fetchWithAuth` + `response.body.getReader()` 按行缓冲解析 SSE 帧）、`src/components/chat/ChatPage.tsx`、`ChatSessionList.tsx`、`ChatMessageList.tsx`、`ChatInput.tsx`（全部 PascalCase）。
- **回滚方案（涉及工作区导航行为修改与新增数据库表，属高风险变更）**：
  1. **前端代码回滚**：`git revert` 对应前端提交即恢复左侧 4 项锚点导航与单页概览布局；新增 `ChatPage` 等组件随 `App`/`Dashboard` 回滚不再被引用，原概览与 JWT 登录行为完整恢复。若回滚 `apiClient` 抽取，`learning-dashboard` 既有 Profile 接口请求行为需一并回归验证（抽取前后 `apiFetch` 对外签名与重试语义保持不变，回滚成本低）。
  2. **数据库回滚**：`0002` 只新增两张独立聊天表，不影响 `users` 表与已有登录功能。回滚前备份 `backend/data/studypal.db`，执行 `alembic downgrade 0001` 仅删除 `conversations`、`messages` 两表，账号数据完好；也可保留 `.db` 只回退代码（旧代码不会查询这两张新表）。
  3. **密钥回滚**：密钥仅存于本地 gitignored 的 `backend/.env`，回滚代码不涉及密钥泄露或环境清理问题；用户泄露过的测试 Key 建议在 MiniMax 控制台轮换作废。
