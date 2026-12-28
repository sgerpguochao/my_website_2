# ui/dashboard-shell Specification

## Purpose

为 StudyPal 提供统一的学习工作区外壳，承载左侧导航、亮暗主题切换与主内容区四个业务模块的组织展示。

## Requirements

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

### Requirement: 桌面端左侧导航定位与高亮
桌面端（视口宽度 >= 768px）左侧导航栏 SHALL 常驻显示，包含「概览」「每日目标」「AI 建议」「学习趋势」四个导航项；点击任一导航项时，页面 SHALL 平滑滚动到对应模块区域并将该项标记为当前激活项。

#### Scenario: 点击左侧导航定位模块
- **GIVEN** 视口宽度为 1280px，左侧导航栏可见
- **WHEN** 用户点击「每日目标」导航项
- **THEN** 页面平滑滚动至每日目标清单区域，且「每日目标」项呈现激活态样式（与其他未激活项视觉可区分）

#### Scenario: 初始默认激活项
- **GIVEN** 用户首次进入 Dashboard 且未点击任何导航项
- **WHEN** 页面完成首次渲染
- **THEN** 「概览」导航项默认处于激活态

### Requirement: 移动端导航抽屉交互
在窄屏设备（视口宽度 < 768px）下，系统 SHALL 默认收起左侧导航栏并显示菜单按钮；点击菜单按钮 SHALL 展开导航抽屉，点击抽屉内导航项或关闭按钮 SHALL 收起抽屉。

#### Scenario: 窄屏默认收起与展开
- **GIVEN** 视口宽度为 375px
- **WHEN** 页面加载完成后用户点击顶部菜单按钮
- **THEN** 初始状态下左侧导航栏不可见且页面无横向溢出滚动，点击菜单按钮后导航抽屉展开并显示四个导航项

#### Scenario: 点击抽屉导航项后自动收起
- **GIVEN** 移动端导航抽屉已处于展开状态
- **WHEN** 用户点击抽屉中的「学习趋势」导航项
- **THEN** 页面滚动至趋势图区域，且移动端导航抽屉关闭

### Requirement: 复用亮暗主题切换
Dashboard 顶部操作区 SHALL 提供主题切换入口，复用现有主题状态机制切换亮/暗模式，并在页面根节点同步切换 `dark` 类。

#### Scenario: 切换暗色模式
- **GIVEN** 当前主题为浅色模式
- **WHEN** 用户点击主题切换按钮
- **THEN** 页面根节点添加 `dark` 类，Dashboard 切换为暗色配色，主题偏好写入 localStorage

#### Scenario: 本地无主题缓存时正常渲染（边界场景）
- **GIVEN** 浏览器 localStorage 中不存在 `theme` 键记录
- **WHEN** 用户打开 Dashboard 页面
- **THEN** 页面 SHALL 按系统 `prefers-color-scheme` 偏好正常渲染对应明暗模式且不会出现白屏
