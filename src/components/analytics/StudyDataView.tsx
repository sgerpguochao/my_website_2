import { useEffect, useState } from 'react'
import type {
  AchievementItem,
  AnalyticsSummary,
  CalendarDay,
  TrendsResponse,
} from '../../types/analytics'
import type { StatMetric } from '../../types/dashboard'
import { fetchAchievementsApi, fetchCalendarApi, fetchTrendsApi } from '../../services/analyticsApi'
import { mockSuggestions } from '../../mocks/dashboardMock'
import StatCards from '../dashboard/StatCards'
import TrendChart from '../dashboard/TrendChart'
import AiSuggestionPanel from '../dashboard/AiSuggestionPanel'
import StudyCalendar from './StudyCalendar'
import AchievementPanel from './AchievementPanel'

interface StudyDataViewProps {
  summary: AnalyticsSummary | null
  summaryError?: boolean
}

export default function StudyDataView({ summary, summaryError = false }: StudyDataViewProps) {
  const [days, setDays] = useState<CalendarDay[]>([])
  const [trends, setTrends] = useState<TrendsResponse | null>(null)
  const [achievements, setAchievements] = useState<AchievementItem[]>([])
  const [calendarError, setCalendarError] = useState<string | null>(null)
  const [achievementsError, setAchievementsError] = useState<string | null>(null)
  const [trendsError, setTrendsError] = useState<string | null>(null)
  const [loadingSub, setLoadingSub] = useState(true)
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    let cancelled = false
    void Promise.allSettled([
      fetchCalendarApi(16),
      fetchTrendsApi(),
      fetchAchievementsApi(),
    ]).then(([calRes, trRes, achRes]) => {
      if (cancelled) return
      if (calRes.status === 'fulfilled') setDays(calRes.value.days)
      else setCalendarError('学习日历加载失败，请稍后重试')
      if (trRes.status === 'fulfilled') setTrends(trRes.value)
      else setTrendsError('趋势数据加载失败，请稍后重试')
      if (achRes.status === 'fulfilled') setAchievements(achRes.value)
      else setAchievementsError('成就数据加载失败，请稍后重试')
      setLoadingSub(false)
    })

    return () => {
      cancelled = true
    }
  }, [retryNonce])

  const statItems: StatMetric[] = [
    {
      id: 'agg-today',
      label: '今日学习分钟',
      value: summary ? summary.today_minutes : null,
      unit: '分钟',
      hint: '来自数据库实时聚合',
    },
    {
      id: 'agg-total',
      label: '累计学习分钟',
      value: summary ? summary.total_minutes : null,
      unit: '分钟',
      hint: '数据库全部记录汇总',
    },
    {
      id: 'agg-streak',
      label: '连续学习天数',
      value: summary ? summary.streak_days : null,
      unit: '天',
      hint: '按活跃记录计算',
    },
    {
      id: 'agg-active',
      label: '活跃学习天数',
      value: summary ? summary.active_days : null,
      unit: '天',
      hint: '有学习记录的天数',
    },
  ]

  return (
    <div className="space-y-6">
      {(summaryError || calendarError || trendsError) && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-xs text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          <span>{summaryError ? '统计数据加载失败，请稍后重试' : calendarError || trendsError}</span>
          <button
            type="button"
            onClick={() => {
              setCalendarError(null)
              setTrendsError(null)
              setAchievementsError(null)
              setLoadingSub(true)
              setRetryNonce((n) => n + 1)
            }}
            className="shrink-0 font-semibold underline"
          >
            重试
          </button>
        </div>
      )}

      <StatCards stats={statItems} />

      <div className="grid gap-6 lg:grid-cols-2">
        {calendarError ? (
          <div className="flex items-center justify-center rounded-xl bg-white p-6 text-xs text-red-500 shadow-md dark:bg-gray-800">
            {calendarError}
          </div>
        ) : loadingSub && days.length === 0 ? (
          <div className="flex items-center justify-center rounded-xl bg-white p-6 text-xs text-gray-500 shadow-md dark:bg-gray-800 dark:text-gray-400">
            正在加载学习日历...
          </div>
        ) : (
          <StudyCalendar days={days} />
        )}

        <AchievementPanel items={achievements} loading={loadingSub} error={achievementsError} />
      </div>

      {trends ? (
        <TrendChart weekly={trends.weekly} monthly={trends.monthly} />
      ) : (
        <div className="rounded-xl bg-white p-6 text-xs text-gray-500 shadow-md dark:bg-gray-800 dark:text-gray-400">
          {trendsError || '趋势数据加载中...'}
        </div>
      )}

      <AiSuggestionPanel suggestions={mockSuggestions} />
    </div>
  )
}
