# Design

## Context

后端已有 FastAPI + SQLAlchemy 2.x + Alembic（当前版本 `0002`，已有 `users`、`conversations`、`messages` 三张表）与 `get_current_user` JWT Bearer 鉴权，Python 虚拟环境中已安装 `PyYAML`（可解析校验 compose 文件，无需新增依赖）。本机**未安装 Docker CLI**，因此容器配置只能做静态检查与 YAML 解析，生产构建可在本机真实运行验证。

前端已有可复用组件：`StatCards`（props `stats: StatMetric[]`）、`TrendChart`（props `weekly`/`monthly` 均为 `{ label, minutes }[]`）、`DailyGoalList`（支持可选 `onGoalsChange` 回调）、`ChatPage`（props `learningContext`）、`AiSuggestionPanel`（props `suggestions`）。现有 `apiClient.apiFetch` 已封装 JWT Bearer 注入与 401 单飞刷新重试，直接复用即可满足统计接口请求，无需新建 HTTP 客户端。

约束：API 路径段 kebab-case、数据库表/字段 snake_case、React 组件 PascalCase、纯 Tailwind 禁内联 style 且支持 `dark:`、不引路由库；`analytics/study-trends` 只改「周/月周期切换」数据源措辞，其余 SVG 映射与兜底规则不动；`ai/study-suggestions` 原面板继续在工作台渲染；out-of-scope「实时通知、数据导出」严禁实现。

## Goals / Non-Goals

**Goals:**

- 建立 `study_records` 表与 `0003` 迁移、幂等种子脚本与打卡录入接口，通过 SQL 聚合产出 summary/calendar/trends/achievements 数据。
- 左侧严格变为「学习数据」「AI 对话建议」「学习目标」三项菜单视图切换（默认第 1 项「学习数据」），原有组件全部复用不丢失。
- 交付可直接在装有 Docker 的服务器运行的构建/编排配置与手册；本机验证 YAML 合法、无密钥泄漏与两种 `base` 模式下的生产构建通过。

**Non-Goals:**

- 不做实时通知（WebSocket / 弹窗推送 / SSE 统计推送）与数据导出（CSV/PDF 下载）。
- 不把「学习目标」页清单改为数据库存储（`study_goals` 表不建）；不实现前端打卡录入表单（只提供后端录入接口）。
- 不在本机执行 `docker build` / `docker compose up`，不发布到 GitHub Pages 或任何外部服务器。

## Decisions

### 1. 数据库模型与 Alembic `0003` 迁移

**`study_records` 表（snake_case）**：

| 列名 | 类型 | 约束 / 默认值 |
| --- | --- | --- |
| `id` | Integer | 主键自增 |
| `user_id` | Integer | 非空，外键 `users.id` |
| `study_date` | Date | 非空（SQLAlchemy `Date` 类型在 SQLite 存 `YYYY-MM-DD` 字符串，便于 `GROUP BY` 日期聚合） |
| `minutes` | Integer | 非空（应用层限制 1–1440） |
| `created_at` | DateTime | 非空，默认 UTC now |

- 索引：单列普通索引 `ix_study_records_user_id`（`user_id`）与复合索引 `ix_study_records_user_date`（`user_id`, `study_date`），加速按用户 + 日期范围聚合查询。
- Alembic `0003_add_study_records.py`：`revision = "0003"`，`down_revision = "0002"`，`upgrade` 只 `create_table('study_records')` + 两个 `create_index`，`downgrade` 按相反顺序删除，绝不触碰 `users`/`conversations`/`messages`。

### 2. 幂等种子脚本（`backend/seed_study_records.py`）

- 使用方式：在 `backend/` 目录用 `.venv` 执行 `python seed_study_records.py`（脚本顶部把 `Path(__file__).resolve().parent` 插入 `sys.path` 确保导入 `app` 包）。
- 算法（确定性、幂等）：读取 `users` 全部用户；对每个用户先执行 `SELECT COUNT(*) FROM study_records WHERE user_id=:uid`，若 `count > 0` 直接跳过；为无记录用户用 `random.Random(1000 + user.id)` 独立随机源生成**过去 35 天（含今天）**的记录：
  - 保证最近连续 3 天（今天、昨天、前天）有记录（今天固定 45 分钟、昨天 60 分钟、前天 30 分钟），让演示用户天然解锁 `first-record` 与 `streak-3`；
  - 往前第 4–35 天以约 65% 概率生成 20–120 分钟之间的随机分钟数（每天最多 1 条记录，或直接生成单条记录保持简单）；同一日期若已有聚合不重复插入（整批只对无记录用户执行一次）。
