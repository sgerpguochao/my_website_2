# Design

## Context

当前后端 `backend/app/` 已有 FastAPI + SQLAlchemy 2.x + SQLite + Alembic（`0001` 建有 `users` 表）、`deps.py` 提供 `get_current_user`（Bearer Access 401 鉴权），依赖中已安装 `httpx`（可用于异步流式 HTTP 客户端）与 `python-dotenv`（随 `uvicorn[standard]` 安装）。前端已有 `AuthContext`（`useAuth().profile` 含 `level`/`streak_days`）、`apiClient.ts`（含单飞 `refreshAccessTokenSingleFlight` 与 `Bearer` 注入，但 `apiFetch` 固定 `response.json()` 解析）、`Dashboard.tsx`（管理 `activeId` 锚点高亮，四模块固定在 `<main>` 中）与 `Sidebar.tsx`（固定 4 项 `NAV_ITEMS`）。`DailyGoalList` 内部自管 `items` 勾选状态。

约束：API Key 绝不硬编码、绝不进前端包或 Git；原生 `EventSource` 不支持 POST 与自定义 Header，流式必须走 `fetch` + reader；组件 PascalCase、表 snake_case、API 路径段 kebab-case；零内联 style、Tailwind `dark:`；不引路由库；改动概览页时不得破坏既有 JWT 鉴权与学习 mock 面板行为。

## Goals / Non-Goals

**Goals:**

- 后端完成 `0002` 两表迁移与 4 个聊天接口（3 个普通 JSON 接口 + 1 个 SSE 流式接口），实现按用户隔离持久化和 MiniMax 流式转发。
- 前端新增懒加载 AI 对话页（Chat UI + Markdown + SSE reader 拼接 + 自动滚动），左侧导航以双视图切换（`overview` / `chat`）集成，不改变概览面板本身的数据来源。
- 自动化测试全部使用 mock 上游流与临时 SQLite 库，不在 pytest/CI 中消耗真实 MiniMax Key 或依赖外网。

**Non-Goals:**

- 不把学习统计/目标持久化到后端数据库（学习上下文仅随请求从前端传快照）。
- 不做语音输入、文件上传、模型切换 UI、会话删除/重命名、手动「停止生成」按钮或联网工具调用。

## Decisions

### 1. 后端目录与文件组织（全部复用既有结构）

```text
backend/
├── .env.example                     # 新增：MINIMAX_API_KEY= / MINIMAX_BASE_URL / MINIMAX_MODEL 占位模板（不含真实 Key）
├── alembic/versions/
│   └── 0002_create_chat_tables.py   # 新增：revision="0002", down_revision="0001"
├── app/
│   ├── config.py                    # 修改：load_dotenv(BACKEND_DIR/".env") 后读取 MINIMAX_* 环境变量
│   ├── models.py                    # 修改：追加 Conversation、Message ORM 模型（User 不动）
│   ├── schemas_chat.py              # 新增：Chat Pydantic 模型（避免 schemas.py 继续膨胀）
│   ├── services/                    # 新增目录（新建前先检查无既有同名 service）
│   │   ├── __init__.py
│   │   └── minimax_client.py        # 新增：构建 MiniMax 流式请求与 upstream 客户端封装
│   ├── routers/
│   │   └── chat.py                  # 新增：4 个 /api/chat/* 路由
│   └── main.py                      # 修改：include_router(chat.router)
└── tests/
    └── test_chat.py                 # 新增：monkeypatch mock 上游流的 pytest 用例
```

`config.py` 在文件顶部引入 `from dotenv import load_dotenv` 并执行 `load_dotenv(BACKEND_DIR / ".env", override=False)`（`override=False` 保证系统/命令行显式传入的环境变量优先，测试 monkeypatch.setenv 可生效），随后新增：

- `MINIMAX_API_KEY = os.getenv("MINIMAX_API_KEY", "")`（默认空字符串，运行时判空返回 503，**绝不在启动时强制要求导致后端无法启动**）。
- `MINIMAX_BASE_URL = os.getenv("MINIMAX_BASE_URL", "https://api.minimaxi.com/v1").rstrip("/")`。
- `MINIMAX_MODEL = os.getenv("MINIMAX_MODEL", "MiniMax-M3.1-Flash")`（运维级环境变量覆盖，非前端切换）。
- `MINIMAX_TIMEOUT = httpx.Timeout(60.0, connect=10.0)`（读流超时 60 秒指单次 chunk 读取间隔上限，而非整条流总时长）。

