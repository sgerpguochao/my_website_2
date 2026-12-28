# Spec Delta

## MODIFIED Requirements

### Requirement: Dashboard 入口与整体布局
系统 SHALL 在应用默认入口根据用户认证状态渲染界面：未认证时渲染登录/注册界面而不挂载 Dashboard 业务区；已认证时渲染带 "StudyPal" 标识的 StudyPal Dashboard，并在同一页面内按顺序展示数据统计卡片、每日目标清单、AI 建议学习面板和周/月趋势图区域。Dashboard 布局 MUST 包含左侧导航栏与右侧主内容区，登录界面与 Dashboard 在深色与浅色模式下均正常显示文本对比度且无内联 style。

#### Scenario: 默认打开应用首页
- **GIVEN** 用户已通过登录或会话恢复处于已认证状态
- **WHEN** 用户访问应用根地址加载页面
- **THEN** 页面直接展示带 "StudyPal" 标识的 Dashboard，且数据统计卡片、每日目标清单、AI 建议学习面板、学习趋势图四个业务区域全部展示

#### Scenario: 未认证用户访问应用首页
- **GIVEN** 用户未登录或本地不存在有效登录凭证
- **WHEN** 用户访问应用根地址加载页面
- **THEN** 页面展示登录/注册界面，Dashboard 的四个业务数据区域不挂载渲染

#### Scenario: 暗色模式下各区域样式一致
- **GIVEN** 当前页面处于暗色模式（根节点带 `dark` 类）
- **WHEN** 用户浏览登录界面或已登录状态下的 Dashboard 各模块
- **THEN** 登录卡片、左侧导航栏、卡片、清单与图表容器均应用 Tailwind `dark:` 深色背景与浅色文字样式，且无内联 style
