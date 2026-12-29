import { lazy, Suspense, useMemo, useState } from 'react'
import ThemeToggle from '../ThemeToggle'
import UserProfileBar from './UserProfileBar'
import {
  mockDailyGoals,
  mockMonthlyTrend,
  mockStats,
  mockSuggestions,
  mockWeeklyTrend,
} from '../../mocks/dashboardMock'
import { useAuth } from '../../contexts/AuthContext'
import type { LearningContextSnapshot } from '../../types/chat'
import Sidebar from './Sidebar'
import StatCards from './StatCards'
import DailyGoalList from './DailyGoalList'
import AiSuggestionPanel from './AiSuggestionPanel'
import TrendChart from './TrendChart'

const ChatPage = lazy(() => import('../chat/ChatPage'))

export default function Dashboard() {
  const { profile } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [activeId, setActiveId] = useState('overview')
  const [activeView, setActiveView] = useState<'overview' | 'chat'>('overview')
  const [goalsSnapshot, setGoalsSnapshot] = useState(mockDailyGoals.map((g) => ({ ...g })))

  const learningContext: LearningContextSnapshot = useMemo(() => {
    const todayStat = mockStats.find((s) => s.id === 'today-minutes')
    const weekStat = mockStats.find((s) => s.id === 'week-minutes')
    return {
      level: profile?.level ?? 1,
      streak_days: profile?.streak_days ?? 0,
      today_minutes: todayStat?.value ?? 0,
      week_minutes: weekStat?.value ?? 0,
      daily_goals: goalsSnapshot.map((g) => ({
        title: g.title,
        category: g.category,
        completed: g.completed,
      })),
      weekly_trend_minutes: mockWeeklyTrend.map((t) => t.minutes),
    }
  }, [profile, goalsSnapshot])

  const handleSelect = (id: string) => {
    if (id === 'ai-chat') {
      setActiveView('chat')
      setActiveId('ai-chat')
      setIsOpen(false)
      return
    }

    setActiveId(id)
    setIsOpen(false)
    if (activeView !== 'overview') {
      setActiveView('overview')
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      })
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Sidebar
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        activeId={activeId}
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

        {activeView === 'overview' ? (
          <main className="space-y-6 p-4 md:p-6">
            <section id="overview" aria-label="数据统计卡片">
              <StatCards stats={mockStats} />
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <section id="daily-goals" className="lg:col-span-2" aria-label="每日目标清单">
                <DailyGoalList goals={mockDailyGoals} onGoalsChange={setGoalsSnapshot} />
              </section>
              <section id="ai-suggestions" aria-label="AI 建议学习面板">
                <AiSuggestionPanel suggestions={mockSuggestions} />
              </section>
            </div>

            <section id="study-trends" aria-label="学习趋势">
              <TrendChart weekly={mockWeeklyTrend} monthly={mockMonthlyTrend} />
            </section>
          </main>
        ) : (
          <main className="p-4 md:p-6">
            <Suspense
              fallback={
                <div className="flex h-64 items-center justify-center rounded-xl bg-white text-sm text-gray-500 dark:bg-gray-800 dark:text-gray-300">
                  正在加载 AI 对话页面...
                </div>
              }
            >
              <ChatPage learningContext={learningContext} />
            </Suspense>
          </main>
        )}
      </div>
    </div>
  )
}
