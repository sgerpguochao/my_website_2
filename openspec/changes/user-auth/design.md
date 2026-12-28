# Design

## Context

当前前端为 React 19 + Vite 8 + Tailwind v4 单页应用（`App.tsx` 渲染 `ThemeProvider` + `Dashboard`，无路由库），`ui/dashboard-shell` 主规范要求默认入口直接展示 Dashboard。`ThemeContext` 直接在 `document.documentElement` 上切换 `dark` 类，因此只要 `ThemeProvider` 保持最外层，登录界面同样能获得 `dark:` 样式能力。

本机环境实测有 **Python 3.12.7**，后端可在 `backend/.venv` 虚拟环境中独立运行。前端没有 `src/services/` 目录或现成 `fetch` 封装（上一轮变更已核查），新建认证 API 服务不违反复用优先原则。

约束要点：密码不可明文存储；缺失/无效凭证一律返回 **401**（不能用框架默认 403）；Refresh Token 轮换且旧值不可复用；API 路径与数据库表/字段命名符合 kebab-case / snake_case；新增后端不破坏前端 `npm run lint`、`npm run build` 与 `package.json`。

## Goals / Non-Goals

**Goals:**

- 后端目录自包含于 `backend/`，通过 Alembic 初始迁移建 `users` 表，提供注册、登录、刷新、Profile 查询与头像 URL 更新五类接口。
- 前端通过 `AuthContext` 管理登录态（不引新状态库、不引路由库），未登录显示登录/注册页，登录后展示现有 Dashboard 并在顶栏集成用户资料与退出按钮。
- 前端请求层统一处理 Bearer 注入、401 触发 Refresh Token 单飞（single-flight）刷新与原请求单次重试。

**Non-Goals:**

- 不引入 React Router、Redux/Zustand，不引入后端 Redis/Celery/PostgreSQL。
- 不做服务端 Token 撤销黑名单表、多设备会话表或邮件发送能力（Proposal 的 out-of-scope 项全部保持不做）。

## Decisions

### 1. 后端目录结构与模块划分（`backend/`）

```text
backend/
├── requirements.txt
├── alembic.ini
├── alembic/
│   ├── env.py
│   ├── script.py.mako
│   └── versions/
│       └── 0001_create_users_table.py
└── app/
    ├── __init__.py
    ├── main.py               # FastAPI() 实例、CORS、挂载 auth 与 profile 路由
    ├── config.py             # JWT_SECRET_KEY(env)、TTL、DB 绝对路径 URL、DEFAULT_AVATAR_URL
    ├── db.py                 # SQLAlchemy engine / SessionLocal / get_db 依赖
    ├── models.py             # User ORM 模型
    ├── schemas.py            # Pydantic v2 请求/响应模型
    ├── security.py           # 密码哈希/校验、JWT 签发/解码、SHA-256 refresh 哈希
    ├── deps.py               # get_current_user（基于 HTTPBearer(auto_error=False)）
    └── routers/
        ├── __init__.py
        ├── auth.py           # 注册 / 登录 / 刷新
        └── profile.py        # Profile 查询与更新
```

- **启动方式**：在 `backend/` 目录下运行 `.venv` 中的 `uvicorn app.main:app --reload --port 8000`。数据库文件默认解析为 `backend/data/studypal.db` 的**绝对路径**（通过 `Path(__file__).resolve().parents[1]` 计算），避免从不同工作目录启动 uvicorn 时误建多个 SQLite 文件。
- **依赖隔离与版本**：`requirements.txt` 固定 Python 3.12 兼容的 `fastapi`、`uvicorn[standard]`、`sqlalchemy>=2.0`、`alembic`、`PyJWT`、`pwdlib[argon2]`；开发/接口验证额外使用 `pytest` 与 `httpx`（配合 FastAPI `TestClient`）。

### 2. 关键库选型与理由

