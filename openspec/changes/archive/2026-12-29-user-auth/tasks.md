# Tasks

> 执行纪律：严格按 Phase 顺序执行。每完成一个 Phase（含该 Phase 最后的验证任务）必须立即停止，向用户汇报变更文件与验证结果，等待用户 review 确认后再进入下一 Phase。严禁一次性实现所有 Phase。严禁实现后台管理及其他 out-of-scope 功能。

## Phase 1：后端脚手架、配置模型与 Alembic 初始迁移

- [x] 1.1 复用与环境检查：用 Glob/Grep 检查仓库根目录及 `src/` 是否已存在 `backend/`、`server/`、`requirements*.txt` 或 Python FastAPI/数据库代码，确认无可复用后端服务；在终端运行 `python --version` 确认本机 Python 版本满足 3.12 兼容要求并记录结论
- [x] 1.2 创建 `backend/requirements.txt`（包含 fastapi、uvicorn[standard]、sqlalchemy、alembic、PyJWT、pwdlib[argon2]、pytest、httpx），在 `backend/` 创建 `.venv` 虚拟环境并安装依赖；在 `.gitignore` 追加 `backend/.venv/`、`__pycache__/`、`*.pyc`、`backend/data/`、`*.db`；在 `.venv` 中运行 `python -m pip check` 确认无依赖冲突
- [x] 1.3 编写 `backend/app/__init__.py`、`app/config.py`（`JWT_SECRET_KEY` 读 env 带 DEV_ONLY 默认、HS256、Access TTL 30 分钟、Refresh TTL 7 天、`DEFAULT_AVATAR_URL` 非空 https 常量、`DATABASE_URL` 默认解析到 `backend/data/studypal.db` 绝对路径、`CORS_ORIGINS` 默认本机 3000 端口两域名）、`app/db.py`（engine、SessionLocal、`get_db`）与 `app/models.py`（`users` 表：`id`、`username`、`hashed_password`、`avatar_url`、`streak_days` 默认 0、`level` 默认 1、`refresh_token_hash` 可空、`created_at` 全 snake_case）；在 `.venv` 运行 `python -c "from app.models import User; assert User.__tablename__ == 'users'"` 验证通过
- [x] 1.4 在 `backend/` 配置 `alembic.ini` 与 `alembic/` 目录（`env.py` 从 `app.config.DATABASE_URL` 设置连接并开 `render_as_batch=True`），编写 `alembic/versions/0001_create_users_table.py` 创建 `users` 表及 `username` 唯一索引；执行 `.venv` 下 `alembic upgrade head` 与 `alembic current`，确认输出版本为 `0001` 且 `backend/data/studypal.db` 已生成 `users` 表
- [x] 1.5 阶段验证：在 `backend/.venv` 中确认 `pip check` 无冲突、`alembic current` 为 `0001`，并在项目根目录运行 `npm run build` 确认新增后端目录不影响前端构建；然后停下汇报 Phase 1 变更并等待用户 review 确认

## Phase 2：安全工具、JWT 与注册/登录/刷新接口

- [x] 2.1 实现 `backend/app/security.py`（pwdlib Argon2id 哈希与校验、PyJWT 签发含 `sub`/`type`/`iat`/`exp`/`jti` UUID 的 token、解码校验 `expected_type`、SHA-256 hex 摘要）与 `app/schemas.py`（注册 `username` 正则 `^[A-Za-z0-9_]{3,32}$` 且 `password` 最少 8 位、登录与 Refresh 请求模型、`TokenResponse` 默认 `token_type="bearer"`）；运行 `.venv` Python 单行断言两次连续签发同一用户的 `refresh_token` 字符串不同且密码哈希不等于明文
- [x] 2.2 实现 `backend/app/routers/auth.py`：`POST /api/auth/register`（201 双 token、重复 409、校验失败 422 且不落库、密码哈希入库、新用户 level=1/streak=0/默认头像 URL、初始化 `refresh_token_hash`）、`POST /api/auth/login`（200 双 token 并更新 DB refresh 摘要、用户不存在或密码错统一 401 `Invalid username or password`）、`POST /api/auth/refresh`（200 新双 token 且新 refresh 与旧不同、更新 DB 摘要使旧 token 重放 401、`type` 非 refresh / 过期 / 伪造均 401）；编写 `backend/app/routers/__init__.py` 与 `app/main.py`（FastAPI 实例、按 `CORS_ORIGINS` 配 CORS、挂载 auth 路由）
- [x] 2.3 在 `backend/tests/`（含 `conftest.py` 使用独立临时 SQLite 测试库与 `get_db` override 的 FastAPI `TestClient`）编写认证接口 pytest 用例，覆盖 `auth/account-access` 与 `auth/token-refresh` 中全部 201/200/409/422/401 场景（密码非明文、重复注册不覆盖原密码、弱密码 422、登录防枚举 401、刷新后新旧 token 不同、旧 refresh 重放 401、Access 冒充 Refresh 401）；运行 `pytest` 全绿
- [x] 2.4 阶段验证：在 `backend/.venv` 执行 `python -m pytest -v` 确认本 Phase 全部用例通过；短暂启动 `uvicorn app.main:app --port 8000` 并用 curl 请求 `/openapi.json` 确认包含 3 个 `/api/auth/*` 路径（测完正确关闭监听进程）；确认 `git diff --exit-code package.json` 无改动；然后停下汇报 Phase 2 变更并等待用户 review 确认

