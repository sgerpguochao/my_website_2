import { useEffect, useState } from 'react'
import type { DailyGoal } from '../../types/dashboard'

interface DailyGoalListProps {
  goals: DailyGoal[]
  onGoalsChange?: (goals: DailyGoal[]) => void
}

// Static Tailwind class lookup (0%..100%, step 5%) so Tailwind v4 generates all classes and no inline style is needed.
const PROGRESS_WIDTH_CLASSES = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-1/4',
  'w-[30%]',
  'w-[35%]',
  'w-2/5',
  'w-[45%]',
  'w-1/2',
  'w-[55%]',
  'w-3/5',
  'w-[65%]',
  'w-[70%]',
  'w-3/4',
  'w-[80%]',
  'w-[85%]',
  'w-4/5',
  'w-[95%]',
  'w-full',
] as const

export default function DailyGoalList({ goals, onGoalsChange }: DailyGoalListProps) {
  const [items, setItems] = useState<DailyGoal[]>(() => goals.map((g) => ({ ...g })))

  useEffect(() => {
    onGoalsChange?.(items)
  }, [items, onGoalsChange])

  const total = items.length
  const completedCount = items.filter((g) => g.completed).length
  const percent = total === 0 ? 0 : Math.floor((completedCount / total) * 100)
  const widthClass = PROGRESS_WIDTH_CLASSES[Math.min(20, Math.max(0, Math.round(percent / 5)))]

  const toggleGoal = (id: string) => {
    setItems((prev) => prev.map((g) => (g.id === id ? { ...g, completed: !g.completed } : g)))
  }

  return (
    <div className="h-full rounded-xl bg-white p-6 shadow-md dark:bg-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">每日目标清单</h2>
        <span className="text-sm text-gray-600 dark:text-gray-300">
          已完成 {completedCount} / 共 {total} 项（{percent}%）
        </span>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
        <div
          className={`h-full rounded-full bg-indigo-600 motion-safe:transition-all motion-safe:duration-300 dark:bg-indigo-500 ${widthClass}`}
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="每日目标完成进度"
        />
      </div>

      {total === 0 ? (
        <p className="mt-6 py-8 text-center text-sm text-gray-500 dark:text-gray-400">今日暂无目标</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((goal) => (
            <li key={goal.id}>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-100 p-3 hover:bg-gray-50 dark:border-gray-700/60 dark:hover:bg-gray-700/40">
                <div className="flex min-w-0 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={goal.completed}
                    onChange={() => toggleGoal(goal.id)}
                    className="h-4 w-4 shrink-0 rounded accent-indigo-600"
                  />
                  <span
                    className={`truncate text-sm font-medium ${
                      goal.completed
                        ? 'text-gray-400 line-through dark:text-gray-500'
                        : 'text-gray-900 dark:text-white'
                    }`}
                  >
                    {goal.title}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                    {goal.category}
                  </span>
                  <span className="text-gray-500 dark:text-gray-400">{goal.durationMinutes} 分钟</span>
                </div>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
