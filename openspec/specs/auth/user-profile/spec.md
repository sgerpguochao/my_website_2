# auth/user-profile Specification

## Purpose

提供当前登录用户资料的查询、头像 URL 更新接口，并在 StudyPal Dashboard 顶栏展示头像、用户等级、连续学习天数与退出入口。

## Requirements

### Requirement: Profile 查询接口与默认字段
系统 SHALL 提供 `GET /api/profile` 接口，返回 HTTP 200 及当前用户的 JSON `{ username, avatar_url, streak_days, level }`：新注册用户 `streak_days` 为 0、`level` 为 1、`avatar_url` 为非空字符串的预置默认头像 URL；未通过 Bearer Access Token 鉴权时返回 HTTP 401。

#### Scenario: 查询新注册用户默认 Profile
- **GIVEN** 用户刚注册成功并持有其有效 `access_token`，期间未做任何头像修改
- **WHEN** 客户端携带 `Authorization: Bearer <access_token>` 调用 `GET /api/profile`
- **THEN** 返回 HTTP 200，JSON 中 `username` 为该用户注册名、`streak_days` 为 0、`level` 为 1、`avatar_url` 为非空字符串

#### Scenario: 未携带有效 Token 查询被拒绝（错误场景）
- **GIVEN** 客户端没有登录或仅持有已失效的 token
- **WHEN** 客户端不带 `Authorization` 头或携带过期 token 请求 `GET /api/profile`
- **THEN** 接口返回 HTTP 401 且不返回用户资料数据

### Requirement: 头像 URL 更新与字段保护
系统 SHALL 提供 `PATCH /api/profile` 接口接收 JSON `{ avatar_url }`（仅接受合法的 `http://` 或 `https://` URL 字符串）：更新成功返回 HTTP 200 与最新 Profile JSON 并持久化到 SQLite；`streak_days` 与 `level` MUST NOT 被该接口修改。非法 URL 返回 HTTP 422 且不改变原头像。

#### Scenario: 合法头像 URL 更新成功
- **GIVEN** 已登录用户当前 `avatar_url` 为默认 URL，`level` 为 1，`streak_days` 为 0
- **WHEN** 客户端携带有效 Access Token 调用 `PATCH /api/profile`，请求体为 `{"avatar_url": "https://example.com/avatar.png"}`
- **THEN** 返回 HTTP 200 且响应中 `avatar_url` 为新 URL；随后再次调用 `GET /api/profile` 返回相同新 URL，而 `level` 与 `streak_days` 保持不变

#### Scenario: 非 http(s) 或非法 URL 拒绝（错误场景）
- **GIVEN** 已登录用户当前 `avatar_url` 为某合法 URL
- **WHEN** 客户端调用 `PATCH /api/profile` 传入 `{"avatar_url": "javascript:alert(1)"}` 或 `{"avatar_url": "not-a-url"}`
- **THEN** 接口返回 HTTP 422，原数据库中的 `avatar_url` 未被覆盖

### Requirement: Dashboard 顶栏 Profile 展示与图片容错
Dashboard 顶栏右侧 SHALL 保留原有 `ThemeToggle`，并在其旁展示当前用户头像、用户名、等级（如 `Lv.1` 或 `等级 1`）、连续学习天数（如 `连续学习 0 天`）及「退出登录」按钮；头像图片 MUST 带 `loading="lazy"`，加载失败时降级显示占位色块（含用户名首字符），不使用内联 style。

#### Scenario: 顶栏完整展示用户资料
- **GIVEN** 用户已登录进入 Dashboard，`GET /api/profile` 返回 `username="alice"`、`level=1`、`streak_days=0` 和合法头像 URL
- **WHEN** Dashboard 渲染顶栏用户区
- **THEN** 顶栏显示头像图片（带 `loading="lazy"`）、`alice`、等级 `1`、连续学习天数 `0` 以及「退出登录」按钮，且原有主题切换按钮仍然可见可用

#### Scenario: 头像链接失效降级显示（错误场景）
- **GIVEN** 当前用户 Profile 中的 `avatar_url` 指向一张无法加载的图片地址
- **WHEN** 浏览器触发头像 `<img>` 的加载错误事件（`onError`）
- **THEN** 头像位置展示包含用户名首字符的纯色占位块替代破图图标，用户仍能看到用户名、等级与退出按钮
