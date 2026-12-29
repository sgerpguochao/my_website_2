import type { AchievementItem } from '../../types/analytics'

interface AchievementPanelProps {
  items: AchievementItem[]
  loading?: boolean
  error?: string | null
}

const PROGRESS_WIDTH = ['w-0', 'w-1/4', 'w-1/2', 'w-3/4', 'w-full'] as const

function widthClass(current: number, target: number): string {
  if (target <= 0 || current <= 0) return PROGRESS_WIDTH[0]
  const ratio = Math.min(1, current / target)
  const step = Math.min(4, Math.floor(ratio * 4 + 0.0001))
  return PROGRESS_WIDTH[step]
}

export default function AchievementPanel({ items, loading = false, error = null }: AchievementPanelProps) {
  const unlockedCount = items.filter((i) => i.unlocked).length

  return (
    <section className="rounded-xl bg-white p-6 shadow-md dark:bg-gray-800" aria-label="成就系统">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">成就系统</h2>
        {!error && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            已解锁 {unlockedCount} / {items.length}
          </span>
        )}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      ) : loading ? (
        <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">正在加载成就...</p>
      ) : items.length === 0 ? (
        <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">暂无成就数据</p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <div
              key={item.code}
              className={`rounded-lg border p-3 ${
                item.unlocked
                  ? 'border-indigo-300 bg-indigo-50/70 dark:border-indigo-600 dark:bg-indigo-950/50'
                  : 'border-gray-200 bg-gray-50 opacity-80 dark:border-gray-700 dark:bg-gray-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-gray-900 dark:text-white">{item.name}</span>
                {item.unlocked && (
                  <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    已解锁
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{item.description}</p>
              {!item.unlocked && (
                <div className="mt-2">
                  <div className="mb-1 text-[11px] text-gray-500 dark:text-gray-400">
                    {item.current} / {item.target}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                    <div className={`h-full rounded-full bg-indigo-400 ${widthClass(item.current, item.target)}`} />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