### 2. 数据模型与 Alembic `0002` 迁移

**`conversations` 表**：

| 字段 | 类型 | 约束/说明 |
| --- | --- | --- |
| `id` | Integer | 主键自增 |
| `user_id` | Integer | 非空，外键 `users.id`（`ondelete` 不设级联以免误删），普通索引 `ix_conversations_user_id` |
| `title` | String(100) | 非空；`POST /conversations` 未给 title 时默认「新对话」；流式自动建会话时取 `content.strip()[:20]` |
| `created_at` | DateTime | 非空，默认 UTC now |
| `updated_at` | DateTime | 非空，默认 UTC now，每次成功追加用户消息时更新为当前 UTC now |

**`messages` 表**：

| 字段 | 类型 | 约束/说明 |
| --- | --- | --- |
| `id` | Integer | 主键自增 |
| `conversation_id` | Integer | 非空，外键 `conversations.id`，普通索引 `ix_messages_conversation_id` |
| `role` | String(16) | 非空，取值 `"user"` 或 `"assistant"`（应用层限制，不加 enum 兼容 SQLite 简化） |
| `content` | Text | 非空 |
| `created_at` | DateTime | 非空，默认 UTC now |

- Alembic `0002_create_chat_tables.py` 手动编写 `op.create_table` + 两个 `op.create_index`，`downgrade` 先 `drop_index` 再 `drop_table`（顺序先 `messages` 后 `conversations` 避免外键依赖）。
- `updated_at` 与 `created_at` 用 `datetime.now(timezone.utc)` 生成，序列化时保持 ISO 8601 字符串（与现有 `ProfileResponse` 风格一致，Pydantic 自动处理 `datetime`）。

### 3. MiniMax 流式调用、Prompt 拼装与提前错误握手（核心技术决策）

**上游协议**：MiniMax 提供 OpenAI 兼容接口 `POST {MINIMAX_BASE_URL}/chat/completions`（默认即 `https://api.minimaxi.com/v1/chat/completions`），请求头 `Authorization: Bearer {MINIMAX_API_KEY}`、`Content-Type: application/json`，请求体：

```json
{
  "model": "MiniMax-M3.1-Flash",
  "stream": true,
  "messages": [
    { "role": "system", "content": "<系统提示词>" },
    { "role": "user", "content": "<历史消息1>" },
    { "role": "assistant", "content": "<历史回复1>" },
    { "role": "user", "content": "<本次用户消息>" }
  ]
}
```

**System Prompt 拼装函数 `build_system_prompt(learning_context)`**：
- 固定角色说明（中文）：`你是 StudyPal 的 AI 学习助手，请根据用户的学习数据、学习目标和近期学习趋势给出具体、个性化、可执行的学习建议，适当使用 Markdown 格式（标题、列表、加粗、代码块）使回复清晰易读。`
- 将 `LearningContext` 渲染为结构化中文文本块附在系统提示词内，字段包含：
  - 用户等级 `level`、连续学习天数 `streak_days`、今日学习时长（分钟）`today_minutes`、本周学习时长（分钟）`week_minutes`；
  - 今日目标清单逐行文本（`- [已完成/未完成] 标题（分类）`，截断最多 30 条）；
  - 最近一周每日学习分钟序列 `weekly_trend_minutes`（如 `[45, 90, ...]` 原数组或中文顿号连接）。
- `messages` 历史部分：从 `messages` 表查该会话最近 20 条记录（按 `created_at` 降序取 limit 20 再反转为时间正序），映射 `role` 与 `content` 追加在 `system` 之后，最后追加本次 `role="user"` 的 `content`。

**为什么先握手再返回 `StreamingResponse`（避免 502 无法改状态码）**：
FastAPI 一旦返回 `StreamingResponse` 开始发送响应头，状态码就固定为 200，流中途才发现上游 401/500 无法再返回 502。因此采用**在 endpoint 内预先 `await` 上游响应头**的两段式方案：

