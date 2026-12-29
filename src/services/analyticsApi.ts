import type {
  AchievementItem,
  AnalyticsSummary,
  CalendarResponse,
  TrendsResponse,
} from '../types/analytics'
import { apiFetch } from './apiClient'

export function fetchSummaryApi(): Promise<AnalyticsSummary> {
  return apiFetch<AnalyticsSummary>('/api/analytics/summary')
}

export function fetchCalendarApi(weeks = 16): Promise<CalendarResponse> {
  return apiFetch<CalendarResponse>(`/api/analytics/calendar?weeks=${weeks}`)
}

export function fetchTrendsApi(): Promise<TrendsResponse> {
  return apiFetch<TrendsResponse>('/api/analytics/trends')
}

export function fetchAchievementsApi(): Promise<AchievementItem[]> {
  return apiFetch<AchievementItem[]>('/api/analytics/achievements')
}
