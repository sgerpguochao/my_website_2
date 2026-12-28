# auth/session-flow Specification

## Purpose

为浏览器用户提供登录/注册交互界面、登录态恢复、Access Token 过期自动刷新重试与退出登录清理的完整前端会话流程。

## Requirements

### Requirement: 登录与注册表单交互及错误反馈
未登录界面 SHALL 提供登录与注册两种模式切换，包含用户名输入框、密码输入框与提交按钮；提交时调用对应 `/api/auth/login` 或 `/api/auth/register`，成功后保存返回的双 token 并进入 Dashboard，失败时展示可读错误信息且不进入 Dashboard。提交请求进行期间 SHOULD 禁用重复提交。

#### Scenario: 登录成功进入工作台
- **GIVEN** 用户处于登录表单界面且后端账号 `alice_01` 密码 `secret1234` 有效
- **WHEN** 用户输入正确用户名密码并点击登录按钮
- **THEN** 前端收到 HTTP 200 后保存 `access_token` 与 `refresh_token`，界面切换为 StudyPal Dashboard

#### Scenario: 注册冲突或密码错误提示（错误场景）
- **GIVEN** 用户处于注册模式并输入已存在的用户名，或处于登录模式并输入错误密码
- **WHEN** 表单提交后后端分别返回 HTTP 409 或 HTTP 401
- **THEN** 页面停留在表单界面，展示对应的友好错误提示文本（如「用户名已存在」或「用户名或密码错误」），且本地不保存无效 token

### Requirement: 登录态本地持久化与刷新恢复
前端 SHALL 在浏览器本地存储 `access_token` 和 `refresh_token`，页面加载时先检查存储凭证并通过受保护接口校验会话有效性：有效则直接恢复登录态进入 Dashboard，无效或无法恢复时进入未登录登录页。令牌存储 MUST NOT 包含任何硬编码密钥。

#### Scenario: 刷新页面保持登录状态
- **GIVEN** 用户已成功登录，本地存储中包含有效且未过期的 Access Token
- **WHEN** 用户刷新浏览器页面重新加载应用
- **THEN** 应用在会话初始化后展示 StudyPal Dashboard，无需重新输入账号密码

#### Scenario: 本地残留无效 Token 自动降级（错误/边界场景）
- **GIVEN** 本地存储中存在已过期或伪造的 `access_token`，且对应的 `refresh_token` 也无效（调用刷新接口返回 401）
- **WHEN** 用户刷新浏览器页面或触发会话恢复校验
- **THEN** 前端清除本地失效 token，页面回落到登录/注册界面且不在控制台抛出未捕获异常

### Requirement: 401 自动刷新与原请求重试
前端发起受保护 API 请求收到 HTTP 401 且本地持有 `refresh_token` 时，SHALL 调用 `POST /api/auth/refresh` 刷新令牌；刷新成功则更新本地 token 并用新 Access Token 重试原请求（原请求最多自动重试一次）；若并发产生多个 401 SHOULD 合并为一次刷新调用以避免重复轮换冲突。

#### Scenario: Access Token 过期后透明刷新成功
- **GIVEN** 本地有有效 `refresh_token`，但当前 `access_token` 已过期导致 `GET /api/profile` 首次返回 HTTP 401
- **WHEN** 前端请求封装捕获到该 401 响应
- **THEN** 前端自动调用刷新接口获取新双 token 并携带新 `access_token` 重发 `GET /api/profile`，最终向调用方返回 HTTP 200 结果

#### Scenario: 刷新失败后请求不陷入死循环（错误场景）
- **GIVEN** 原受保护请求返回 401，且随后的刷新接口请求也返回 401
- **WHEN** 前端处理刷新失败结果
- **THEN** 原请求最多重试 0 次（直接终止重试），清除本地登录凭证并将界面切换至登录页

### Requirement: 退出登录清理会话
已登录状态下触发「退出登录」操作时，系统 SHALL 清除本地存储的 `access_token` 与 `refresh_token` 及内存中的用户 Profile，并将界面切换回未登录登录界面。

#### Scenario: 用户主动退出登录
- **GIVEN** 用户已登录并正在浏览 StudyPal Dashboard
- **WHEN** 用户点击顶栏的「退出登录」按钮
- **THEN** 本地存储中的两个 token 均被移除，内存认证状态清空，页面立即显示登录/注册界面