| 决策点 | 选择 | 理由与备选权衡 |
| --- | --- | --- |
| 密码哈希 | `pwdlib[argon2]`（Argon2id） | `passlib` 1.7.4 在 Python 3.12 下有 `crypt` 弃用及 bcrypt 4.x 兼容问题；`pwdlib` 无历史包袱。备选：`pwdlib[bcrypt]`。 |
| JWT 签发/校验 | `PyJWT`（HS256） | 轻量、维护活跃；不使用过度复杂的 `python-jose` crypto 后端。 |
| JWT 唯一性 | 每个 JWT 负载包含 `jti`（UUID4）与 `type` 字段 | **关键细节**：若无 `jti`，同一秒内连续签发的相同 `sub`/`exp`/`type` payload 会产生完全相同的 token 字符串，导致「刷新后新 refresh_token 必须不同于旧值」的断言在快刷新时失败。 |
| 401 vs 403 控制 | `HTTPBearer(auto_error=False)` | FastAPI 默认 `HTTPBearer()` 在缺少 `Authorization` 头时返回 **403**，违反 Spec「无凭证返回 401」。必须设 `auto_error=False` 并在 `deps.py` 手动抛 `HTTPException(401)`。 |
| 头像 URL 校验 | Pydantic `field_validator("avatar_url")` 检查 `http://` 或 `https://` 前缀且长度 ≤ 2048 | 不使用 `AnyHttpUrl`，因为它会把无路径 URL（如 `https://example.com`）规范化为带尾斜杠 `.../`，导致响应字符串与输入不完全一致。校验抛 `ValueError` 由 FastAPI 自动转 **422**。 |

### 3. 数据库模型与 Alembic 迁移

表名 `users`（snake_case），所有字段 snake_case：

| 列名 | 类型 | 约束 / 默认值 |
| --- | --- | --- |
| `id` | Integer | 主键、自增 |
| `username` | String(32) | 非空、唯一索引（Pydantic 同时校验正则 `^[A-Za-z0-9_]{3,32}$`） |
| `hashed_password` | String(255) | 非空，Argon2id 哈希字符串 |
| `avatar_url` | String(2048) | 非空，默认常量 `DEFAULT_AVATAR_URL`（预置非空 https 占位图 URL） |
| `streak_days` | Integer | 非空，默认 `0` |
| `level` | Integer | 非空，默认 `1` |
| `refresh_token_hash` | String(64) | 可空，当前有效 Refresh Token 的 SHA-256 hex 摘要 |
| `created_at` | DateTime | 非空，默认 UTC 当前时间 |

**Refresh Token 轮换持久化（不用黑名单表实现防重放）**：
- `users.refresh_token_hash` 只存「该用户当前最新一次签发的 Refresh Token 摘要」。刷新接口必须同时满足：JWT 签名/有效期合法、`type == "refresh"`、`sha256(提交的token) == users.refresh_token_hash`。匹配后立即生成新 `refresh_token`（新 `jti`）并将新摘要覆盖写回 `users.refresh_token_hash`。
- 旧 token 重放时摘要不再匹配，直接返回 401；用户重新登录时覆盖该摘要（等价于后一次登录轮换前一次刷新链）。该设计只用 `users` 表单列，不违反 Proposal「不建黑名单/多设备会话表」约束。
- Alembic `env.py` 从 `app.config.DATABASE_URL` 动态设置 `sqlalchemy.url`，并开启 `render_as_batch=True` 以兼容 SQLite 表结构迁移。初始版本 `0001_create_users_table.py` 只执行 `create_table('users')` 与索引，不碰任何其他对象。

### 4. JWT 载荷与校验规则

- `HS256`，密钥从环境变量 `JWT_SECRET_KEY` 读取；未设置时使用代码内标注 `DEV_ONLY_SECRET` 的本地开发默认值（禁止生产硬编码，`.env` 已在 `.gitignore` 中）。
- Access Token claims：`sub=str(user.id)`、`type="access"`、`iat`、`exp`（签发时间 + 30 分钟）、`jti=uuid4().hex`。
- Refresh Token claims：`sub=str(user.id)`、`type="refresh"`、`iat`、`exp`（签发时间 + 7 天）、`jti=uuid4().hex`。
- `security.decode_token` 解码后显式校验 `payload["type"] == expected_type`（`"access"` 或 `"refresh"`），类型不符抛 401；`sub` 转为 int 查 `users.id`（用户不存在同样返回 401）。