```text
1. Endpoint 校验 Key 非空 (否则 503) -> 校验 DB 会话归属 (否则 404)
2. 落库 user 消息并 commit、更新 conversation.updated_at，提交 DB (避免长事务跨流)
3. 创建 client = httpx.AsyncClient(timeout=MINIMAX_TIMEOUT)
4. upstream = await client.send(client.build_request("POST", url, ...), stream=True)
   - try/except httpx.HTTPError -> await client.aclose() -> raise HTTPException(502)
   - if upstream.status_code >= 300 -> await upstream.aread() 读少量错误摘要(不外泄 key) -> await upstream.aclose() -> await client.aclose() -> raise HTTPException(502)
5. 返回 StreamingResponse(event_generator(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
6. event_generator() 内：
   - 先 yield 'data: {"type":"meta","conversation_id":<id>}\n\n'
   - 用 'async for line in upstream.aiter_lines():' 逐行解析上游 SSE（aiter_lines 内部处理 UTF-8 多字节跨 chunk 解码与换行切分，避免中文乱码与半行粘连）
   - 只处理以 'data:' 开头的行（自动跳过 ': ping' 心跳行）：取 data 载荷，若为 '[DONE]' 则 break；否则 json.loads（失败则 continue），取 choices[0].delta.content（注意 content 可能为 null 或空字符串，非字符串则跳过），非空则累加到 full_text 并 yield 我们自定义的 {"type":"delta","content":delta}
   - 上游流正常结束后：若 full_text 非空，使用独立的 'with SessionLocal() as session:' 新短会话 INSERT assistant Message（不复用请求作用域 db Session，规避跨生成器生命周期边界问题），再更新 conversation.updated_at，yield {"type":"done","message_id":<新id>}；随后 yield 'data: [DONE]\n\n'
   - 异常保护：若流中途抛 httpx.HTTPError/网络异常，yield {"type":"error","message":"AI response stream interrupted"} 后结束，不落库半截 assistant 回复（用户消息已保留在 DB）
   - finally 块：'await upstream.aclose(); await client.aclose()' 保证连接必定释放
```

- 对上游 `data:` 行解析做防御：`line[len("data:"):].strip()` 取 JSON，兼容 JSON 前后空格；`choices` 为空数组或 `delta` 缺失时跳过，不抛异常。
- `HTTPException(503)` 与 `HTTPException(502)` 的 `detail` 使用固定安全文案（`"AI service is not configured"` / `"Upstream AI service unavailable"`），**绝不拼接上游原始响应体**，因为上游报错 body 里偶尔回显鉴权信息。

### 4. API 端点规范（本变更全部端点文档化）

通用规则：均需请求头 `Authorization: Bearer <access_token>`（缺失/非 access 类型/过期/签名错统一 **401**，`WWW-Authenticate: Bearer`，复用 `get_current_user`）；非流式接口返回 `application/json`；业务 404/503/502 错误响应结构 `{"detail": "<固定安全文案>"}`，422 为 FastAPI 默认 `{"detail": [...]}` 结构。

| 端点 | 方法 | 请求体 / 参数 | 成功状态与响应体 | 错误码 |
| --- | --- | --- | --- | --- |
| `/api/chat/conversations` | GET | 无 | **200** `Conversation[]`：`[{"id":1,"title":"...","created_at":"ISO","updated_at":"ISO"}]`（仅本人，`updated_at` 降序，空列表 `[]`） | 401 |
| `/api/chat/conversations` | POST | `{"title"?: string}`（可选，`title` trim 后非空且 ≤100 字符，缺省/空串默认 `"新对话"`） | **201** `Conversation`（含 `id` 及时间字段） | 401, 422（`title` 超 100 字） |
| `/api/chat/conversations/{conversation_id}/messages` | GET | path `conversation_id: int` | **200** `Message[]`：`[{"id":1,"role":"user"|"assistant","content":"...","created_at":"ISO"}]`（按 `created_at` 升序、`id` 升序兜底排序，空会话 `[]`） | 401, 404（不存在或非本人） |
| `/api/chat/stream` | POST | 见下方 JSON 结构（`content` trim 后 1–4000 字） | **200** `text/event-stream; charset=utf-8` SSE 帧流（协议见下） | 401, 404（`conversation_id` 非本人或不存在）, 422（空白/超 4000 字/上下文结构错）, **503**（未配置 Key）, **502**（上游连接失败或非 2xx） |

**`POST /api/chat/stream` 请求体 JSON 示例**：

