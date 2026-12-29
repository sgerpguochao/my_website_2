# ai/chat-stream Specification

## Purpose

提供经后端代理调用 MiniMax 流式模型的对话接口，将用户学习数据摘要融入系统提示词生成个性化回复，通过 SSE 实时推送并在完成后持久化回复内容。

## Requirements

### Requirement: 流式对话接口与 SSE 事件协议
系统 SHALL 提供 `POST /api/chat/stream`（要求 Bearer Access Token 鉴权），接收 JSON `{ conversation_id?: number | null, content: string, learning_context: object }`：`content` 去除首尾空白后长度须在 1–4000 字符内。若未传 `conversation_id` 系统 MUST 为当前用户自动创建新会话（标题取消息前 20 字符）。流式响应 Content-Type MUST 为 `text/event-stream` 并采用以下 UTF-8 SSE 帧序列：`data: {"type":"meta","conversation_id":<会话id>}` → 0 到 N 个 `data: {"type":"delta","content":"<增量文本>"}` → 1 个 `data: {"type":"done","message_id":<消息id>}` → 最后一行 `data: [DONE]`。

#### Scenario: 新建会话自动建库并流式返回回复
- **GIVEN** 已登录用户携带有效 Access Token，MiniMax 上游被配置正常且返回含「重点」二字增量的流式数据
- **WHEN** 客户端调用 `POST /api/chat/stream` 不传 `conversation_id`，`content` 为「帮我规划本周复习重点」
- **THEN** 返回 HTTP 200 且 `Content-Type` 以 `text/event-stream` 开头；首个 JSON 事件为 `type="meta"` 且携带新建会话 id；随后 `delta` 事件按序拼接出完整回复「重点…」；收到 `type="done"` 和末尾 `data: [DONE]`

#### Scenario: 已有会话追加对话并落库完整回复
- **GIVEN** 当前用户名下已有会话 `id=3`，内部有此前历史消息
- **WHEN** 客户端调用 `POST /api/chat/stream` 传 `conversation_id: 3` 及合法 `content`，上游流式回复完成
- **THEN** 首帧 `meta` 的 `conversation_id` 等于 3；收到 `done` 与 `[DONE]` 后查询数据库，该会话新增了 1 条 `role="user"` 消息和 1 条 `role="assistant"` 消息，且 `assistant` 内容等于所有 `delta` 拼接文本（中间代码执行单元可整段落库保存）

#### Scenario: 空白消息或超长消息拒绝（错误场景）
- **GIVEN** 客户端持有有效 Access Token
- **WHEN** 分别提交 `content` 为 `"   "`（纯空白）或长度为 4001 字符的字符串调用 `POST /api/chat/stream`
- **THEN** 两次请求均在流开始前返回 HTTP 422，不写入新的 `user` 或 `assistant` 消息记录，也不向上游 MiniMax 发起模型调用

### Requirement: 学习数据上下文与多轮历史注入
后端在调用 MiniMax `https://api.minimaxi.com/v1/chat/completions` 时 MUST 发送 `model`（默认 `MiniMax-M3.1-Flash`）、`stream: true` 和 `messages` 数组：`messages` 第一条为 `role="system"` 的提示词，内容 MUST 包含指导模型作为 StudyPal 学习助手结合用户学习数据提供建议的文字，并包含 `learning_context` 中用户等级、连续天数及目标/学习时长等学习数据摘要；`messages` 后续 MUST 包含该会话最近最多 20 条历史消息（按时间正序，角色保持 `user`/`assistant`）并以本次 `content` 作为最后一条 `user` 消息。请求头鉴权使用 `Authorization: Bearer <后端 MINIMAX_API_KEY>`，该 Key MUST 仅从后端环境变量读取，绝不出现在响应或日志输出中。

#### Scenario: 学习数据摘要被拼入系统提示词
- **GIVEN** 测试捕获后端发往上游 MiniMax 的请求 JSON
- **WHEN** 用户携带 `learning_context` 包含 `level: 3`、`streak_days: 12`、`daily_goals` 中有一条未完成标题为「微积分错题复盘」的目标发送消息「今天该学什么」
- **THEN** 上游请求 `model` 为配置的模型（默认 `MiniMax-M3.1-Flash`）且 `stream` 为 `true`；`messages[0].role` 为 `system` 且其 `content` 包含 `12`（连续天数）与「微积分错题复盘」；最后一条消息 `role="user"` 且内容等于「今天该学什么」

### Requirement: 鉴权、会话归属与上游异常处理
接口在开启 SSE 流之前 MUST 完成鉴权、会话归属和上游可用性检查：无有效 Access Token 返回 HTTP 401；传入的 `conversation_id` 不存在或不属于当前用户返回 HTTP 404；后端环境变量未配置 `MINIMAX_API_KEY`（空或缺失）返回 HTTP 503；上游连接失败、超时或返回非 2xx 状态码时返回 HTTP 502，且这些前置失败均不落库 `assistant` 消息。

#### Scenario: 未认证或越权会话请求被拒绝（错误场景）
- **GIVEN** 未登录客户端，或已登录用户 A 试图用属于用户 B 的 `conversation_id` 调用流式接口
- **WHEN** 分别发送请求到 `POST /api/chat/stream`
- **THEN** 分别返回 HTTP 401 与 HTTP 404（Content-Type 为 JSON 而非 SSE），数据库不新增 `assistant` 消息

#### Scenario: 未配置 API Key 返回 503（错误场景）
- **GIVEN** 后端环境变量 `MINIMAX_API_KEY` 未设置或为空字符串
- **WHEN** 已登录用户以合法 `content` 调用 `POST /api/chat/stream`
- **THEN** 接口在流开启前返回 HTTP 503，响应 `detail` 提示 AI 服务未配置且不包含任何密钥信息

#### Scenario: 上游服务错误返回 502（错误场景）
- **GIVEN** `MINIMAX_API_KEY` 已配置，但 MiniMax 上游接口返回 HTTP 401/500 或连接超时
- **WHEN** 已登录用户调用 `POST /api/chat/stream`
- **THEN** 后端向上游关闭连接并向客户端返回 HTTP 502 JSON 错误响应，响应体中不出现 API Key 内容
