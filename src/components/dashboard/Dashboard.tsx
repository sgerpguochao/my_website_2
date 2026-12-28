import { useState } from 'react'
import ThemeToggle from '../ThemeToggle'
import UserProfileBar from './UserProfileBar'
import {
  mockDailyGoals,
  mockMonthlyTrend,
  mockStats,
  mockSuggestions,
  mockWeeklyTrend,
} from '../../mocks/dashboardMock'
import Sidebar from './Sidebar'
import StatCards from './StatCards'
import DailyGoalList from './DailyGoalList'
import AiSuggestionPanel from './AiSuggestionPanel'
import TrendChart from './TrendChart'

export default function Dashboard() {
  const [isOpen, setIsOpen] = useState(false)
  const [activeId, setActiveId] = useState('overview')

  const handleSelect = (id: string) => {
    setActiveId(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setIsOpen(false)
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

        <main className="space-y-6 p-4 md:p-6">
          <section id="overview" aria-label="数据统计卡片">
            <StatCards stats={mockStats} />
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            <section id="daily-goals" className="lg:col-span-2" aria-label="每日目标清单">
              <DailyGoalList goals={mockDailyGoals} />
            </section>
            <section id="ai-suggestions" aria-label="AI 建议学习面板">
              <AiSuggestionPanel suggestions={mockSuggestions} />
            </section>
          </div>

          <section id="study-trends" aria-label="学习趋势">
            <TrendChart weekly={mockWeeklyTrend} monthly={mockMonthlyTrend} />
          </section>
        </main>
      </div>
    </div>
  )
}