```json
{
  "conversation_id": null,
  "content": "根据我今天的目标完成情况，晚上该怎么安排复习？",
  "learning_context": {
    "level": 1,
    "streak_days": 0,
    "today_minutes": 120,
    "week_minutes": 680,
    "daily_goals": [
      { "title": "阅读 React 文档", "category": "阅读", "completed": true },
      { "title": "算法复盘", "category": "复习", "completed": false }
    ],
    "weekly_trend_minutes": [45, 90, 60, 120, 30, 150, 85]
  }
}
```

- `LearningContext` Pydantic 约束：`level`（int ≥0）、`streak_days`（int ≥0）、`today_minutes`（int ≥0，默认 0）、`week_minutes`（int ≥0，默认 0）、`daily_goals`（`GoalItem[]` 最多 30 项，`GoalItem` 含 `title: str` ≤100、`category: str` ≤30、`completed: bool`）、`weekly_trend_minutes`（`int[]` 每项 ≥0 最多 14 项，默认 `[]`）；`learning_context` 缺省或省略时后端使用全默认空上下文也能正常工作（不强制前端必传，容错降级）。

**SSE 输出帧格式（服务端固定每帧单行 `data: <payload>\n\n`）**：

```text
data: {"type": "meta", "conversation_id": 12}

data: {"type": "delta", "content": "根据你"}

data: {"type": "delta", "content": "今天的目标..."}

data: {"type": "done", "message_id": 45}

data: [DONE]
```

> 序列化使用 `json.dumps(obj, ensure_ascii=False)`（中文不转义 `\uXXXX`，前端按 UTF-8 解码可读性更好且体积更小），行尾统一 `\n\n`；若流中途异常插入一帧 `data: {"type": "error", "message": "Stream interrupted"}` 后直接结束（无 `[DONE]`）。

### 5. 前端组件层级图与模块设计

```text
App (不变: ThemeProvider > AuthProvider > AuthGate)
  +-- Dashboard [修改] (state: isOpen, activeId='overview', activeView='overview'|'chat',
  |                    goalsSnapshot = mockDailyGoals)
        +-- Sidebar [修改: NAV_ITEMS 增加 { id: 'ai-chat', label: 'AI 对话' } 置于概览之后]
        +-- Topbar (不变: 移动菜单按钮 + 标题 + ThemeToggle + UserProfileBar)
        +-- 当 activeView === 'overview' 时:
        |     <main> (原四模块完全不动)
        |       +-- StatCards [原样]
        |       +-- DailyGoalList [修改: 新增可选 prop onGoalsChange]
        |       +-- AiSuggestionPanel [原样]
        |       +-- TrendChart [原样]
        +-- 当 activeView === 'chat' 时:
              <Suspense fallback={懒加载占位 div}>
                +-- ChatPage (lazy 懒加载, 接收 prop learningContext) [新建 components/chat/ChatPage.tsx]
                      +-- ChatSessionBar (会话头部/列表, props: sessions, activeId, onSelect, onNew)
                      |     (桌面端左侧 w-56 会话列表 aside + 顶部「新建对话」按钮; 移动端顶部横向可滚动会话 chips)
                      +-- ChatMessageList (props: messages, isStreaming) [新建 ChatMessageList.tsx]
                      |     +-- 用户气泡 div (ml-auto bg-indigo-600 text-white) 纯文本 whitespace-pre-wrap
                      |     +-- AI 气泡 div (mr-auto bg-white dark:bg-gray-800) + MarkdownMessage (react-markdown)
                      |     +-- 流式光标提示 (isStreaming 时末尾显示省略号/脉冲块 div animate-pulse)
                      +-- ErrorBanner (errorText 非空时渲染 role="alert" 提示 + 关闭按钮)
                      +-- ChatInput (props: disabled, onSend(content)) [新建 ChatInput.tsx]
                            +-- textarea/input (onChange, Enter 发送 / Shift+Enter 换行) + 发送 button
```

**视图切换状态逻辑（`Dashboard.tsx`）**：