- 脚本只向 `study_records` 写入，不改任何其他表；打印 `inserted X records for user ...` 摘要（不打印敏感信息）。

### 3. SQL 聚合与连续学习天数计算算法

路由文件 `backend/app/routers/analytics.py`（`APIRouter(prefix="/api/analytics", tags=["analytics"])`，所有接口 `Depends(get_current_user)`，强制 `StudyRecord.user_id == current_user.id`）：

- **本地日期基准**：使用服务器本地 `date.today()`（与本机单用户/演示一致；通过依赖函数或模块常量函数 `today_local()` 获取，方便测试用 monkeypatch 固定「今天」日期，保证 `streak_days` 与种子断言确定性）。
- **按日聚合公共子查询**：`SELECT study_date, SUM(minutes) AS total_m FROM study_records WHERE user_id = :uid AND study_date <= :today GROUP BY study_date` 映射为 `{date_str: total_minutes}` 字典（在 Python 侧基于聚合字典计算连续天数与补零窗口，数据量小（单用户几百天）时比多层 SQL 窗口函数更清晰可靠且严格走数据库 `SUM` 聚合；周/月趋势与 summary 的总量均使用 SQL `func.sum` / 聚合查询）。
  - `summary`：用 SQL 聚合查 `func.sum(minutes)` 总分钟（无记录用 `or 0`）、`study_date == today` 的今日分钟；`active_days` 用聚合子查询 `count`（只统计 `total_m > 0` 的日期）；`streak_days` 基于 `{date_str: total_m}`：
    1. 起点：`cursor = today` 若 `totals.get(today_iso, 0) > 0` 否则 `today - 1天`；若起点当天为 0（如昨天也没学）直接返回 0；
    2. 循环：当 `totals.get(cursor.isoformat(), 0) > 0` 时 `streak += 1; cursor -= timedelta(days=1)`，否则终止。返回 `streak`。
- **`calendar?weeks=N`**（`Query(16, ge=4, le=26)`，越界由 FastAPI 自动返回 422）：`end_date = today_local()`，`days_count = weeks * 7`，`start_date = end_date - timedelta(days=days_count - 1)`；生成从 `start_date` 到 `end_date` 连续 `days_count` 天的列表，每项 `{ "date": d.isoformat(), "minutes": totals.get(d.isoformat(), 0) }`（仅一次日期范围 `GROUP BY` 查询，再补齐 0）。返回 `{ "start_date": ..., "end_date": ..., "days": [...] }`。
- **`trends`**：
  - `weekly`：最近 7 天（`today - 6` 到 `today`）每天一项 `{ "label": f"{d.month}/{d.day}", "minutes": totals.get(d.isoformat(), 0) }`（label 如 `"12/29"`，7 个点）。
  - `monthly`：最近 4 个连续 7 天周期聚合（第 1 个周期最远，最后 `第4周` 最接近今天）：对每个周期把该周期 7 天的 `minutes` 在聚合字典上求和（或 SQL `SUM` 按范围）生成 `{ "label": f"第{i+1}周", "minutes": period_sum }`，长度 4。
  - 返回形状 `{ "weekly": TrendPoint[], "monthly": TrendPoint[] }` 与前端 `TrendPoint` 完全一致。

### 4. 成就计算规则与接口

`GET /api/analytics/achievements` 复用 summary 聚合指标（`total_minutes`、`streak_days`、`today_minutes`、`active_days`），按固定数组顺序返回 6 项：

