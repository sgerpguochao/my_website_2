import type {
  DailyGoal,
  StatMetric,
  StudySuggestion,
  TrendPoint,
} from '../types/dashboard'

export const mockStats: StatMetric[] = [
  { id: 'today-minutes', label: '今日学习时长', value: 120, unit: '分钟', hint: '较昨日多 20 分钟' },
  { id: 'completed-goals', label: '已完成目标', value: 5, unit: '个', hint: '今日累计完成' },
  { id: 'streak-days', label: '连续学习', value: 14, unit: '天', hint: '保持当前节奏' },
  { id: 'week-minutes', label: '本周学习时长', value: 680, unit: '分钟', hint: '目标 600 分钟' },
]

export const mockDailyGoals: DailyGoal[] = [
  { id: 'goal-1', title: '阅读 React 19 官方文档', category: '阅读', durationMinutes: 40, completed: true },
  { id: 'goal-2', title: '完成 TypeScript 组件练习', category: '实战', durationMinutes: 60, completed: false },
  { id: 'goal-3', title: '算法复盘：双指针专题', category: '复习', durationMinutes: 30, completed: false },
  { id: 'goal-4', title: '整理本周学习笔记', category: '总结', durationMinutes: 20, completed: false },
]

export const mockSuggestions: StudySuggestion[] = [
  {
    id: 'sug-1',
    title: '先复习双指针错题',
    description: '你昨天算法复盘还有 2 道错题未订正，建议用 20 分钟集中回顾思路。',
    tag: '复习',
  },
  {
    id: 'sug-2',
    title: '下午安排 45 分钟深度专注',
    description: '根据近期学习节奏，15:00-15:45 适合安排 TypeScript 组件实战练习。',
    tag: '专注',
  },
  {
    id: 'sug-3',
    title: '睡前 10 分钟卡片巩固',
    description: '用记忆卡片快速回顾本周 React Hooks 的核心知识点，强化长期记忆。',
    tag: '巩固',
  },
]

export const mockWeeklyTrend: TrendPoint[] = [
  { label: '周一', minutes: 45 },
  { label: '周二', minutes: 90 },
  { label: '周三', minutes: 60 },
  { label: '周四', minutes: 120 },
  { label: '周五', minutes: 30 },
  { label: '周六', minutes: 150 },
  { label: '周日', minutes: 85 },
]

export const mockMonthlyTrend: TrendPoint[] = [
  { label: '第1周', minutes: 420 },
  { label: '第2周', minutes: 510 },
  { label: '第3周', minutes: 380 },
  { label: '第4周', minutes: 640 },
]