- `NAV_ITEMS` 顺序：`overview`（概览）、`ai-chat`（AI 对话）、`daily-goals`（每日目标）、`ai-suggestions`（AI 建议）、`study-trends`（学习趋势）；DOM id 映射表中「AI 对话」对应逻辑 id `'ai-chat'`，但它不渲染带 `id="ai-chat"` 的锚点区块，只走视图切换（避免 `document.getElementById('ai-chat')` 误命中别的节点）。
- `handleSelect(id: string)`：
  - 若 `id === 'ai-chat'`：`setActiveView('chat')`、`setActiveId('ai-chat')`、`setIsOpen(false)`。
  - 否则（4 个锚点项）：若当前 `activeView !== 'overview'`，先 `setActiveView('overview')`，再使用 `requestAnimationFrame(() => { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) })` 等待 React 提交 `<main>` 重新挂载 DOM 后再滚动（若直接同步 `getElementById` 在从 chat 切回 overview 的同一次事件里 DOM 尚未挂载会拿到 `null` 导致不滚动——这是关键边界点！）；已在 `overview` 时直接 `scrollIntoView`；统一 `setActiveId(id)`、`setIsOpen(false)`。

**`DailyGoalList` 可选同步回调（最小侵入采集真实勾选状态）**：

- 新增可选 prop `onGoalsChange?: (goals: DailyGoal[]) => void`（默认 `undefined`，不影响既有不传该 prop 的调用与 SSR 渲染）。
- 在 `toggleGoal` 内计算 `next = prev.map(...)` 后调用 `onGoalsChange?.(next)`；注意在 `setItems(prev => ...)` 函数式更新外部计算或在 `useEffect` 监听 `items` 调用回调：`useEffect(() => { onGoalsChange?.(items) }, [items, onGoalsChange])`（同时初始化也会回传一份初始拷贝，`Dashboard` 用 `useCallback` 包住 `setGoalsSnapshot` 保证引用稳定不触发死循环）。

### 6. 前端 `apiClient` 复用抽取与 SSE Reader 解析

**`apiClient.ts` 最小重构（复用 401 单飞刷新，不重复写刷新逻辑）**：

- 把 `apiFetch` 中「拼 headers + 带 Bearer + `fetch` + 401 触发 `refreshAccessTokenSingleFlight` 并单次重试 + 失败清 token 回调」抽成导出的 `export async function fetchWithAuth(path: string, options: RequestInit = {}, allowRetryOn401 = true): Promise<Response>`。
- `fetchWithAuth` 成功或最终非 2xx 都**原样返回 `Response` 对象**（不消费 body）；当发生 401 且刷新失败时保持原有行为：清 token、触发 `sessionExpiredHandler`，然后**返回那个 401 `Response`** 由调用方决定如何处理。
- 原 `apiFetch` 改为 `const response = await fetchWithAuth(path, options)`，随后保留原有的 `if (!response.ok)` 解析 JSON 抛 `ApiError` 及末尾 `response.json()` 逻辑——`apiFetch` 对外签名和错误语义 100% 不变（Profile 现有测试与行为不回退）。

**`src/services/chatApi.ts`**：

- `listConversationsApi(): Promise<Conversation[]>` → `apiFetch` GET `/api/chat/conversations`。
- `createConversationApi(title?: string): Promise<Conversation>` → `apiFetch` POST `/api/chat/conversations`（body `{}` 或 `{title}`）。
- `listMessagesApi(conversationId: number): Promise<ChatMessage[]>` → `apiFetch` GET `/api/chat/conversations/${conversationId}/messages`。
- `streamChatApi(payload: ChatStreamRequest, callbacks: { onMeta: (conversationId: number) => void; onDelta: (text: string) => void; onDone: (messageId: number) => void; signal?: AbortSignal }): Promise<{ completed: boolean }>`：
  1. 调用 `fetchWithAuth('/api/chat/stream', { method: 'POST', body: JSON.stringify(payload), headers: { Accept: 'text/event-stream' } })`。
  2. 若 `!response.ok`（401/404/422/502/503 或网络错 `fetchWithAuth` 抛出的 `ApiError(0)`）：读取 JSON `detail` 用 `extractErrorMessage` 抛出 `ApiError(status, msg)`（503 由调用方映射为「AI 服务未配置或暂不可用，请联系管理员」）。
  3. 若 `!response.body`（无流 body）直接抛错。
  4. 使用 `reader = response.body.getReader()` 与 `decoder = new TextDecoder('utf-8')` 循环 `await reader.read()`：将 `decoder.decode(value, { stream: true })` 拼入 `lineBuffer`，按 `\n` 切分，**最后一段不完整的行留在 `lineBuffer` 等下一次 chunk 拼接**；对每个完整行去除 `\r` 后，若不以 `data:` 开头跳过，载荷 `data = line.slice(5).trim()`，若 `data === '[DONE]'` 标记 `sawDone = true` 并结束读取；否则 `JSON.parse(data)`（捕获忽略坏帧）按 `type` 调用 `onMeta`/`onDelta`/`onDone`，若 `type === 'error'` 抛出流中断错误（把已收到的 delta 文本留在 UI）。
  5. 流 EOF 时先 flush 剩余 `decoder.decode()` 并处理残留行；返回 `{ completed: sawDone }`。若 `sawDone === false`（未收到 `done`/`[DONE]` 就 EOF）由调用方显示「回复可能不完整」提示但**保留已拼接的 AI 文本**（直接调用组件 state 更新保留字符串）。