| code | name（前端徽章标题） | description | target | 指标源 | 顺序 |
| --- | --- | --- | --- | --- | --- |
| `first-record` | 初次启程 | 累计学习至少 1 分钟 | 1 | `total_minutes` | 1 |
| `streak-3` | 三日坚持 | 连续学习达到 3 天 | 3 | `streak_days` | 2 |
| `streak-7` | 七日连击 | 连续学习达到 7 天 | 7 | `streak_days` | 3 |
| `minutes-600` | 累计十小时 | 累计学习达到 600 分钟 | 600 | `total_minutes` | 4 |
| `today-60` | 今日达标 | 今日学习达到 60 分钟 | 60 | `today_minutes` | 5 |
| `days-20` | 勤奋常客 | 活跃学习天数达到 20 天 | 20 | `active_days` | 6 |

每项返回 `unlocked = current >= target`（布尔），`current` 为该指标真实聚合值（≥0）。

### 5. API 端点规范文档化（本变更新增 + 复用端点）

通用说明：新增接口均在 `/api/analytics/` 下（路径段全为 kebab-case 单词），鉴权统一 `Authorization: Bearer <access_token>`（缺失/非 access/过期一律 401）；业务错误 `{"detail": "..."}`（404/422），Pydantic 参数错误 422 为 `detail` 数组。本变更**不新增或修改认证与对话接口**，下表后附复用说明。

| 端点 | 方法 | 鉴权 | 请求参数 / Body | 200/201 响应 JSON 示例 | 错误码 |
| --- | --- | --- | --- | --- | --- |
| `/api/analytics/records` | POST | Bearer | `{"minutes": 45}` 或 `{"minutes": 45, "study_date": "2026-12-29"}`（`minutes` int 1–1440，`study_date` 为 `YYYY-MM-DD` 且 ≤ 今天） | **201** `{"id": 12, "study_date": "2026-12-29", "minutes": 45}` | 401, 422（0/负数/>1440 分钟、未来日期、非法日期格式） |
| `/api/analytics/summary` | GET | Bearer | 无 | **200** `{"total_minutes": 1500, "active_days": 20, "streak_days": 4, "today_minutes": 75}` | 401 |
| `/api/analytics/calendar` | GET | Bearer | Query `weeks`（int，默认 16，4–26） | **200** `{"start_date": "2026-09-08", "end_date": "2026-12-29", "days": [{"date": "2026-09-08", "minutes": 0}, ...]}`（`len(days) == weeks*7`） | 401, 422（weeks<4 或 >26） |
| `/api/analytics/trends` | GET | Bearer | 无 | **200** `{"weekly": [{"label": "12/23", "minutes": 30}, ...7项], "monthly": [{"label": "第1周", "minutes": 210}, ...4项]}` | 401 |
| `/api/analytics/achievements` | GET | Bearer | 无 | **200** `[{"code": "first-record", "name": "初次启程", "description": "...", "unlocked": true, "current": 1500, "target": 1}, ...共6项]` | 401 |

**复用（不改动）的既有端点**：`/api/auth/login`、`/api/auth/register`、`/api/auth/refresh`、`/api/profile`（`GET/PATCH`）、`/api/chat/conversations`、`/api/chat/conversations/{id}/messages`、`/api/chat/stream`。前端复用 `apiClient.apiFetch` 自动获得 JWT Bearer 注入与 401 单飞刷新重试；不新增任何后端 API 给部署手册（手册用 uvicorn / docker compose CLI 运维命令管理）。

### 6. 前端类型与服务封装

**`src/types/analytics.ts`**：
- `AnalyticsSummary { total_minutes: number; active_days: number; streak_days: number; today_minutes: number }`
- `CalendarDay { date: string; minutes: number }`、`CalendarResponse { start_date: string; end_date: string; days: CalendarDay[] }`
- `TrendsResponse { weekly: { label: string; minutes: number }[]; monthly: { label: string; minutes: number }[] }`（与 `TrendPoint` 结构兼容，直接赋值给 `TrendChart` props）
- `AchievementItem { code: string; name: string; description: string; unlocked: boolean; current: number; target: number }`