### 5. API 端点规范（文档化全部接口）

通用约定：
- Content-Type 均为 `application/json`。
- 鉴权接口 Header 格式：`Authorization: Bearer <access_token>`。
- FastAPI 默认校验错误（422）响应格式为 `{"detail": [ { "loc": [...], "msg": "...", "type": "..." } ]}`；主动抛出的业务错误（401/409）响应格式统一为 `{"detail": "<可读英文或中文错误消息>"}`。
- Token 响应结构（三个接口共用）：

```json
{
  "access_token": "<JWT字符串>",
  "refresh_token": "<JWT字符串>",
  "token_type": "bearer"
}
```

| 端点 | 方法 | 鉴权 | 请求体 | 成功响应 | 错误响应 |
| --- | --- | --- | --- | --- | --- |
| `/api/auth/register` | POST | 无 | `{"username": string, "password": string}` | **201** Token 响应 JSON | **422** username 不匹配 `^[A-Za-z0-9_]{3,32}$` 或 password 长度 < 8；**409** 用户名已存在（`detail: "Username already exists"`） |
| `/api/auth/login` | POST | 无 | `{"username": string, "password": string}` | **200** Token 响应 JSON（同时把该新 refresh 摘要写入 `users.refresh_token_hash`） | **401** 用户不存在或密码不符（统一 `detail: "Invalid username or password"`）；**422** 缺少字段等非字符串结构 |
| `/api/auth/refresh` | POST | 无（凭证在 body） | `{"refresh_token": string}` | **200** Token 响应 JSON（新双 token + 更新 DB refresh 摘要） | **401** 签名/过期错误、`type != "refresh"`、token 摘要与 DB 不匹配（含已轮换旧 token 重放） |
| `/api/profile` | GET | Bearer Access | 无 | **200** Profile JSON（见下） | **401** 无头、非 Bearer、`type != "access"`、token 过期或用户不存在 |
| `/api/profile` | PATCH | Bearer Access | `{"avatar_url": string}` | **200** Profile JSON（更新后完整对象） | **401** 未通过 Access 鉴权；**422** `avatar_url` 非 `http(s)` 前缀或超 2048 字符（原数据不变） |

Profile JSON 示例（注册默认值）：

```json
{
  "username": "alice_01",
  "avatar_url": "https://api.dicebear.com/9.x/initials/svg?seed=StudyPal",
  "streak_days": 0,
  "level": 1
}
```

> Profile PATCH 的 Pydantic 请求模型只声明 `avatar_url` 字段，额外传入 `level`/`streak_days` 由模型默认忽略，不映射到 ORM 属性更新，从而保证字段不被篡改。

### 6. 前端组件层级图与模块设计

组件层级树（`+--` 缩进树，新增组件均 PascalCase）：

```text
main.tsx
  +-- App (modified)
        +-- ThemeProvider [复用不改, 最外层确保 <html> dark 类]
              +-- AuthProvider [新建 contexts/AuthContext.tsx]
                    +-- AuthGate (AuthProvider 内部渲染逻辑)
                          |
                          +-- isLoading == true (启动会话恢复中)
                          |     +-- FullScreenSpinner (Tailwind 纯文字/转圈动画 div)
                          |
                          +-- isAuthenticated == false
                          |     +-- AuthPage [新建 components/auth/AuthPage.tsx]
                          |           +-- ThemeToggle [原样复用, 右上角]
                          |           +-- Login/Register mode tabs
                          |           +-- username / password inputs + submit button
                          |           +-- error message <p> (role="alert")
                          |
                          +-- isAuthenticated == true
                                +-- Dashboard [修改顶栏, 其余复用]
                                      +-- Sidebar [复用不改]
                                      +-- Topbar
                                      |     +-- mobile menu button / StudyPal title
                                      |     +-- ThemeToggle [保留在原位左侧]
                                      |     +-- UserProfileBar [新建 components/dashboard/UserProfileBar.tsx]
                                      |           +-- avatar <img loading="lazy"> 或 首字符占位 div
                                      |           +-- username + Lv.{level} + 连续学习 {streak_days} 天
                                      |           +-- Logout Button (退出登录)
                                      +-- main (四个学习 mock 面板组件全部原样不动)
```