### 7. Markdown 渲染与安全配置

- 安装依赖：`react-markdown` 与 `remark-gfm`（最新稳定版）。仅 `ChatMessageList.tsx`（被懒加载的 `ChatPage` 引用）import 它们，Vite 自动单独切出异步 chunk。
- 使用 `<ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml ...>`：`skipHtml` 直接丢弃原始 HTML 节点（`<script>`、带 `onerror` 的 `<img>` 等），且未引入 `rehype-raw`，天然防 XSS。
- 自定义 `components` 覆盖部分 HTML 标签以匹配 Tailwind 暗色样式：
  - `a`：`target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline dark:text-indigo-400"`；
  - `p`：`className="mb-2 last:mb-0 leading-relaxed"`；
  - `ul`/`ol`：`className="my-2 list-disc pl-5 space-y-1"` / `list-decimal`；
  - `code`（行内代码样式 `rounded bg-gray-100 px-1 py-0.5 font-mono text-xs dark:bg-gray-700`）与 `pre`（`my-3 overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100 dark:bg-gray-950` —— 注意 `pre > code` 结构样式协调即可，不强制完美区分语言高亮，不引入高亮库）；
  - `table`：`className="my-3 w-full border-collapse text-xs"`，`th`/`td` 加边框类。
- 全部通过 `className` 实现，零 `style={{}}`。

### 8. 测试策略（不消耗真实付费 API）

- 后端 pytest 扩展 `conftest.py` 临时 SQLite fixture 的 `Base.metadata.create_all`（`Conversation`/`Message` 模型定义在 `models.py` 后自动被建表覆盖，且单独新增一个 Alembic 迁移测试或用临时 subprocess/SQLite 检查 `0001 -> 0002 -> downgrade 0001` 幂等与回滚）；上游 MiniMax 通过 `monkeypatch` 替换 `minimax_client` 中的发送函数（如 `send_upstream_stream` 返回一个模拟的 `httpx.Response` 流对象或直接 monkeypatch `httpx.AsyncClient.send`），构造标准的 `aiter_lines()` 模拟数据。
- 需要测的用例分组：
  - 会话 CRUD 与隔离（401/跨用户 404/时间正序）。
  - 流式接口：mock 上游返回 `200` + 多行 `data: {"choices":[{"delta":{"content":"重点"}}]}` + 含中文半行拼接模拟 → 断言客户端收到 `meta`、`delta` 拼接、`done`、末尾 `[DONE]`，且 DB 落库了完整 assistant 消息，且捕获的上游 JSON 的 `messages[0].content` 包含 `learning_context` 里的天数和目标标题、`messages[-1].content` 等于用户输入。
  - 错误矩阵：`content="   "` 422（且不调用上游 mock 计数为 0）、`content` 4001 字 422、`MINIMAX_API_KEY=""` 503、上游 mock 返回 500 时返回 502 且 DB 无 `assistant` 行、响应体不含测试 Key 字符串。
- 前端验证：`npm run lint`、`npm run build`（确认 `dist/assets/` 中 `react-markdown` 落在独立异步 chunk 而非主包），并通过 Vite SSR 渲染断言 Markdown 富文本元素与 `skipHtml` XSS 过滤、以及 Node 中对 `streamChatApi` 的 SSE 流解析（用合成的 `ReadableStream` 字节流模拟中文跨 chunk 切分 + `[DONE]` 结束）验证逐字拼接与 meta/done 回调。

