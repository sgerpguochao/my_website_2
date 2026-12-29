export interface AnalyticsSummary {
  total_minutes: number
  active_days: number
  streak_days: number
  today_minutes: number
}

export interface CalendarDay {
  date: string
  minutes: number
}

export interface CalendarResponse {
  start_date: string
  end_date: string
  days: CalendarDay[]
}

export interface TrendPointData {
  label: string
  minutes: number
}

export interface TrendsResponse {
  weekly: TrendPointData[]
  monthly: TrendPointData[]
}

export interface AchievementItem {
  code: string
  name: string
  description: string
  unlocked: boolean
  current: number
  target: number
}
