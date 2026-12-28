import type { StatMetric } from '../../types/dashboard'

interface StatCardsProps {
  stats: StatMetric[]
}

export default function StatCards({ stats }: StatCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => {
        const displayValue = stat.value === null || stat.value === undefined ? '--' : stat.value
        return (
          <div
            key={stat.id}
            className="rounded-xl bg-white p-6 shadow-md motion-safe:transition-all motion-safe:duration-200 hover:shadow-lg dark:bg-gray-800"
          >
            <p className="text-sm font-medium text-gray-600 dark:text-gray-300">{stat.label}</p>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-gray-900 dark:text-white">{displayValue}</span>
              <span className="text-sm text-gray-500 dark:text-gray-400">{stat.unit}</span>
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{stat.hint}</p>
          </div>
        )
      })}
    </div>
  )
}