## Risks / Trade-offs

- **[风险] 用户指定的模型名 `MiniMax-M3.1-Flash` 若与 MiniMax 平台实际 model id 拼写不符，真实调用会返回上游模型错误** → Mitigation：支持后端 `MINIMAX_MODEL` 环境变量覆盖（无需改代码或前端）；在 apply 联调阶段若配置了真实 Key，用最小 `max_tokens` 做一次真实冒烟探测，若报模型不存在如实向用户展示平台错误信息并建议核实控制台模型名。
- **[风险] 切换 chat → overview 时立即 `getElementById` 找不到刚切回的锚点 DOM** → Mitigation：在 `handleSelect` 中先 `setActiveView('overview')` 并放在 `requestAnimationFrame` 回调内执行 `scrollIntoView`（必要时嵌套两次 rAF 确保提交完成）。
- **[风险] 流式过程中用户向上翻历史消息时自动滚动强制拉回底部** → Mitigation：spec 明确要求新消息与流式更新自动滚到底部，本期严格执行 `scrollTop = scrollHeight`；后续如需「用户上翻时暂停自动跟随」另起变更优化。
- **[风险] 改动 `apiClient` 抽 `fetchWithAuth` 可能影响既有 Profile 请求** → Mitigation：仅抽取纯代码搬运，不修改 headers 合并顺序、401 分支条件与 `ApiError` 抛出格式；实施后重跑 Profile 401 刷新联调脚本与 pytest 全量用例回归。
- **[风险] 明文 API Key 曾在聊天中出现** → Mitigation：只写入本地 `backend/.env`（已在 `.gitignore`），前端与文档零明文，pytest 检查 502/503 响应体绝不回显 Key；再次提醒用户在 MiniMax 后台轮换。

## Migration Plan

1. **Phase 1（数据库与后端骨架）**：备份现有 `backend/data/studypal.db`（复制为 `backend/data/studypal.db.bak`，该文件同样被 `.gitignore` 的 `*.db` / `backend/data/` 忽略——注意 `.bak` 后缀若不以 `.db` 结尾需命名 `studypal.db.bak.db` 或放在 `backend/data/` 目录内已被 `backend/data/` 规则覆盖，放在 `backend/data/` 内即可），新增 `Conversation`/`Message` 模型与 `0002` 迁移，编写 `config.py` dotenv 加载与 `.env.example`；执行 `alembic upgrade head` 并验证 `alembic current` 为 `0002` 及前端 `npm run build` 正常。
2. **Phase 2（持久化接口与会话归属）**：实现会话 CRUD/历史消息 3 个接口与 pytest 用例，跑通 pytest。
3. **Phase 3（MiniMax 流式接口）**：安装/确认配置、编写 `minimax_client.py` 与 `/api/chat/stream`、mock 上游 pytest 用例全绿（API Key 由用户自行填入 `backend/.env` 或在实施时向用户确认已写入 `.env` 后做一次真实连通冒烟）。
4. **Phase 4（前端服务层与依赖安装）**：检查已有服务复用（复用 `apiClient` 抽 `fetchWithAuth`），安装 `react-markdown`/`remark-gfm`，实现 `chatApi.ts` 与 SSE 解析，跑 `tsc`/`lint`/`build` 与流解析单测脚本。
5. **Phase 5（前端 Chat UI 与 Markdown/自动滚动）**：实现 `ChatMessageList`、`ChatInput`、`ChatSessionList`/`ChatPage`，用合成 SSE 流验证气泡、Markdown 渲染、防 XSS 与滚动赋值。
6. **Phase 6（导航视图切换集成与跨端总验收）**：修改 `Sidebar.tsx`、`Dashboard.tsx`、`DailyGoalList.tsx`，回归 `ui/dashboard-shell` 全部场景与登录/JWT 流程，跑前后端全量测试。
7. **回滚**：前端 `git revert` 即恢复原 4 项锚点导航；后端 `alembic downgrade 0001`（先备份 `.db`）只删两张聊天表，`users` 与 JWT 登录完全不受影响；`backend/.env` 不提交、删除不影响代码运行（未配置 Key 时后端其他接口正常启动，只有 `/api/chat/stream` 返回 503）。