**`src/services/analyticsApi.ts`**（新建前任务先 Grep 检查 `src/services/` 确认无既有 analytics 函数）：直接复用 `apiFetch` 导出 `fetchSummaryApi`、`fetchCalendarApi(weeks = 16)`、`fetchTrendsApi`、`fetchAchievementsApi` 4 个薄封装函数（均只调 `apiFetch` 不重复封装 fetch）。零新增 npm 依赖。

### 7. 前端组件层级图与数据流

```text
App (不变: ThemeProvider > AuthProvider > AuthGate)
  +-- Dashboard [修改: 替换 overview/chat 与锚点 activeId 为 activeMenu 状态]
        |  state: isOpen (移动抽屉), activeMenu ('study-data' | 'ai-assistant' | 'study-goals')
        |        goalsSnapshot (供 AI 对话 learningContext)
        |
        +-- Sidebar [修改: NAV_ITEMS 严格 3 项]
        |     NAV_ITEMS = [
        |       { id: 'study-data', label: '学习数据' },
        |       { id: 'ai-assistant', label: 'AI 对话建议' },
        |       { id: 'study-goals', label: '学习目标' }
        |     ]  (activeId == activeMenu, onSelect 直接 setActiveMenu(id) + setIsOpen(false))
        |
        +-- Topbar [原样: 菜单按钮 + StudyPal 标题 + ThemeToggle + UserProfileBar]
        |
        +-- activeMenu === 'study-data' (默认视图):
        |     <StudyDataView /> [新建 components/analytics/StudyDataView.tsx]
        |       |  (内部 state: summary, trends, calendar, achievements, isLoading, errorText, retryNonce)
        |       +-- 加载中提示 (isLoading && !summary 时显示)
        |       +-- ErrorBanner (errorText 时 role="alert" + 重试按钮 -> setRetryNonce(n=>n+1))
        |       +-- StatCards [原样复用] (props stats: 由 summary 映射成 4 个 StatMetric:
        |       |      今日学习分钟 / 累计学习分钟 / 连续学习天数 / 活跃天数)
        |       +-- grid lg:grid-cols-2:
        |       |     +-- StudyCalendar [新建 StudyCalendar.tsx] (props days: CalendarDay[])
        |       |     +-- AchievementPanel [新建 AchievementPanel.tsx] (props items / 或自拉接口, 定为 props 由父统一拉取便于同屏重试)
        |       +-- TrendChart [原样复用] (props weekly={trends.weekly} monthly={trends.monthly})
        |       +-- AiSuggestionPanel [原样复用, 保留在页底] (props suggestions={mockSuggestions})
        |
        +-- activeMenu === 'ai-assistant':
        |     <Suspense fallback={...}> [原 ai-chat 的 React.lazy 保留]
        |       +-- ChatPage [原样复用] (props learningContext: 今日/本周分钟改取 summary?.today_minutes 或现有统计回退)
        |
        +-- activeMenu === 'study-goals':
              <div className="... 居中卡片容器">
                +-- DailyGoalList [原样复用] (goals={mockDailyGoals} onGoalsChange={setGoalsSnapshot})
```

**聚合数据获取职责收敛在 `StudyDataView`（避免子组件各自请求重复）**：
- `StudyDataView` 在挂载及 `retryNonce` 变化时通过 `Promise.allSettled`（或 `Promise.all` 失败显示整体重试横幅、成功部分正常渲染）并行请求 summary/calendar/trends/achievements 4 个接口。选择 **`Promise.allSettled` 局部容错**：每个区块只在自己的数据为 null 且请求失败时显示局部错误提示（如成就区显示自己的错误文案），成功的区块正常展示；summary 失败导致指标卡为空时显示顶部重试横幅（满足 `stats-panel` 与 `achievements` 各自错误场景）。
- `StatMetric` 映射：`{ id: 'today', label: '今日学习分钟', value: summary.today_minutes, unit: '分钟', hint: '来自数据库实时聚合' }` 等 4 项（`value` 有值时传入数字，无数据时 `null` 由 `StatCards` 已有 `--` 逻辑兜底）。
- `TrendChart` 组件代码 0 改动：父组件只在 `trends` 加载成功后传入聚合 `weekly`/`monthly`，加载前传 `{ label: '-', minutes: 0 }` 空占位或先显示加载提示不挂载 `TrendChart`（推荐后者：未加载到趋势数据时显示「趋势数据加载中...」占位，加载成功后挂载真实数据，天然默认周趋势 Tab 激活）。

