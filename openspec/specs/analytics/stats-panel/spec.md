# analytics/stats-panel Specification

## Purpose

组装「学习数据」默认统计面板，统一从后端聚合接口获取指标、趋势并组合日历与成就展示，替换原纯本地 mock 数据看板。

## Requirements

### Requirement: 聚合指标卡片与聚合趋势数据组装
「学习数据」视图 SHALL 复用现有 `StatCards` 指标卡片组件与 `TrendChart` 趋势图组件，数据来自后端聚合接口：`StatCards` 展示今日学习分钟、累计学习分钟、连续学习天数与活跃天数四项聚合指标（标签含对应中文名称、数值为接口返回值）；`TrendChart` 的 `weekly`/`monthly` props MUST 传入 `GET /api/analytics/trends` 返回的聚合序列（而非前端写死的 `mockWeeklyTrend`/`mockMonthlyTrend`）。进入视图时 MUST 自动请求聚合数据并在加载期间显示加载提示。

#### Scenario: 聚合接口数据正确注入现有组件
- **GIVEN** 后端 `summary` 返回今日 75 分钟、累计 1500 分钟、连续 4 天、活跃 20 天，`trends` 返回周序列首项为 `{label:"x",minutes:10}` 与月序列
- **WHEN** 「学习数据」视图完成数据加载
- **THEN** 页面指标卡展示 `75`、`1500`、`4`、`20` 等聚合数值，趋势图初始「周趋势」柱体按接口周序列渲染且可通过 Tab 切换月序列

#### Scenario: 聚合接口请求失败兜底展示（错误场景）
- **GIVEN** 后端聚合接口暂时不可达返回网络错误或 HTTP 500（且非可自动刷新的 401）
- **WHEN** 「学习数据」视图请求聚合数据失败
- **THEN** 面板展示可读的错误提示（`role="alert"` 或等价错误区域）并提供重试按钮，不渲染未初始化导致的 `NaN` 数值，也不白屏

### Requirement: 组合日历成就与保留原建议面板
「学习数据」视图 SHALL 同时展示学习日历组件与成就面板，并在页面底部继续渲染现有 `AiSuggestionPanel` 组件（保持其原有 mock 建议内容展示）；该视图样式遵循 Tailwind `dark:` 且不包含内联 `style`。

#### Scenario: 四区块与底部建议面板齐全
- **GIVEN** 用户已进入「学习数据」菜单且数据加载完成
- **WHEN** 浏览「学习数据」视图从上到下内容
- **THEN** 视图内同时存在统计卡片区域、学习日历、成就系统区域、趋势图区域以及底部包含「AI 建议」字样的原静态建议面板
