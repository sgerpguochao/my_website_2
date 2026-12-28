# ai/study-suggestions Specification

## Purpose

在 Dashboard 中以本地 mock 数据展示学习建议的标题、描述与分类标签，不包含真实 AI 推理。

## Requirements

### Requirement: Mock 学习建议卡片展示
AI 建议学习面板 SHALL 展示面板标题（含「AI 建议」字样）及来自本地 mock 的建议列表；每条建议 MUST 包含建议标题、建议描述正文和分类标签（如「复习」「专注」「巩固」）。

#### Scenario: 正常展示 mock 建议
- **GIVEN** 本地 mock 建议数组包含 3 条带标题、描述和标签的建议数据
- **WHEN** Dashboard 渲染 AI 建议学习面板
- **THEN** 面板完整渲染 3 条建议卡片，每条均显示标题、完整描述文本与对应分类标签

#### Scenario: 建议数据不含生成调用（非标准约束）
- **GIVEN** 页面已正常加载 AI 建议学习面板
- **WHEN** 用户浏览面板内容
- **THEN** 展示文案严格等于预置 mock 文案，且 Network 中无任何大模型或后端生成接口请求

### Requirement: 空建议列表兜底
当建议数组为空时，AI 建议学习面板 SHALL 保留面板标题并显示友好的空态提示文案，不得渲染空白区域或抛出异常。

#### Scenario: 建议列表为空（错误/边界场景）
- **GIVEN** 传入 AI 建议面板的 mock 建议数组为空数组 `[]`
- **WHEN** 页面渲染该面板
- **THEN** 面板标题正常显示，列表区域展示「暂无学习建议」或等价提示文案，页面其余模块正常渲染不受影响
