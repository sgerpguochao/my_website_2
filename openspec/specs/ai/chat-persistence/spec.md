# ai/chat-persistence Specification

## Purpose

使用 SQLite 持久化保存各用户的 AI 对话会话与消息记录，提供按 JWT 用户严格隔离的会话与历史消息查询接口，刷新页面后对话不丢失。

## Requirements

### Requirement: 对话数据表与迁移
系统 SHALL 提供 Alembic 迁移在现有 SQLite 数据库新增 `conversations` 与 `messages` 两张表：会话表包含 `id`、`user_id`（关联 `users.id`）、`title`、`created_at`、`updated_at`；消息表包含 `id`、`conversation_id`（关联会话 id）、`role`（`user` 或 `assistant`）、`content`、`created_at`。迁移 MUST 只新建这两张表与索引，不修改 `users` 表已有字段，且支持 upgrade/downgrade。

#### Scenario: 执行迁移后新表可用
- **GIVEN** 一个已完成 `0001` 迁移的 SQLite 数据库
- **WHEN** 执行 `alembic upgrade head` 应用 `0002` 迁移
- **THEN** 数据库中存在 `conversations` 和 `messages` 表且包含上述字段，`users` 表原有数据行保持不变

#### Scenario: 迁移可回滚到 0001
- **GIVEN** 已升级到 `0002` 的测试数据库
- **WHEN** 执行 `alembic downgrade 0001`
- **THEN** `conversations` 和 `messages` 表被移除，而 `users` 表仍然存在且账号数据未丢失

### Requirement: 会话列表与新建会话接口
系统 SHALL 提供 `GET /api/chat/conversations` 与 `POST /api/chat/conversations`（均需 Bearer Access Token 鉴权）：`GET` 返回 HTTP 200 及**仅属于当前登录用户**的会话数组（每项含 `id`、`title`、`created_at`、`updated_at`，按 `updated_at` 降序排列）；`POST` 接收可选 `{ "title": string }`（缺省标题为「新对话」）创建属于当前用户的空会话并返回 HTTP 201 及该会话 JSON。未携带有效 Access Token 时返回 401。

#### Scenario: 创建会话并出现在本人列表
- **GIVEN** 用户 `alice` 持有有效 Access Token，且初始没有会话
- **WHEN** 用户先调用 `POST /api/chat/conversations`（body `{}`），随后调用 `GET /api/chat/conversations`
- **THEN** `POST` 返回 201 且 `title` 为「新对话」，`GET` 返回 200 且数组长度为 1、包含刚创建的会话 id

#### Scenario: 多用户会话隔离
- **GIVEN** 用户 `alice` 和用户 `bob` 均已登录，`bob` 名下已有 2 个会话而 `alice` 有 1 个会话
- **WHEN** `alice` 携带自己的 Access Token 调用 `GET /api/chat/conversations`
- **THEN** 返回 200 且只包含 `alice` 的 1 个会话，响应中不包含 `bob` 的任何会话 id

#### Scenario: 未认证访问会话接口（错误场景）
- **GIVEN** 请求未携带 `Authorization` 头或携带过期/无效 token
- **WHEN** 客户端调用 `GET /api/chat/conversations` 或 `POST /api/chat/conversations`
- **THEN** 接口返回 HTTP 401，不返回任何会话数据

### Requirement: 历史消息查询接口
系统 SHALL 提供 `GET /api/chat/conversations/{conversation_id}/messages`（Bearer 鉴权）：当会话存在且属于当前登录用户时返回 HTTP 200 及消息数组（每项含 `id`、`role`、`content`、`created_at`，按 `created_at` 升序排列，空会话返回空数组 `[]`）；当会话不存在**或不属于当前用户**时 MUST 统一返回 HTTP 404。

#### Scenario: 按时间正序读取历史消息
- **GIVEN** 当前用户会话 `id=5` 下已按顺序存有 1 条 `user` 消息和 1 条 `assistant` 消息
- **WHEN** 该用户请求 `GET /api/chat/conversations/5/messages`
- **THEN** 返回 HTTP 200，数组长度为 2，第一条 `role` 为 `user`、第二条 `role` 为 `assistant` 且内容与存储一致

#### Scenario: 跨用户访问他人会话（错误场景）
- **GIVEN** 会话 `id=99` 属于用户 `bob` 而非当前登录用户 `alice`（另有一个不存在的会话 `id=888`）
- **WHEN** `alice` 分别请求 `GET /api/chat/conversations/99/messages` 和 `GET /api/chat/conversations/888/messages`
- **THEN** 两次请求均返回 HTTP 404，响应不泄露 `bob` 的会话标题或消息内容
