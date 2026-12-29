# analytics/achievements Specification

## Purpose

基于学习记录聚合结果自动判定固定学习成就的解锁状态与进度，并以徽章面板直观展示用户的解锁成果与未达成目标进度。

## Requirements

### Requirement: 后端成就规则计算接口
系统 SHALL 提供 `GET /api/analytics/achievements`（Bearer 鉴权，未认证 401）返回 HTTP 200 共 6 项成就数组，每项含 `{ code, name, description, unlocked, current, target }`，`unlocked` MUST 等于 `current >= target`，`current` 为当前用户真实聚合值（≥0）。固定阈值依次为：`first-record` 对应 `total_minutes`≥1；`streak-3` 对应 `streak_days`≥3；`streak-7` 对应 `streak_days`≥7；`minutes-600` 对应 `total_minutes`≥600；`today-60` 对应 `today_minutes`≥60；`days-20` 对应 `active_days`≥20。

#### Scenario: 全部六个字段规则精确判定
- **GIVEN** 用户聚合指标为 `total_minutes=650`、`streak_days=8`、`today_minutes=75`、`active_days=21`
- **WHEN** 用户请求 `GET /api/analytics/achievements`
- **THEN** 返回 200 长度为 6，六项全部 `unlocked=true` 且每项 `code` 恰为上述六个指定值，`current` 分别不小于各自 `target`

#### Scenario: 部分未解锁时 current 与 target 正确（错误/边界场景）
- **GIVEN** 某新用户刚录入 1 条 30 分钟今日记录（`total_minutes=30`、`streak_days=1`、`today_minutes=30`、`active_days=1`）
- **WHEN** 请求 `GET /api/analytics/achievements`
- **THEN** 仅 `first-record` 为 `unlocked=true`，其余 5 项为 `unlocked=false` 且 `current` 为各自真实小值（如 `streak-3` 的 `current=1`、`target=3`），不存在 `unlocked=false` 但 `current >= target` 的矛盾项

### Requirement: 前端成就徽章面板展示
`AchievementPanel` SHALL 以响应式网格展示成就列表，每项显示徽章名称、描述文案与状态：已解锁项使用高亮视觉样式并显示「已解锁」标识，未解锁项使用灰阶弱化样式并显示 `current / target` 数值及进度展示；全部样式使用 Tailwind CSS（含 `dark:`）且不出现内联 style。

#### Scenario: 已解锁与未解锁状态视觉区分
- **GIVEN** 传入的成就数组含 1 项 `unlocked=true` 和 1 项 `unlocked=false`（`current=2, target=7`）
- **WHEN** `AchievementPanel` 渲染
- **THEN** 已解锁卡片显示「已解锁」字样与徽章名称，未解锁卡片显示 `2` 与 `7`（进度数值）且不显示「已解锁」字样

#### Scenario: 成就接口加载失败兜底（错误场景）
- **GIVEN** 请求成就接口返回 HTTP 500 或网络异常
- **WHEN** 成就区域尝试加载数据
- **THEN** 面板内展示可读错误提示文本（而非空白或崩溃），不伪造任何已解锁成就，其余页面区域正常渲染
