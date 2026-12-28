# Proposal

## Why

现有项目是纯前端个人品牌站（Hero + 项目展示 + 关于我），缺少承载学习数据与日常学习行动的工作区入口。现将其重构为 **StudyPal 个人学习助手 Dashboard**，在纯前端 + mock 数据下先行跑通核心学习界面与交互，为后续接入 FastAPI + SQLite 打好基础。

## What Changes

- **BREAKING**（页面级）：`App.tsx` 的默认渲染入口由品牌站单页组合（`Navbar` + `HeroSection` + `ProjectSection` + `AboutSection`）切换为 StudyPal Dashboard 工作区；不做 URL 重定向，不引入路由库。
- 新增 **Dashboard 整体布局与左侧导航栏**：桌面端固定左侧导航栏 + 主内容区，移动端复用抽屉式菜单交互；左侧导航项点击后平滑滚动定位到对应模块并高亮当前项；保留亮/暗主题切换。
- 新增 **数据统计卡片**：展示今日学习时长、已完成目标数、连续学习天数、本周学习时长四项汇总指标（mock 数据）。
- 新增 **每日目标清单**：展示当日学习目标列表，支持勾选/取消勾选完成状态并实时更新完成进度（仅前端本地 state，不持久化）。
- 新增 **AI 建议学习面板**：以卡片形式展示 mock 学习建议（含建议标签与理由摘要），**仅静态展示，不调用大模型、不做智能生成**。
- 新增 **周/月趋势图**：支持「周趋势 / 月趋势」Tab 切换，使用纯 SVG 柱状图渲染 mock 学习时长数据（不引入新图表依赖）。
- 新增本地 **mock 数据与类型定义层**（`src/mocks/`），集中管理 Dashboard 假数据，供各面板统一读取。

## Out-of-Scope / NOT Doing（不做清单）

- **后端 API**：不开发 FastAPI 服务、不连接数据库、不发真实 HTTP API 请求、不引入 SQLite。
- **AI 功能**：不接入任何真实 LLM / 大模型接口，不做流式对话、智能生成或基于真实数据的动态推理（AI 建议面板仅渲染写死的 mock 文案）。
- **用户认证**：不做登录、注册、登出、权限控制、多用户切换或个人账号体系。
- **不做路由与多页面**：不引入 `react-router-dom`，左侧导航不做多路由页面跳转，仅做当前 Dashboard 内区块定位。
- **不做目标与数据的持久化及增删改后端逻辑**：刷新页面后勾选状态恢复为 mock 初始值；不做新增/删除目标、不做历史打卡录入（趋势图与统计卡片仅按给定 mock 静态展示）。
- **不做全站数据持久化与离线同步**：不新增 `localStorage` 学习数据存储（主题偏好沿用现有 `localStorage('theme')` 机制不变）。
- **不删除原品牌站组件文件**：`HeroSection`、`AboutSection`、`ProjectSection`、`ProjectCard`、`Navbar` 原文件保留不挂载（便于回滚与后续复用），本次不重写其内部代码。

## Capabilities

### New Capabilities

- `ui/dashboard-shell`: StudyPal Dashboard 整体布局壳、左侧导航栏（含移动端抽屉与区块定位高亮）、亮暗主题切换复用。
- `learning/study-stats`: 数据统计卡片的指标展示、格式化与异常/空值兜底展示。
- `learning/daily-goals`: 每日目标清单的 mock 渲染、完成状态勾选切换、完成进度计算与空列表兜底。
- `ai/study-suggestions`: AI 建议学习面板的 mock 建议列表渲染、标签展示与空列表兜底（不含任何真实 AI 推理）。
- `analytics/study-trends`: 周/月学习趋势图的周期切换、SVG 柱状图渲染与空数据兜底。

### Modified Capabilities

（无：`openspec/specs/` 当前为空，无既有主规范需要修改。）

## Impact

- **受影响代码**：
  - 修改：`src/App.tsx`（入口改为 `ThemeProvider` 包裹 `Dashboard`；可移除未使用的全局 `App.css` 引用——当前未引用则保持不变）。
  - 新增：`src/components/dashboard/` 下各功能组件、`src/types/dashboard.ts`、`src/mocks/dashboardMock.ts`（具体层级见 design.md）。
  - 保留不动：`ThemeContext.tsx`、`ThemeToggle.tsx`、`index.css`、`vite.config.ts`、`package.json` 及原品牌站 Section 组件文件。
- **依赖**：零新增 npm 运行时依赖（趋势图用纯 SVG，图标用内联 SVG / 现有样式）。
- **构建与检查**：须通过 `npm run lint` 与 `npm run build`；样式仅用 Tailwind CSS（含 `dark:`），禁止内联 `style`，如有图片须 `loading="lazy"`。
- **回滚方案**（入口替换属高风险变更）：
  1. 实施前先确保 `learning-dashboard` 分支工作区状态清晰（建议在独立提交点记录重构前基线，不在 main 直接操作）。
  2. 回滚方式一（代码未提交）：执行 `git checkout -- src/App.tsx` 或手动将 `App.tsx` 恢复为原品牌站组合即可立即还原；新增的 Dashboard 与 mock 文件不被引用，不影响原站运行。
  3. 回滚方式二（代码已提交）：执行 `git revert <commit>` 回退对应提交；因原品牌站组件文件全部保留未删，回滚后页面功能完整恢复。