**`StudyCalendar` 网格实现细节**：
- 输入 `days: CalendarDay[]` 已按日期升序连续（长度 `weeks*7`）。固定 7 行（周一到周日）布局：为让第一列对齐星期，简化采用 CSS Grid `grid-flow-col grid-rows-7` 按列填充（每列 7 个格子对应连续 7 天）——因为 `days.length` 是 7 的整数倍（如 16*7=112），按顺序填充恰好每列一周，无需在数组前补空单元格，跨月边界日期也正确连续！
- 色阶静态映射函数 `colorClass(minutes)` 返回固定字符串字面量：
  - `0` → `'bg-gray-200 dark:bg-gray-700'`（0 档）
  - `1–29` → `'bg-indigo-200 dark:bg-indigo-900'`（1 档）
  - `30–59` → `'bg-indigo-400 dark:bg-indigo-700'`（2 档）
  - `60–119` → `'bg-indigo-500 dark:bg-indigo-500'`（3 档，为区分 2 与 3 档把 2 档定 `bg-indigo-300 dark:bg-indigo-800`、3 档定 `bg-indigo-500 dark:bg-indigo-600`，确保四档类名互不相同）
  - `≥120` → `'bg-indigo-700 dark:bg-indigo-400'`（4 档）
- 每个单元格 `<div title={`${d.date}：学习 ${d.minutes} 分钟`} className={`h-3.5 w-3.5 rounded-sm ${colorClass(d.minutes)}`} aria-label={...} />`。
- 底部图例行：文字「少」+ 5 个与色阶完全一致的色块 div + 文字「多」，外层包裹 `<div className="overflow-x-auto">` 防止窄屏撑破。标题写「学习日历」。

**`AchievementPanel` 展示**：
- Props `{ items: AchievementItem[]; loading?: boolean; error?: string | null }`（父组件传入状态，单一数据源便于测试）。
- 网格 `grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3`：每项卡片含名称、描述、`unlocked` 时显示徽章「已解锁」与亮边框 `border-indigo-400`，未解锁时灰阶弱化 `opacity-75` 且显示 `{current} / {target}` 文本；进度条复用静态 21 档 `w-*` 类查找表或简单按阈值档位查表（避免重复工具函数——`DailyGoalList` 的查找表未导出，本期内联一个简短 `PROGRESS_WIDTH_CLASSES` 静态常量数组或按固定 5 个宽度档 `w-0/w-1/4/w-1/2/w-3/4/w-full` 五档映射进度百分比，简单且零内联 style；选用五档 `0/25/50/75/100` 静态映射即可满足进度展示无精确百分比强制要求）。错误时显示 `role="alert"` 文本提示。

**`Dashboard.tsx` 与菜单集成**：
- 移除 `activeView`/`activeId` 双概念合并为单一 `activeMenu`（初始 `'study-data'`），`activeId` 传给 Sidebar 等于 `activeMenu`；`handleSelect(id)` 只做 `setActiveMenu(id as MenuId)`、`setIsOpen(false)`——移动端抽屉内点菜单即收起抽屉并切换视图，桌面端点菜单切换右侧视图。
- 原 `<main>` 固定四模块同页布局删除（其组件全部在 `StudyDataView` 或对应菜单下复用）；`ChatPage` 继续 `React.lazy` 懒加载仅在 `activeMenu === 'ai-assistant'` 挂载（切回统计页再切回对话页会重新挂载并从后端加载最近会话，符合历史持久化设计，无状态丢失问题）。
- `learningContext` 传给 `ChatPage` 时，为体现聚合数据一致性可在 `Dashboard` 中挂载一次轻量 `summary` 请求（或保持现有 `mockStats` 时长——proposal 写明今日/本周分钟改用聚合 summary 数据，故 `Dashboard` 顶层调用 `fetchSummaryApi` 获取 summary 后下传同时给 `StudyDataView`？若两处都拉会重复请求。**设计简化**：`Dashboard` 顶层统一请求一次 `summary` 存 state（用于 `learningContext` 与传给 `StudyDataView` 作 initial summary），`StudyDataView` 内部只拉 calendar/trends/achievements + 自己的 summary 也可接受。更干净无重复：把 `learningContext` 今日/本周分钟改为**由 `StudyDataView` 不需要，`ChatPage` 直接复用现有 `learningContext`（今日/本周取 summary 可在 `Dashboard` 顶层单次 `fetchSummaryApi` 获取并共享给 `StudyDataView` 作为 props `summary`）**——最终定方案：`Dashboard` 顶层 `useEffect` 拉取 `fetchSummaryApi()` 存 `summary` state，通过 props 传给 `StudyDataView`（`summary` prop）和 `learningContext`；`StudyDataView` 只负责拉 calendar/trends/achievements 三块数据，`summary` 更新时顶部指标卡自动更新；打卡录入后切回学习数据视图可通过 `Dashboard` 重挂或手动刷新获取最新值（本期无录入 UI，满足要求）。保持职责单一无重复请求。

