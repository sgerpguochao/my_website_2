# Design

## Context

当前 `src/App.tsx` 直接渲染 `ThemeProvider` + `Navbar` + `HeroSection` + `ProjectSection` + `AboutSection` 品牌站结构，无路由库、无数据请求层。已有可复用资产：

- `src/contexts/ThemeContext.tsx` 与 `src/components/ThemeToggle.tsx`：提供完整亮/暗主题切换（根节点 `.dark` 类 + `localStorage('theme')`）。
- `src/index.css`：Tailwind v4 `@import "tailwindcss"`、`@custom-variant dark` 与 `html { scroll-behavior: smooth }`（锚点平滑滚动已全局生效）、`section[id] { scroll-margin-top: 4rem }`。
- `src/components/Navbar.tsx`：已有移动端 `isOpen` 抽屉状态与汉堡按钮 SVG、链接 focus-visible 样式、玻璃拟合顶栏样式，可作为新侧边栏移动端抽屉的交互参考。
- `src/components/ProjectCard.tsx`：卡片圆角（`rounded-xl`）、阴影（`shadow-md` / `hover:shadow-lg`）及 `bg-white dark:bg-gray-800` 配色语言。

约束：禁止内联 `style`；仅 Tailwind CSS；复用优先、不删除原品牌站组件文件；零新增运行时依赖；全部数据来自本地 mock。

## Goals / Non-Goals

**Goals:**

- 用最小改动将入口切换为 StudyPal Dashboard，保留 `ThemeProvider` 包裹层与原品牌站文件。
- 五大模块拆分为职责单一、props 驱动的组件，mock 数据集中在单一入口注入，方便未来替换为真实 API 数据源。
- 严格遵守零内联 `style`，同时保证进度条宽度和柱状图柱高可按数值动态变化。

**Non-Goals:**

- 不设计后端表结构、ORM 或真实请求拦截逻辑。
- 不引入状态管理库（Redux/Zustand 等）和路由库；组件状态用 React `useState` 即可。
- 不实现通用图表库抽象（仅满足当前柱状图需求）。

## Decisions

### 1. 目录与文件组织（全部 PascalCase 组件文件）

```text
src/
├── App.tsx                                   # 修改：仅挂载 ThemeProvider + Dashboard
├── types/
│   └── dashboard.ts                          # 共享 TS 类型（type-only 导出）
├── mocks/
│   └── dashboardMock.ts                      # 唯一 mock 数据源常量
└── components/
    ├── ThemeToggle.tsx                       # [原样复用]
    └── dashboard/
        ├── Dashboard.tsx                     # 页面壳、顶栏（含移动端菜单按钮 + ThemeToggle）、注入 mock props
        ├── Sidebar.tsx                       # 左侧导航栏 + 移动端抽屉面板
        ├── StatCards.tsx                     # 统计卡片区域（渲染 4 张指标卡）
        ├── DailyGoalList.tsx                 # 每日目标清单（本地勾选 state + 进度计算）
        ├── AiSuggestionPanel.tsx             # AI 建议列表（纯展示）
        └── TrendChart.tsx                    # 周/月 Tab 切换 + 纯 SVG 柱状图
```

### 2. 组件层级图

```text
main.tsx
  +-- App
        +-- ThemeProvider [复用, 不改]
              +-- Dashboard [新建]
                    |  (reads mockStats, mockDailyGoals, mockSuggestions,
                    |   mockWeeklyTrend, mockMonthlyTrend from dashboardMock.ts)
                    |
                    +-- Topbar (div header, flex justify-between)
                    |     +-- Mobile Menu Button (md:hidden, inline svg)
                    |     +-- StudyPal Title (hidden on desktop if sidebar has brand)
                    |     +-- ThemeToggle [原样复用]
                    |
                    +-- Sidebar (props: isOpen, onClose, activeId, onSelect)
                    |     +-- NavItem list: overview / daily-goals /
                    |                       ai-suggestions / study-trends
                    |
                    +-- main (flex-1, lg:ml-64 offset, space-y-6, p-4 md:p-6)
                          +-- section id="overview"
                          |     +-- StatCards (props: stats: StatMetric[])
                          +-- div.grid lg:grid-cols-3 gap-6
                          |     +-- section id="daily-goals" (lg:col-span-2)
                          |     |     +-- DailyGoalList (props: goals: DailyGoal[])
                          |     +-- section id="ai-suggestions" (lg:col-span-1)
                          |           +-- AiSuggestionPanel (props: suggestions)
                          +-- section id="study-trends"
                                +-- TrendChart (props: weekly, monthly)
```

