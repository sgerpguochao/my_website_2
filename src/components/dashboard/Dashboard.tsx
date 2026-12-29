import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import ThemeToggle from '../ThemeToggle'
import UserProfileBar from './UserProfileBar'
import { mockDailyGoals } from '../../mocks/dashboardMock'
import { useAuth } from '../../contexts/AuthContext'
import { fetchSummaryApi, fetchTrendsApi } from '../../services/analyticsApi'
import type { AnalyticsSummary } from '../../types/analytics'
import type { LearningContextSnapshot } from '../../types/chat'
import Sidebar from './Sidebar'
import DailyGoalList from './DailyGoalList'
import StudyDataView from '../analytics/StudyDataView'

const ChatPage = lazy(() => import('../chat/ChatPage'))

type MenuId = 'study-data' | 'ai-assistant' | 'study-goals'

export default function Dashboard() {
  const { profile } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [activeMenu, setActiveMenu] = useState<MenuId>('study-data')
  const [goalsSnapshot, setGoalsSnapshot] = useState(mockDailyGoals.map((g) => ({ ...g })))

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null)
  const [summaryError, setSummaryError] = useState(false)
  const [weeklyTrendMinutes, setWeeklyTrendMinutes] = useState<number[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void Promise.allSettled([fetchSummaryApi(), fetchTrendsApi()]).then(([sumRes, trRes]) => {
      if (cancelled) return
      if (sumRes.status === 'fulfilled') {
        setSummary(sumRes.value)
        setSummaryError(false)
      } else {
        setSummaryError(true)
      }
      if (trRes.status === 'fulfilled') {
        setWeeklyTrendMinutes(trRes.value.weekly.map((p) => p.minutes))
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const learningContext: LearningContextSnapshot = useMemo(() => {
    const weekMinutes = weeklyTrendMinutes
      ? weeklyTrendMinutes.reduce((acc, m) => acc + m, 0)
      : 0
    return {
      level: profile?.level ?? 1,
      streak_days: summary ? summary.streak_days : (profile?.streak_days ?? 0),
      today_minutes: summary ? summary.today_minutes : 0,
      week_minutes: weekMinutes,
      daily_goals: goalsSnapshot.map((g) => ({
        title: g.title,
        category: g.category,
        completed: g.completed,
      })),
      weekly_trend_minutes: weeklyTrendMinutes ?? [0, 0, 0, 0, 0, 0, 0],
    }
  }, [profile, summary, weeklyTrendMinutes, goalsSnapshot])

  const handleSelect = (id: string) => {
    setActiveMenu(id as MenuId)
    setIsOpen(false)
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Sidebar
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        activeId={activeMenu}
        onSelect={handleSelect}
      />

      <div className="md:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-gray-200 bg-white/80 px-4 backdrop-blur-lg dark:border-gray-800 dark:bg-gray-950/80 md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              aria-label="打开菜单"
              className="flex h-10 w-10 items-center justify-center rounded-md text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800 md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
              >
                <line x1={3} y1={12} x2={21} y2={12} />
                <line x1={3} y1={6} x2={21} y2={6} />
                <line x1={3} y1={18} x2={21} y2={18} />
              </svg>
            </button>
            <h1 className="text-base font-semibold text-gray-900 dark:text-white md:text-lg">
              StudyPal 学习助手
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <UserProfileBar />
          </div>
        </header>

        <main className="p-4 md:p-6">
          {activeMenu === 'study-data' && (
            <StudyDataView summary={summary} summaryError={summaryError} />
          )}

          {activeMenu === 'ai-assistant' && (
            <Suspense
              fallback={
                <div className="flex h-64 items-center justify-center rounded-xl bg-white text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-300">
                  正在加载 AI 对话页面...
                </div>
              }
            >
              <ChatPage learningContext={learningContext} />
            </Suspense>
          )}

          {activeMenu === 'study-goals' && (
            <div className="mx-auto max-w-4xl">
              <DailyGoalList goals={mockDailyGoals} onGoalsChange={setGoalsSnapshot} />
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