### 8. 生产部署配置文件设计（静态交付、不在本机运行 Docker）

**`vite.config.ts` 最小调整**：

```ts
export default defineConfig({
  base: process.env.VITE_BASE || '/MyWebsite/',
  ...
})
```

默认无环境变量时 `base` 仍是 `'/MyWebsite/'`，所有既有本地 dev / 普通 build 不变；Docker 构建传 `VITE_BASE=/` 使产物资源路径为 `/assets/...` 适配 Nginx 根路径托管。

**`backend/Dockerfile` 与 `backend/.dockerignore`**：

- `Dockerfile` 全文逻辑（无 `COPY . .`）：
  1. `FROM python:3.12-slim`，`ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1`
  2. `WORKDIR /app`
  3. `COPY requirements.txt ./requirements.txt` → `RUN pip install --no-cache-dir -r requirements.txt`
  4. `COPY alembic.ini ./alembic.ini`、`COPY alembic ./alembic`、`COPY app ./app`、`COPY seed_study_records.py ./seed_study_records.py`
  5. `EXPOSE 8000`
  6. `CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000"]`（启动前先迁移到最新 schema）
- `backend/.dockerignore` 必含条目：`.venv/`、`.env`、`.env.*`、`!/.env.example`（也可不例外让示例也不进镜像，简单写 `.env` 与 `.env.*` 一并排除最安全——本 spec 规定 `.env.*` 排除，示例文件无需进镜像）、`__pycache__/`、`*.pyc`、`.pytest_cache/`、`data/`、`*.db`、`tests/`（可选保留 tests 不进生产镜像，写上排除测试缓存即可）。

**根目录 `.dockerignore`（前端构建上下文为仓库根目录）**：排除 `node_modules/`、`dist/`、`.git/`、`backend/`、`openspec/`、`docs/`、`.env`、`.env.*`、`*.md`（保留 README 不需要），减小前端构建上下文。

**`Dockerfile.frontend`（多阶段，构建上下文为根目录 `.`）**：

- Stage 1 `AS build`：`FROM node:20-alpine`，`WORKDIR /app`，`COPY package.json package-lock.json ./` → `RUN npm ci`，`COPY index.html vite.config.ts tsconfig*.json eslint.config.js ./`（或 `COPY . .` 但根 `.dockerignore` 已排除敏感目录——为满足 spec「不使用无保护整目录拷贝」对前端也写明确拷贝：`COPY src ./src`、`COPY public ./public`），声明 `ARG VITE_BASE=/` 与 `ARG VITE_API_BASE_URL=` 并 `ENV VITE_BASE=$VITE_BASE VITE_API_BASE_URL=$VITE_API_BASE_URL`，`RUN npm run build`。
- Stage 2： `FROM nginx:1.27-alpine`，`COPY --from=build /app/dist /usr/share/nginx/html`，`COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf`，`EXPOSE 80`，`CMD ["nginx", "-g", "daemon off;"]`。

**`deploy/nginx.conf`**：