> 布局采用固定侧栏方案：`aside` 使用 `hidden md:flex md:fixed md:inset-y-0 md:w-64`（桌面固定宽 16rem），右侧主内容包裹层使用 `md:pl-64`（避免遮挡侧栏且不依赖计算 margin）；移动端抽屉使用 `fixed inset-0 z-50` + 半透明遮罩按钮（`bg-black/40`）+ 左侧滑出面板。

### 3. 导航定位与激活高亮（不引入路由库）

- 四个导航项与页面区块 `id` 固定映射：
  | 导航文案 | 目标区块 `id` |
  | --- | --- |
  | 概览 | `overview`（统计卡片区域） |
  | 每日目标 | `daily-goals` |
  | AI 建议 | `ai-suggestions` |
  | 学习趋势 | `study-trends` |
- 点击行为：在 `Dashboard` 中维护 `activeId` state（初始 `'overview'`）；点击导航项调用 `document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })`（可选链兜底：若元素不存在则不报错、不滚动），更新 `activeId` 并调用 `onClose()` 关闭移动端抽屉。
- 样式：激活项使用 `bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300`，非激活项使用 `text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800`（沿用现有 `Navbar` 的链接类名）。
- 不监听滚动自动高亮（避免引入 IntersectionObserver 复杂度；非 spec 要求，保持可控）。`index.css` 已设 `scroll-margin-top: 4rem`，为避免顶部顶栏遮挡目标区块，移动端顶栏 `h-16`（4rem）与其精确匹配。

### 4. Mock 数据与类型契约（单一数据源）

`src/types/dashboard.ts`：

| 类型 | 字段定义 |
| --- | --- |
| `StatMetric` | `{ id: string; label: string; value: number \| null; unit: string; hint: string }`（`value` 允许 `null` 以支持兜底测试） |
| `DailyGoal` | `{ id: string; title: string; category: string; durationMinutes: number; completed: boolean }` |
| `StudySuggestion` | `{ id: string; title: string; description: string; tag: string }` |
| `TrendPoint` | `{ label: string; minutes: number }` |
| `TrendPeriod` | `'week' \| 'month'` |

`src/mocks/dashboardMock.ts` 导出（均为具名常量，带类型注解）：

| 导出常量 | 类型与初始内容约定 |
| --- | --- |
| `mockStats` | `StatMetric[]`，固定 4 项：今日学习时长 `120` 分钟、已完成目标 `5` 个、连续学习 `14` 天、本周学习时长 `680` 分钟 |
| `mockDailyGoals` | `DailyGoal[]`，4 条（如阅读技术文档、React 组件练习、英语听力、算法复盘），其中第 1 条 `completed: true`，其余 `false` |
| `mockSuggestions` | `StudySuggestion[]`，3 条预置静态建议文案，标签分别为「复习」「专注」「巩固」 |
| `mockWeeklyTrend` | `TrendPoint[]`，7 个点，label 为 `['周一','周二','周三','周四','周五','周六','周日']`，分钟数为合理正整数混合值（如 `[45, 90, 60, 120, 30, 150, 85]`） |
| `mockMonthlyTrend` | `TrendPoint[]`，4 个聚合点，label 为 `['第1周','第2周','第3周','第4周']`，对应周汇总分钟数（如 `[420, 510, 380, 640]`） |

数据流：`Dashboard` 统一从 `dashboardMock.ts` 导入并作为 props 传入四个面板组件；组件内部不直接 import mock 文件（仅 `Dashboard` 读取），从而保证空数组/`null` 兜底场景可通过替换 props 直接验证。

### 5. 无内联 style 的动态尺寸实现

- **进度条宽度**：禁止 `style={{ width: ... }}` 和动态拼接 `w-[${pct}%]`（Tailwind v4 源码扫描无法生成运行时拼接类名）。改为在模块顶层定义静态类名查找表（0% 到 100% 步长 5%，共 21 个完整字面量如 `'w-0'`、`'w-[5%]'`…`'w-full'`），以 `Math.round(percent / 5)` 为索引查表；内部填充条同时配 `motion-safe:transition-all`。
- **SVG 柱状图**：使用原生 SVG 属性而非 style——容器 `<svg viewBox="0 0 600 200" className="h-auto w-full" role="img" aria-label="学习时长趋势图">`；柱体 `<rect x={...} y={...} width={...} height={barHeight} rx={4} className="fill-indigo-500 dark:fill-indigo-400">`，高度、坐标全部通过 `height`/`y` 属性数值传入（SVG 属性不属于内联 style）。文字标签 `<text>` 使用 `fill-current` 配合父级 Tailwind 文本色类。柱高公式：`maxValue = Math.max(...values, 0)`；`barHeight = maxValue > 0 ? Math.round((minutes / maxValue) * maxBarHeight) : 0`（`maxBarHeight = 140`，为顶部数值标签预留空间）。
- **图标**：使用内联 SVG 元素 + `className="h-5 w-5"`（与现有 `Navbar.tsx` 做法一致），不引入图标库；不使用图片文件（避免额外图片加载，若后续加头像图片须 `loading="lazy"`）。

