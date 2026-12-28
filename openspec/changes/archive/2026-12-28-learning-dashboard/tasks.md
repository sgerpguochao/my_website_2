# Tasks

> 执行纪律：严格按 Phase 顺序执行。每完成一个 Phase（含该 Phase 最后的验证任务）必须立即停止，向用户汇报变更文件与验证结果，等待用户 review 确认后再进入下一 Phase。

## Phase 1：复用检查、类型定义与 Mock 数据层

- [x] 1.1 新建服务前复用检查：用 Glob/Grep 搜索 `src/` 下是否已存在 `services/`、`mocks/`、`types/` 或数据获取/格式化工具函数；确认当前无可复用数据层后，记录检查结论（预计无可复用项，因 `src/` 仅有 components 与 contexts）
- [x] 1.2 创建 `src/types/dashboard.ts`，定义并仅导出 `StatMetric`（`value: number | null`）、`DailyGoal`、`StudySuggestion`、`TrendPoint`、`TrendPeriod` 五个类型；运行 `npx tsc -b` 确认类型编译无错误
- [x] 1.3 创建 `src/mocks/dashboardMock.ts`，按 design.md 数据契约导出 `mockStats`（4 项，120/5/14/680）、`mockDailyGoals`（4 条、第 1 条 completed=true）、`mockSuggestions`（3 条含 tag）、`mockWeeklyTrend`（7 点）与 `mockMonthlyTrend`（4 点）；运行 `npx tsc -b` 确认无类型错误
- [x] 1.4 阶段验证：运行 `npm run lint` 与 `npm run build` 均通过（退出码 0）；确认未新增任何 npm 依赖、未修改 `App.tsx`；然后停下汇报 Phase 1 变更并等待用户 review 确认

## Phase 2：Dashboard 布局壳、左侧导航栏与入口切换

- [x] 2.1 创建 `src/components/dashboard/Sidebar.tsx`：实现桌面固定左侧栏（含品牌文案 StudyPal 与「概览/每日目标/AI 建议/学习趋势」四项）、激活态与非激活态 Tailwind `dark:` 样式、移动端抽屉（含 `isOpen`、`onClose`、`activeId`、`onSelect` props）；复用 `Navbar.tsx` 的链接样式与汉堡图标风格，不使用内联 style
- [x] 2.2 创建 `src/components/dashboard/Dashboard.tsx`：组合顶栏（移动端菜单按钮 + `ThemeToggle` 原样复用）与 `Sidebar`（桌面 `md:fixed md:w-64`、主内容区 `md:pl-64`），内部维护 `isOpen` 与 `activeId`（默认 `'overview'`）state，点击导航调用 `document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })` 并关闭移动抽屉；预留带 `id="overview"`、`id="daily-goals"`、`id="ai-suggestions"`、`id="study-trends"` 的四个 `section` 空容器
- [x] 2.3 修改 `src/App.tsx`：保留 `<ThemeProvider>` 外层包裹，将内部 `<Navbar />` 与原三个 Section 替换为 `<Dashboard />`；不删除 `src/components/` 下任何原品牌站文件，不引入路由库
- [x] 2.4 阶段验证：运行 `npm run lint` 与 `npm run build` 均通过；运行 `npm run dev`（或用构建产物预览）在 1280px 与 375px 宽度下核对：`ui/dashboard-shell` 中布局、点击导航滚动并高亮、移动端抽屉展开与点击后收起、主题切换与无缓存边界 5 个场景表现符合预期；然后停下汇报 Phase 2 变更并等待用户 review 确认

## Phase 3：数据统计卡片与每日目标清单

