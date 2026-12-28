# auth/token-refresh Specification

## Purpose

通过 Refresh Token 轮换机制延长登录会话，并对受保护接口执行严格的 JWT 类型与签名有效期校验，拒绝过期、伪造或跨类型滥用凭证。

## Requirements

### Requirement: Refresh Token 换取新令牌与轮换
系统 SHALL 提供 `POST /api/auth/refresh` 接口接收 JSON `{ refresh_token }`：当 Refresh Token 签名有效、未过期（默认有效期 7 天）、类型为 refresh 且属于当前有效凭证时，返回 HTTP 200 及新的 `access_token`（有效期默认 30 分钟）、新的 `refresh_token` 和 `token_type`；签发新对后旧 Refresh Token MUST 立即失效，再次使用返回 HTTP 401。

#### Scenario: 有效 Refresh Token 刷新成功
- **GIVEN** 用户刚通过登录获得未过期的 `refresh_token`
- **WHEN** 客户端调用 `POST /api/auth/refresh`，请求体为 `{"refresh_token": "<有效refresh_token>"}`
- **THEN** 返回 HTTP 200，包含新的非空 `access_token`、与旧值不同的新 `refresh_token` 和 `token_type="bearer"`

#### Scenario: 已轮换的旧 Refresh Token 重放（错误场景）
- **GIVEN** 某 Refresh Token 刚被用于成功调用一次刷新接口并换发了新 Token
- **WHEN** 客户端再次携带旧的 `refresh_token` 调用 `POST /api/auth/refresh`
- **THEN** 返回 HTTP 401，不签发新 token，且不使已换发的新 token 失效

### Requirement: Refresh Token 类型与有效期约束
刷新接口 SHALL 拒绝非 refresh 类型的 JWT（例如 Access Token）、签名被篡改的字符串以及超过有效期的 Refresh Token，统一返回 HTTP 401。

#### Scenario: 误用 Access Token 调用刷新接口（错误场景）
- **GIVEN** 客户端持有刚登录签发的有效 `access_token`
- **WHEN** 客户端把该 `access_token` 作为 `refresh_token` 字段值传给 `POST /api/auth/refresh`
- **THEN** 返回 HTTP 401，响应中不包含新 token

#### Scenario: 过期或伪造签名 Token（错误场景）
- **GIVEN** 一个超过 7 天有效期或签名内容被篡改的字符串
- **WHEN** 客户端将其作为 `refresh_token` 调用 `POST /api/auth/refresh`
- **THEN** 返回 HTTP 401，不签发新 token

### Requirement: 受保护接口 Bearer 鉴权
受保护接口（如 `GET /api/profile`）SHALL 要求请求头 `Authorization: Bearer <access_token>`，且凭证 MUST 是签名有效、未过期且 `type` 为 access 的 JWT；缺失凭证、格式非 Bearer、凭证过期或携带 Refresh Token 访问时 MUST 返回 HTTP 401。

#### Scenario: 有效 Access Token 正常鉴权
- **GIVEN** 用户持有未过期且类型为 access 的 JWT
- **WHEN** 客户端携带 `Authorization: Bearer <有效access_token>` 请求 `GET /api/profile`
- **THEN** 接口通过鉴权并返回 HTTP 200（具体业务字段见 `auth/user-profile`）

#### Scenario: 缺少凭证或类型不符（错误场景）
- **GIVEN** 客户端持有有效的 Refresh Token 或已过期 Access Token
- **WHEN** 客户端在不带 `Authorization` 头、携带 `Bearer <refresh_token>` 或携带过期 Access Token 三种情况下分别请求 `GET /api/profile`
- **THEN** 三次请求均返回 HTTP 401