### 6. 本地交互状态边界

- `DailyGoalList` 内部用 `useState<DailyGoal[]>(() => initialGoals.map(g => ({ ...g })))` 拷贝初始 props，避免直接 mutate mock 常量；勾选切换用 `id` 匹配 map 生成新数组；`completedCount` 与 `percent`（`total === 0 ? 0 : Math.floor((completedCount / total) * 100)`）每次渲染派生计算，不存冗余 state。
- `TrendChart` 内部用 `useState<TrendPeriod>('week')` 管理选中 Tab，当前数据数组派生自 `period === 'week' ? weekly : monthly`。

### 7. API 端点规范（本变更约束说明）

- **本次实现实际调用的后端 API 端点：无。** 本变更严格使用本地 mock 数据，禁止新增 `fetch` / `axios` 调用或任何后端路由文件。
- **未来接入预留对照表（仅作设计参考，严禁在 `learning-dashboard` apply 阶段实现）**：

| 面板模块 | 未来预留端点（kebab-case，本次不实现） | 方法 | 对应数据源 |
| --- | --- | --- | --- |
| 统计卡片 | `/api/study-stats` | GET | `mockStats` → 后端聚合 `study_records` |
| 每日目标清单 | `/api/daily-goals` | GET / POST | `mockDailyGoals`（本次仅本地勾选） |
| 每日目标勾选 | `/api/daily-goals/{goal_id}` | PATCH | 本次仅 `useState` 内存更新 |
| AI 建议面板 | `/api/ai-suggestions` | GET | `mockSuggestions` |
| 周/月趋势图 | `/api/study-trends?period=week\|month` | GET | `mockWeeklyTrend` / `mockMonthlyTrend` |

### 8. 原品牌站文件处置

`Navbar.tsx`、`HeroSection.tsx`、`ProjectSection.tsx`、`ProjectCard.tsx`、`AboutSection.tsx`、`ParticleBackground.tsx` 全部保留在磁盘上、不在 `App.tsx` 中导入挂载。因 `tsconfig.app.json` 包含整个 `src`，保留文件仍须通过类型检查（现状无报错，保持不动即可），以此确保秒级回滚能力。

## Risks / Trade-offs

- **[风险] 为展示 `null` 兜底而放宽类型可能弱化类型安全** → Mitigation：仅 `StatMetric.value` 显式声明为 `number | null`，其余字段保持严格类型，TS 编译照常通过。
- **[风险] 进度条 5% 步长查找表与精确百分比存在最多 2.5% 的视觉误差** → Mitigation：进度数字文本仍展示精确整数百分比（如 `33%`），仅视觉条宽按最近 5% 对齐；文字与视觉可接受范围内一致，且不违反零内联 style 硬约束。
- **[风险] 桌面固定侧栏在内容变多时遮挡锚点区块顶部** → Mitigation：复用 `index.css` 已有的 `section[id] { scroll-margin-top: 4rem }`，并给四个目标容器带上对应 `id`（包裹在 `section` 上）。
- **[风险] 保留未挂载的旧组件被视为「死代码」** → Mitigation：在 proposal 与 design 明确记录其为回滚基线保留，待后续接入路由或清理变更中再决定是否移除。
- **[风险] SVG 在窄屏下文字重叠** → Mitigation：`viewBox` 固定 600 宽，柱宽与间距按槽位均匀分配（`slotWidth = innerWidth / data.length`），4 或 7 根柱子在 600 宽下标签间距充足。

## Migration Plan

1. 在 `test-dev` 分支上按 tasks 的 Phase 顺序实施，每完成一个 Phase 运行 lint/build 验证并暂停等待 review（符合 CLAUDE.md 分阶段纪律）。
2. 所有新组件先就位但不挂载，最后 Phase 修改 `src/App.tsx` 将 `<Navbar />` 与 `<main>` 内三个 Section 替换为 `<Dashboard />`，并保留外层 `<ThemeProvider>`。
3. 验证 `npm run lint` 与 `npm run build` 均零错误，且 `npm run dev` 下五大模块与暗色模式人工走查通过。
4. 回滚：未提交时 `git checkout -- src/App.tsx` 即恢复原页面；提交后 `git revert` 对应提交即可完整回退（原组件未删除）。
