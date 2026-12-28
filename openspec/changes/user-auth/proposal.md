# Proposal

## Why

StudyPal Dashboard 目前是无身份区分的纯前端页面，学习数据与个人信息无法归属到具体用户。引入基于 FastAPI + SQLite 3 + JWT 的用户认证与基础用户资料（Profile），可以让每位用户拥有独立账号并安全访问自己的学习工作台，同时保持前端构建流程不被 Python 后端影响。

## What Changes

- 新增独立 **FastAPI 后端服务**（后端代码放在独立目录如 `backend/`，自带 Python 依赖清单，不改动 `package.json` 或前端 `npm run build` 流程），使用 **SQLite 3** 持久化数据，并通过 **Alembic** 管理数据库表结构迁移（初始迁移创建 `users` 表）。
- 新增 **用户注册与登录接口**：注册时校验账号唯一性与密码强度并以不可逆哈希存储密码；登录成功签发 **双 JWT（短期 Access Token + 长期 Refresh Token）**；支持退出登录的前端状态清理。
- 新增 **JWT Token 刷新与接口鉴权**：提供 Refresh Token 刷新端点换取新 Access Token（并轮换 Refresh Token）；Profile 等受保护端点校验 `Authorization: Bearer <token>`，过期或无效凭证返回 401。
- 新增 **用户 Profile 查询与头像更新接口**：Profile 包含头像（`avatar_url`）、连续学习天数（`streak_days`）与用户等级（`level`）；支持查询当前登录用户 Profile 及通过 URL 字符串更新头像；新注册用户默认 `streak_days = 0`、`level = 1`、默认占位头像 URL。
- 新增 **前端登录/注册界面与登录态管理**：未登录访问默认展示登录页（可切换注册），登录成功后渲染现有 StudyPal Dashboard；支持页面刷新后的登录态恢复、Access Token 过期时使用 Refresh Token 自动刷新并重试原请求、刷新失败跳转回登录页。
- 更新 **Dashboard 顶栏用户区与入口门禁**：Dashboard 顶栏右侧在保留现有 `ThemeToggle` 的基础上，展示当前用户头像（`loading="lazy"`）、等级、连续学习天数及退出登录按钮。
- **BREAKING**（页面级行为变更）：原行为「未做任何登录校验，默认入口无条件直接渲染 Dashboard」调整为「根据登录态决定渲染登录/注册页或 Dashboard」（通过前端登录态 Context 与状态渲染实现，**不引入路由库**，若已有未登录会话直接访问 Dashboard 需先登录）。

## Capabilities

### New Capabilities

- `auth/account-access`: 后端用户注册与登录行为，包括凭证校验、唯一性约束、密码哈希存储、SQLite 持久化及双 JWT 签发与错误响应。
- `auth/token-refresh`: 双 JWT 刷新机制与受保护接口的 Bearer 鉴权规则，包括有效 Refresh Token 换新并轮换、过期/伪造 Token 拒绝、无凭证访问受保护接口返回 401。
- `auth/session-flow`: 前端登录/注册页面交互、登录态的本地存储与恢复、Access Token 过期时的自动刷新与原请求重试、退出登录清理会话，以及与后端 API 的错误提示交互。
- `auth/user-profile`: 用户 Profile 的后端查询与头像 URL 更新行为（默认值规则、鉴权要求、非法头像 URL 错误处理），以及 Dashboard 顶栏用户头像、连续天数、等级和退出入口的展示行为。

### Modified Capabilities

- `ui/dashboard-shell`: 修改需求「Dashboard 入口与整体布局」——默认入口由「无条件直接渲染 Dashboard」改为「已认证时渲染 Dashboard，未认证时渲染登录/注册界面」；进入 Dashboard 后的布局结构、左侧导航及暗色样式要求保持不变。

## Out-of-Scope / NOT Doing（不做清单）