```nginx
server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    # SSE streaming API location: disable proxy buffering so tokens arrive immediately
    location /api/chat/stream {
        proxy_pass http://backend:8000;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_cache off;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Authorization $http_authorization;
        proxy_read_timeout 300s;
    }

    location /api/ {
        proxy_pass http://backend:8000;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Authorization $http_authorization;
        proxy_read_timeout 60s;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

（注意 `proxy_pass http://backend:8000;` 无尾部斜杠，保留原始 URI `/api/...` 原样转发给 FastAPI 路由前缀 `/api`，匹配后端真实路由。）

**`docker-compose.yml`**（Compose v2 无需 `version` 字段也可，写上无版本现代格式）：

- `services.backend`：
  - `build: { context: ./backend, dockerfile: Dockerfile }`
  - `restart: unless-stopped`
  - `environment`：`MINIMAX_API_KEY: ${MINIMAX_API_KEY:-}`、`JWT_SECRET_KEY: ${JWT_SECRET_KEY:-change-me-in-production}`、`MINIMAX_BASE_URL: ${MINIMAX_BASE_URL:-https://api.minimaxi.com/v1}`、`MINIMAX_MODEL: ${MINIMAX_MODEL:-MiniMax-M3.1-Flash}`、`CORS_ORIGINS: ${CORS_ORIGINS:-http://localhost:8080}`（外部根目录 `.env` 提供真实值，不硬编码任何真实密钥）
  - `volumes`：`sqlite_data:/app/data`（持久化容器内 `/app/data/studypal.db`，与 `config.py` 默认路径吻合）
- `services.frontend`：
  - `build: { context: ., dockerfile: Dockerfile.frontend, args: { VITE_BASE: "/", VITE_API_BASE_URL: "" } }`（`VITE_API_BASE_URL` 为空 → 前端请求相对 `/api/...` 走 Nginx 同源反代，无需知道后端 IP！）
  - `ports: ["${APP_PORT:-8080}:80"]`
  - `depends_on: [backend]`
  - `restart: unless-stopped`
- `volumes: { sqlite_data: {} }`

**`deploy/README.md` 章节清单**：
1. 架构拓扑与端口说明（Nginx:80→后端 8000，前端请求同源 `/api`；为什么 GitHub Pages 单独部署前端时仍需公网后端）。
2. 前置要求（Docker Engine 20.10+、Docker Compose v2；注明**本机开发环境未安装 Docker，故容器运行未在本机实测，仅完成构建与静态配置校验**）。
3. 环境变量说明表（含 `MINIMAX_API_KEY`、`JWT_SECRET_KEY` 生成命令 `openssl rand -hex 32`、默认模型名与可覆盖方式、`APP_PORT`）。
4. 在服务器项目根目录创建 `.env`（强调 `.env` 与 `backend/.env` 已被 gitignore 不可提交）并 `docker compose up -d --build` 启动；浏览器访问 `http://<服务器IP>:8080/`（或自定义 `APP_PORT`）。
5. 数据库自动迁移说明（容器启动自动 `alembic upgrade head`）与可选种子演示数据命令（`docker compose exec backend python seed_study_records.py`）。
6. 日常运维命令（`docker compose ps`、`logs -f backend`、`down`、升级 `up -d --build`）与**回滚方案**（代码 git checkout 后 `up -d --build` 回退镜像；数据库备份卷内文件命令与 `alembic downgrade` 注意点；密钥轮换只需改服务器 `.env` 后 `docker compose up -d` 重建 backend 容器）。

### 9. 本机验证策略（与 spec `ops/deployment` 严格对齐）

- 后端：pytest 全用隔离临时 SQLite 库（`0003` 迁移 upgrade/downgrade 可逆、种子幂等、录入边界、summary/calendar/trends/achievements SQL 聚合数值与规则边界）。测试「今天」通过 monkeypatch `analytics` 路由模块里的 `_today_local` 辅助函数固定日期，消除跨午夜时间敏感断言。
- 前端：`npm run lint`、默认 `npm run build`（检查 `dist/index.html` 引用含 `/MyWebsite/` 资源路径）、`VITE_BASE=/` 临时环境变量执行 `npx vite build`（或 `npm run build` 需 `tsc` 也过）确认 `dist/index.html` 引用为 `/assets/` 根路径（注意 vite `base='/'` 生成 `<script src="/assets/...">`），验证完重新跑默认 `npm run build` 还原默认 `dist`。
- 部署文件：用 `.venv` Python 的 `yaml.safe_load` 解析 `docker-compose.yml` 断言两个 services 与 volume 定义存在；脚本静态检查 `backend/.dockerignore` 含 `.env`/`data`/`.venv`、三个部署配置文件文本不含 `sk-` 密钥、Nginx 含 `proxy_buffering off` / `proxy_http_version 1.1`、`deploy/README.md` 章节齐全。