**前端文件清单与职责**：

| 文件 | 类型 | 职责说明 |
| --- | --- | --- |
| `src/types/auth.ts` | 新增 | `TokenResponse`、`Profile`、`LoginPayload`、`RegisterPayload` 类型 |
| `src/services/apiClient.ts` | 新增（先检索确认无既有封装） | 统一 `apiFetch(path, options)`：拼接 `import.meta.env.VITE_API_BASE_URL`（默认 `""`，即相对路径 `/api/...`）、注入 `Authorization: Bearer`；401 时通过模块级共享 `refreshPromise` 单飞去重刷新并最多重试 1 次；暴露 `setSessionExpiredHandler` 供刷新失败时通知 Context |
| `src/services/authApi.ts` | 新增 | `loginApi`、`registerApi`、`refreshApi`（内部用不触发重试的裸请求防递归）、`fetchProfileApi`、`updateAvatarApi` |
| `src/contexts/AuthContext.tsx` | 新增（仿照 `ThemeContext` 模式导出 `useAuth`） | 持有 `tokens` 与 `profile` state；token 本地持久化键固定为 `localStorage` 的 `studypal_access_token` / `studypal_refresh_token`；挂载时若有 token 先调 `fetchProfileApi`（内部自动走刷新机制）校验会话，成功进 Dashboard，失败清空 token；`login/register` 成功后立即调 `fetchProfileApi` 拉取 Profile；`logout` 清 token 与 `profile` |
| `src/components/auth/AuthPage.tsx` | 新增 | 登录/注册切换 Tab、受控 `username`/`password` 表单、`isSubmitting` 防重复点击、捕获后端 `detail` 并映射友好中文提示（409 → 「用户名已存在」，401 → 「用户名或密码错误」，422 → 「请输入 3-32 位字母数字下划线用户名及至少 8 位密码」） |
| `src/components/dashboard/UserProfileBar.tsx` | 新增 | 消费 `useAuth().profile`；头像 `<img loading="lazy" onError={...}>` 用局部 state 记录失败 URL，失败或 `avatar_url` 为空时渲染 `bg-indigo-100 dark:bg-indigo-900` 首字符圆块（`username.charAt(0).toUpperCase()`）；显示等级与连续天数文本及退出按钮；若 `profile` 尚未返回则先显示极简占位 loading 文本 |
| `src/App.tsx` | 修改 | `<ThemeProvider><AuthProvider><AuthGate /></AuthProvider></ThemeProvider>`（`AuthGate` 可直接为 AuthContext 导出的轻量包装或 `App` 内部读取 `useAuth` 的子组件） |
| `src/components/dashboard/Dashboard.tsx` | 修改 | 顶栏右侧由只放 `<ThemeToggle />` 改为 `<div className="flex items-center gap-3"><ThemeToggle /><UserProfileBar /></div>` |
| `vite.config.ts` | 修改 | 保持 `base: '/MyWebsite/'` 与 `server.port: 3000` 不变，仅新增 `server.proxy`：`{ '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true } }` |

### 7. 前后端联调与安全配置