## Phase 3：Bearer 鉴权依赖与 Profile 接口

- [x] 3.1 实现 `backend/app/deps.py`：使用 `HTTPBearer(auto_error=False)` 实现 `get_current_user`，缺 `Authorization` 头、非 Bearer 格式、签名无效、过期、`type != "access"`（如传 Refresh Token）或用户不存在时一律抛 `HTTPException(status_code=401)`，绝不返回 403；在 `app/schemas.py` 新增 `ProfileResponse`（`username`/`avatar_url`/`streak_days`/`level`）与 `ProfileUpdateRequest`（`avatar_url` 用 `field_validator` 校验 `http://`/`https://` 前缀且 ≤2048 字符并原样返回字符串，非法抛 `ValueError` 转 422）
- [x] 3.2 实现 `backend/app/routers/profile.py` 并在 `app/main.py` 挂载：`GET /api/profile` 返回 HTTP 200 及 4 字段 JSON；`PATCH /api/profile` 仅更新并持久化 `avatar_url`、返回最新 `ProfileResponse`，请求体额外传 `level`/`streak_days` 被模型忽略不生效
- [x] 3.3 在 `backend/tests/` 新增 Profile 接口 pytest 用例，覆盖 `auth/user-profile` 与 `auth/token-refresh` 的鉴权场景：新用户默认 `streak_days=0`、`level=1` 且 `avatar_url` 非空字符串；无头/非 Bearer/过期 Access/携带 Refresh Token 访问 GET 与 PATCH 均返回 **401 且非 403**；合法 https URL PATCH 200 后二次 GET 一致且 level/streak 不变；`javascript:alert(1)`、`not-a-url` PATCH 返回 422 且原 `avatar_url` 未被覆盖
- [x] 3.4 阶段验证：在 `backend/.venv` 运行全部 `python -m pytest -v` 确认累计所有认证与 Profile 测试全绿；运行 `npm run build` 确认前端构建依旧独立可用；然后停下汇报 Phase 3 变更并等待用户 review 确认

## Phase 4：前端复用检查、类型、API 客户端与认证服务

- [x] 4.1 新建服务前复用检查：用 Glob/Grep 搜索 `src/` 下是否已有 `services/`、请求封装函数或 `AuthContext`、`src/types/auth.ts`，确认无可复用项并记录结论（当前仅有上一轮新增的 `src/types/dashboard.ts` 与 `src/mocks/`）
- [x] 4.2 创建 `src/types/auth.ts`（`TokenResponse`、`Profile`、`LoginPayload`、`RegisterPayload`）与 `src/services/apiClient.ts`：导出 `apiFetch(path, options)`，拼接 `import.meta.env.VITE_API_BASE_URL || ''`、注入 `Authorization: Bearer`；受保护请求收到 401 且本地有 refresh token 时通过模块级共享 `refreshPromise` 合并并发刷新（调用裸刷新避免递归），成功后更新存储并用新 Access Token 重试原请求（最多重试 1 次），刷新失败触发注册的 `setSessionExpiredHandler` 回调；提供统一 `extractErrorMessage` 兼容 `detail` 字符串与 422 `detail` 数组结构；运行 `npx tsc -b` 确认类型编译无错误
- [x] 4.3 创建 `src/services/authApi.ts`：`loginApi`、`registerApi`、裸 `refreshApi`（直接 `fetch` 不经过 `apiClient` 防重试循环）、`fetchProfileApi`、`updateAvatarApi`（走 `apiFetch`）；修改 `vite.config.ts` 保持 `base: '/MyWebsite/'` 与 `server.port: 3000` 不变，仅新增 `server.proxy['/api'] = { target: 'http://127.0.0.1:8000', changeOrigin: true }`；运行 `npx tsc -b` 确认无类型错误
- [x] 4.4 阶段验证：运行 `npm run lint` 与 `npm run build` 均零错误通过；用 Grep 确认 `src/services/` 中 `refreshApi` 直接调用 `fetch` 且 `apiClient` 无 `setInterval` 或无限制重试逻辑；确认 `package.json` 未修改；然后停下汇报 Phase 4 变更并等待用户 review 确认