## Risks / Trade-offs

- **[风险] Docker 配置未在本机真实容器启动测试，可能存在仅在构建时暴露的基础镜像小差异（如 Alpine 下 nginx 配置目录路径）** → Mitigation：严格使用官方 `nginx:1.27-alpine` 标准路径 `/etc/nginx/conf.d/default.conf` 与 `/usr/share/nginx/html`、官方 `python:3.12-slim` 标准 pip 流程；部署手册首屏明确写明本机未实测容器并要求服务器首次启动用 `docker compose logs` 验证。
- **[风险] 移除原 5 项概览锚点导航属于破坏性变更，用户若误点原「AI 对话」名称找不到** → Mitigation：菜单新第 2 项名称为「AI 对话建议」，proposal 与 spec 已显式列为 BREAKING 与 out-of-scope 迁移说明；回滚 `git revert` 即可完整恢复。
- **[风险] 目标清单仍为本地 mock，用户期望勾目标驱动统计页活跃天数** → Mitigation：这是用户在范围确认中明确选择的方案（目标不入库，统计来自 `study_records` 表与录入接口）；种子脚本保证统计页数据完整可看，已在 out-of-scope 明示。
- **[风险] 时区差异导致本地 `date.today()` 与 UTC `created_at` 边界跨日** → Mitigation：`study_date` 由录入接口显式按服务器本地日期写入 `Date` 列，聚合直接按 `study_date` 比较，不依赖 `created_at` 时区换算；日历日期为纯本地日期字符串无偏移。

## Migration Plan

1. **Phase 1（数据库表、迁移、种子与后端聚合）**：备份 `backend/data/studypal.db` 到 `backend/data/` 忽略目录下的 `.bak`；编写 `0003` 迁移升级开发库至 `0003`，运行种子脚本一次为 `study_user` 写入演示记录，再运行一次验证幂等。
2. **Phase 2（后端聚合接口与测试）**：编写 `schemas_analytics.py`、`routers/analytics.py`（5 个新接口），用固定今日日期 monkeypatch 写 pytest 用例覆盖所有成功与错误场景；跑全部后端 pytest。
3. **Phase 3（前端类型、API 服务与三区块组件）**：新建 `types/analytics.ts`、`services/analyticsApi.ts`（复用 `apiFetch`）、`StudyCalendar`、`AchievementPanel`、`StudyDataView`；跑 tsc/lint 与 SSR 色阶/边界断言。
4. **Phase 4（左侧三菜单改造与默认页集成）**：改 `Sidebar.tsx`、`Dashboard.tsx`、`vite.config.ts` 支持 `VITE_BASE`；跑 SSR 三菜单严格顺序断言与默认「学习数据」渲染检查。
5. **Phase 5（部署配置包与手册）**：编写前后端 Dockerfile、两份 `.dockerignore`、`deploy/nginx.conf`、`docker-compose.yml`、`deploy/README.md`；执行 YAML 解析与静态安全检查、双模式 `npm run build` 验证（最后还原默认 build），如实声明未运行 Docker 容器。
6. **Phase 6（跨端回归与总验收）**：后端全量 pytest + 前端 lint/build 全绿，SSR 断言三菜单与统计面板挂载，启动隔离临时库后端做聚合接口冒烟，等待用户验收确认（归档与提交按用户指令执行）。
7. **回滚步骤**：见 `proposal.md` 回滚方案；数据库回滚前务必将 `backend/data/studypal.db` 复制备份，执行 `alembic downgrade 0002` 仅删 `study_records` 表。