- 后端 `CORSMiddleware` 允许来源配置为环境变量 `CORS_ORIGINS`（默认 `http://localhost:3000,http://127.0.0.1:3000`），允许 `GET/POST/PATCH` 与 `Authorization`、`Content-Type` 头，不用 `allow_origins=["*"]` 配合 credentials。
- 开发环境下前端请求相对路径 `/api/...` 经 Vite proxy 转发到 `127.0.0.1:8000` 同端口无跨域问题；构建产物部署到静态服务器时通过构建环境变量 `VITE_API_BASE_URL` 指向真实后端地址（本次不涉及 Pages 部署配置）。
- 前端 `localStorage` 存 token 的 XSS 风险通过 React 默认文本转义（不引入 `dangerouslySetInnerHTML`）缓解；`avatar_url` 仅作 `<img src>` 属性传入且后端限制 `http(s)` 协议，阻断 `javascript:` 伪协议攻击。

## Risks / Trade-offs

- **[风险] 单用户单个 `refresh_token_hash` 会导致同一账号在第二个浏览器登录后，第一个浏览器的 Refresh Token 失效** → Mitigation：这是为免黑名单表而选的有意取舍（单活跃刷新链），在 API 文档中说明；若后续需要多设备并存，再单独建 `refresh_sessions` 表。
- **[风险] `localStorage` 被 XSS 读取 token** → Mitigation：本期纯 React 转义渲染、无第三方不可信脚本注入点，头像 URL 协议白名单校验；若安全等级提升可改为 HttpOnly Cookie（需另行改 CSRF 设计）。
- **[风险] 前端首屏恢复会话时必须先调 `/api/profile` 而阻塞 Dashboard 短暂显示 loading** → Mitigation：`AuthGate` 只在 `isLoading` 初始恢复阶段展示全屏 loading（正常本地请求毫秒级完成），不闪烁登录页再跳 Dashboard。
- **[风险] 422 响应结构是数组而非字符串 `detail`** → Mitigation：前端错误提取函数兼容 `typeof body.detail === 'string'` 和 `Array.isArray(body.detail)`（拼接 `loc` 与 `msg`），避免把数组对象直接渲染导致 React 报错。

## Migration Plan

1. **代码与依赖准备**：先确认可复用服务（已确认无 `src/services/`）；创建 `backend/requirements.txt` 并在 `backend/.venv` 安装依赖；`.gitignore` 追加 `backend/.venv/`、`__pycache__/`、`*.pyc`、`backend/data/`、`*.db`。
2. **数据库初始化（全新，无旧数据丢失风险）**：
   - 编写 `models.py` 与 Alembic 环境（`alembic init` 生成骨架后改 `env.py`），创建 `0001_create_users_table.py`。
   - 在 `backend/` 执行 `alembic upgrade head` 建表；用 `alembic current` 确认版本号为 `0001`。
3. **后端接口实现与自动化测试**：用 FastAPI `TestClient` + 临时独立 SQLite 测试库（`pytest` fixture 注入测试 `DATABASE_URL`，不污染本地开发库）编写 pytest 用例，覆盖 5 个接口全部 200/201/401/409/422 场景（含旧 refresh 重放与跨类型 token 拒绝）。运行 `pytest` 全绿后启动本地 uvicorn。
4. **前端接入（按后续 `tasks.md` Phase 划分并逐 Phase 验证）**：先加 `types`/`services`/`AuthContext` 与组件（未接入口时不影响原页面构建），再改 `App.tsx` 与 `Dashboard.tsx` 顶栏，最后跑 `npm run lint`、`npm run build` 及前后端联调。
5. **回滚步骤**：
   - 前端回滚：`git revert` 前端提交即可恢复无门禁的 `App.tsx` 与顶栏；Vite proxy 配置无 `/api` 请求时完全无副作用。
   - 后端与数据库回滚：停止 uvicorn 后，如需保留测试数据先复制备份 `backend/data/studypal.db`，再执行 `.venv/Scripts/python -m alembic downgrade base` 删除 `users` 表（或直接删除该新建 `.db` 文件并 `alembic upgrade head` 重置）；最后删除或 `git revert` `backend/` 代码目录。前端不依赖 `backend/` 目录存在即可构建。