## Phase 5：认证上下文、登录/注册页与入口门禁

- [x] 5.1 创建 `src/contexts/AuthContext.tsx`：仿照 `ThemeContext` 实现 `AuthProvider` 与 `useAuth`，本地键固定为 `localStorage` 的 `studypal_access_token`、`studypal_refresh_token`；维护 `profile`、`isAuthenticated`、`isLoading`（初始恢复中 true）及 `login`/`register`/`logout` 方法；挂载时本地有 token 则调 `fetchProfileApi` 恢复会话，失败清 token 回落未登录；`login`/`register` 成功保存双 token 后立即拉取 Profile；注册 `setSessionExpiredHandler` 在刷新失败时清空本地 token 与 `profile`
- [x] 5.2 创建 `src/components/auth/AuthPage.tsx`（PascalCase）：支持「登录 / 注册」模式切换、`username`/`password` 受控输入（密码 `type="password"`）、`isSubmitting` 期间禁用按钮防重复提交；错误用 `<p role="alert">` 显示中文友好提示（409「用户名已存在」、401「用户名或密码错误」、422 提示用户名 3–32 位字母数字下划线且密码 ≥8 位、网络异常提示后端未启动）；复用 `ThemeToggle` 与 Tailwind `dark:` 卡片/输入框样式，禁止内联 `style`
- [x] 5.3 修改 `src/App.tsx`：保持 `<ThemeProvider>` 最外层，内部嵌套 `<AuthProvider>` 与门禁子组件——`isLoading` 时渲染全屏加载提示，`isAuthenticated` 为 true 时渲染 `<Dashboard />`，为 false 时渲染 `<AuthPage />`；本阶段 `Dashboard` 四个学习面板数据仍保持原 mock 不变
- [x] 5.4 阶段验证：运行 `npm run lint` 与 `npm run build` 均零错误通过；用临时 Vite SSR 脚本（提供 `localStorage` 桩模拟无 token 与有 token 两种场景）验证未认证渲染登录页且不包含 Dashboard 业务标题、登录态恢复中/成功分支符合预期（脚本用完删除）；如启动前后端联调则验证注册→登录→刷新恢复→退出全链路；然后停下汇报 Phase 5 变更并等待用户 review 确认

## Phase 6：Dashboard 顶栏 Profile 展示与跨端总验收

- [x] 6.1 创建 `src/components/dashboard/UserProfileBar.tsx` 并修改 `src/components/dashboard/Dashboard.tsx`：从 `useAuth()` 读取 `profile` 与 `logout`（`profile` 未就绪先显示简短加载占位），顶栏右侧改为 `<div className="flex items-center gap-3"><ThemeToggle /><UserProfileBar /></div>`；组件内展示头像 `<img loading="lazy" alt={...}>`（`onError` 或空 URL 时用含 `username` 首字符大写的 Tailwind 圆角色块替换，不用内联 style）、`username`、等级文本（含数值）、连续学习天数文本（含数值）和「退出登录」按钮
- [x] 6.2 全局红线与命名规范检查：Grep 检查 `src/components/auth/`、`src/components/dashboard/UserProfileBar.tsx`、`src/contexts/AuthContext.tsx` 不含 `style={` 或硬编码 token；核对后端表名与字段为 snake_case、接口多词段如有需为 kebab-case、前端新增组件文件名全为 PascalCase；`git diff --exit-code -- package.json package-lock.json src/components/ThemeToggle.tsx` 确认无改动
- [x] 6.3 最终验证与联调总验收：后端 `python -m pytest -v` 全部通过、前端 `npm run lint` 与 `npm run build` 全部零错误通过；同时启动 uvicorn（8000）与 Vite dev server（3000），对照 specs 走查关键场景（未登录默认登录页且不挂载 Dashboard、注册/登录进 Dashboard 顶栏显示 Lv.1 与连续 0 天、坏头像 URL 降级首字符块、改头像刷新后仍生效、401 自动刷新重试 Profile 成功、退出清空 `localStorage` token 回登录页；无浏览器自动化环境时明确区分已跑通的脚本/pytest 项与需用户手动点击项）；向用户汇报全部任务完成并等待最终确认

## Workflow follow-up

- 用户最终验收确认后，再按用户指令依次执行三维验证（`openspec-verify-change`）与归档（`openspec-archive-change`），并在归档后说明 `openspec/specs/auth/` 新增与 `ui/dashboard-shell` 更新情况。
- 后续若需要头像二进制文件上传、多设备同时在线会话表或学习数据按用户隔离持久化，另起独立 domain-based change（本变更不做）。
