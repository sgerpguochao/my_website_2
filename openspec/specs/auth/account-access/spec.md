# auth/account-access Specification

## Purpose

提供基于 FastAPI 与 SQLite 的用户注册和登录接口，校验用户名密码凭证、安全哈希存储密码并签发双 JWT，替代无身份识别状态。

## Requirements

### Requirement: 用户注册接口
系统 SHALL 提供 `POST /api/auth/register` 接口接收 JSON `{ username, password }`：用户名满足 3–32 位字母、数字或下划线且全局唯一、密码不少于 8 位时，MUST 创建用户记录（密码以不可逆哈希存储）并返回 HTTP 201 及包含 `access_token`、`refresh_token`、`token_type` 的 JSON；新用户初始 `streak_days` 为 0、`level` 为 1、含非空默认占位 `avatar_url`。不合规输入返回 HTTP 422，重复用户名返回 HTTP 409，均不写入数据库记录。

#### Scenario: 合法信息注册成功
- **GIVEN** SQLite 数据库中不存在用户名为 `alice_01` 的记录且已完成 Alembic 迁移
- **WHEN** 客户端发送 `POST /api/auth/register`，请求体为 `{"username": "alice_01", "password": "secret1234"}`
- **THEN** 返回 HTTP 201，响应 JSON 包含非空的 `access_token`、非空的 `refresh_token` 和 `token_type`（值为 `bearer`），数据库中新增该用户且存储的密码字段不等于明文 `secret1234`

#### Scenario: 重复用户名注册冲突（错误场景）
- **GIVEN** 数据库中已存在用户名 `alice_01`
- **WHEN** 客户端再次使用 `alice_01` 调用 `POST /api/auth/register`
- **THEN** 返回 HTTP 409，且数据库中 `alice_01` 的密码哈希与注册前保持一致（未覆盖原账号）

#### Scenario: 非法用户名或弱密码拒绝（错误场景）
- **GIVEN** 数据库连接正常
- **WHEN** 客户端使用包含特殊符号的用户名 `a!`（不足 3 位且含非法字符）或长度 5 位的密码 `12345` 调用 `POST /api/auth/register`
- **THEN** 返回 HTTP 422，响应不返回 `access_token`，且不创建新用户记录

### Requirement: 用户登录接口
系统 SHALL 提供 `POST /api/auth/login` 接口接收 JSON `{ username, password }`：用户名存在且密码哈希校验匹配时返回 HTTP 200 及新的 `access_token`、`refresh_token`、`token_type`（`bearer`）；用户名不存在或密码错误时 MUST 统一返回 HTTP 401 及错误详情，不签发任何 token。

#### Scenario: 正确凭证登录成功
- **GIVEN** 用户 `alice_01` 已注册且密码为 `secret1234`
- **WHEN** 客户端发送 `POST /api/auth/login`，请求体为 `{"username": "alice_01", "password": "secret1234"}`
- **THEN** 返回 HTTP 200，响应 JSON 同时包含非空 `access_token`、非空 `refresh_token` 和值为 `bearer` 的 `token_type`

#### Scenario: 密码错误或用户不存在（错误场景）
- **GIVEN** 数据库中只有用户 `alice_01`（密码 `secret1234`）
- **WHEN** 客户端使用 `alice_01` 配错误密码或完全不存在的用户名 `ghost_99` 调用 `POST /api/auth/login`
- **THEN** 两种情况均返回 HTTP 401 且不包含任何 token 字段，响应文案不区分是用户不存在还是密码错误
