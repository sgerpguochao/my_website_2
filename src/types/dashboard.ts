export interface StatMetric {
  id: string
  label: string
  value: number | null
  unit: string
  hint: string
}

export interface DailyGoal {
  id: string
  title: string
  category: string
  durationMinutes: number
  completed: boolean
}

export interface StudySuggestion {
  id: string
  title: string
  description: string
  tag: string
}

export interface TrendPoint {
  label: string
  minutes: number
}

export type TrendPeriod = 'week' | 'month'