- [x] 3.1 创建 `src/components/dashboard/StatCards.tsx`：接收 `stats: StatMetric[]` props，渲染四张卡片（复用 `ProjectCard` 的 `rounded-xl bg-white shadow-md dark:bg-gray-800` 卡片风格，`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` 栅格）；`value === null || value === undefined` 时显示 `--`，0 正常显示；挂载到 `Dashboard` 的 `#overview` 容器
- [x] 3.2 创建 `src/components/dashboard/DailyGoalList.tsx`：接收 `goals: DailyGoal[]` props，内部 `useState` 深拷贝初始列表，点击复选框按 id 切换 `completed`（不发请求、不写 localStorage）；派生计算 `completedCount` 与向下取整百分比 `percent`，进度条宽度使用模块顶层静态 Tailwind 类查找表（0%~100% 步长 5%），空数组时显示「今日暂无目标」与 0% 且不出现 `NaN`；挂载到 `#daily-goals` 容器并由 `Dashboard` 传入 `mockStats` / `mockDailyGoals`
- [x] 3.3 阶段验证：运行 `npm run lint` 与 `npm run build` 均通过；在 `npm run dev` 下对照 `learning/study-stats` 与 `learning/daily-goals` 逐条走查：4 项指标 120/5/14/680 正常显示、响应式栅格、0 值显示 0、勾选与取消后进度按 25%→50%→25% 变化直至 100%、刷新恢复 mock 初始态、临时传空数组与 `null` 值验证空态与 `--` 兜底（验证后还原临时代码）；然后停下汇报 Phase 3 变更并等待用户 review 确认

## Phase 4：AI 建议学习面板与周/月趋势图

- [x] 4.1 创建 `src/components/dashboard/AiSuggestionPanel.tsx`：接收 `suggestions: StudySuggestion[]` props，渲染面板标题「AI 建议学习」及每条建议的标题、描述与分类标签卡片；数组为空时保留标题并显示「暂无学习建议」；严禁任何 `fetch` 或大模型调用；挂载到 `#ai-suggestions` 并由 `Dashboard` 传入 `mockSuggestions`
- [x] 4.2 创建 `src/components/dashboard/TrendChart.tsx`：接收 `weekly`、`monthly` 数组 props，用 `useState<TrendPeriod>('week')` 管理「周趋势/月趋势」Tab 默认选中周趋势；用 `<svg viewBox="0 0 600 200" className="h-auto w-full">` 原生 `x`/`y`/`width`/`height` 属性绘制柱体（`fill-indigo-500 dark:fill-indigo-400`，`maxBarHeight=140` 等比缩放、空数组显示「暂无趋势数据」、全 0 柱高为 0 且无 `NaN`），不使用内联 style 或第三方库；挂载到 `#study-trends` 并传入 mock 趋势数据
- [x] 4.3 阶段验证：运行 `npm run lint` 与 `npm run build` 均通过；在 `npm run dev` 下核对 `ai/study-suggestions` 与 `analytics/study-trends` 全部场景：3 条 mock 建议与标签完整显示、Network 无任何大模型/后端请求、周/月 Tab 来回切换激活态与柱体数量正确（7 根 vs 4 根）、临时传 `[]` 与全 0 数组验证空态和 `NaN` 兜底（验证后还原临时代码）；然后停下汇报 Phase 4 变更并等待用户 review 确认

## Phase 5：跨模块集成验收

- [x] 5.1 全局红线检查：用 Grep 检查 `src/components/dashboard/` 与 `src/App.tsx` 中不存在 `style={` 内联样式、不存在 `fetch(`/`axios`、无新增第三方依赖；确认 `ThemeContext.tsx`、`ThemeToggle.tsx`、原品牌站 Section 组件文件均未被删除或破坏
- [x] 5.2 最终构建与人工总验收：运行 `npm run lint` 与 `npm run build` 全部通过；运行 `npm run dev` 在桌面端 1280px 与移动端 375px 完整走查五大模块在浅色/暗色下的排版、滚动定位、勾选联动与图表切换，确认页面正常无控制台报错后，向用户汇报全部任务完成并等待最终确认（后续 archive 操作等待用户显式发起）

## Workflow follow-up

- 用户确认验收通过后，再显式执行 OpenSpec archive 流程归档 `learning-dashboard`（将 5 个 capability spec 合并进 `openspec/specs/` 对应域目录）。
- 后续若接入 FastAPI + SQLite，另起 domain-based change 按本次 design.md 的预留端点对照表实现后端替换 mock 层。