- **后台管理**：不做管理后台页面、管理员角色权限、用户列表管理、封禁/解封用户或后台查看全量数据功能。
- **认证扩展方式**：不做邮箱验证码激活、忘记密码/找回密码、短信验证、第三方 OAuth（GitHub/Google/微信）登录。
- **头像文件上传存储**：不做图片二进制文件上传到服务器磁盘或对象存储，本期头像更新仅接收合法的 `http(s)` 图片 URL 字符串。
- **等级与连续天数自动计算引擎**：本期等级（`level`）与连续学习天数（`streak_days`）仅作为数据库字段存储与读取（注册给默认值），不实现经验值升级公式或跨天签到自动重算逻辑。
- **Token 黑名单与服务端吊销表**：不建设服务端 Refresh Token 撤销黑名单或复杂的多设备会话管理表（登出主要通过客户端清除令牌与刷新轮换保障；刷新接口按设计校验当前有效 Refresh Token）。
- **学习面板数据按用户隔离**：每日目标、统计卡片、AI 建议与趋势图本期仍沿用现有本地 mock 数据逻辑，不改为按登录用户从后端读取。

## 默认约定（Review 时可调整）

- **账号标识**：注册与登录使用 **用户名 `username`**（3–32 位字母、数字或下划线，全局唯一）+ **密码 `password`**（长度不少于 8 位）；用户表额外关联自增 `id` 或 UUID 主键。
- **令牌有效期默认值**：Access Token 30 分钟，Refresh Token 7 天（具体常量与存储位置在 `design.md` 中定稿）。
- **头像更新方式**：`PATCH` Profile 接口接收 JSON `{ "avatar_url": "https://..." }`；前端展示头像 URL 加载失败时降级显示首字母占位色块而非破图，不使用内联 style。

## Impact

- **新增后端（独立目录 `backend/`）**：FastAPI 应用入口、路由（`/api/auth/register`、`/api/auth/login`、`/api/auth/refresh`、`/api/profile` 等 kebab-case 路径段，具体契约在 design 定稿）、JWT 签发/校验与密码哈希依赖、SQLite 数据库文件（加入 `.gitignore` 避免二进制入库）、Alembic `alembic.ini` 与迁移脚本、独立 Python 依赖文件（如 `requirements.txt`）。预计新增 Python 包：FastAPI、Uvicorn、SQLAlchemy（或 SQLModel）、Alembic、PyJWT（或 python-jose）、pwdlib/passlib（bcrypt）。
- **前端改动**：
  - 修改：`src/App.tsx`（接入认证上下文与登录门禁渲染）、`src/components/dashboard/Dashboard.tsx`（顶栏挂载 Profile 用户区组件）、`.gitignore`（忽略 `backend/.venv`、`__pycache__`、`*.db` 等）。
  - 新增：认证 Context（沿用现有 `ThemeContext` 的 Context 模式，不引入 Redux/Zustand）、登录/注册组件、顶栏 Profile 组件、`src/services/` 下的认证 API 封装（实施前按规则先搜索是否已有可复用服务/请求封装）及对应类型定义。
  - 部署/构建：`npm run build` 与 `npm run lint` 不依赖 Python 后端是否启动；本地联调通过 Vite dev server `server.proxy` 将 `/api` 代理到本地 FastAPI 端口（如 8000）以规避开发跨域问题，生产构建不硬编码 token。
- **回滚方案（涉及数据库迁移与入口门禁，属高风险变更）**：
  1. **代码回滚**：后端为全新独立目录，回滚代码不影响原纯前端构建；前端入口门禁通过 `git revert` 对应提交即可恢复「默认入口直接渲染 Dashboard」的原行为（详见 `ui/dashboard-shell` 的 MODIFIED 基线）。
  2. **数据库回滚**：本期初始 Alembic 迁移只新建 `users` 表，不影响任何既有表（此前无数据库）。回滚时使用 Alembic downgrade 至 base 或直接删除本地 SQLite 数据库文件并重新 `alembic upgrade head` 初始化；执行迁移前先备份 `.db` 文件（如有本地已注册测试数据需保留）。
  3. **依赖隔离**：Python 依赖仅安装在 `backend/.venv` 虚拟环境中，不污染系统全局 Python 环境，也不改变前端 `package-lock.json`。
