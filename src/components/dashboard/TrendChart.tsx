import { useState } from 'react'
import type { TrendPeriod, TrendPoint } from '../../types/dashboard'

interface TrendChartProps {
  weekly: TrendPoint[]
  monthly: TrendPoint[]
}

const VIEW_WIDTH = 600
const VIEW_HEIGHT = 200
const INNER_LEFT = 24
const INNER_WIDTH = 552
const BASELINE_Y = 160
const MAX_BAR_HEIGHT = 140

export default function TrendChart({ weekly, monthly }: TrendChartProps) {
  const [period, setPeriod] = useState<TrendPeriod>('week')
  const data = period === 'week' ? weekly : monthly

  const values = data.map((point) => point.minutes)
  const maxValue = Math.max(...values, 0)
  const slotWidth = data.length > 0 ? INNER_WIDTH / data.length : INNER_WIDTH
  const barWidth = Math.min(56, slotWidth * 0.6)

  const tabs: { id: TrendPeriod; label: string }[] = [
    { id: 'week', label: '周趋势' },
    { id: 'month', label: '月趋势' },
  ]

  return (
    <div className="rounded-xl bg-white p-6 shadow-md dark:bg-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">学习趋势</h2>
        <div role="tablist" aria-label="趋势周期切换" className="flex items-center gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-700">
          {tabs.map((tab) => {
            const isActive = tab.id === period
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setPeriod(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${
                  isActive
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-gray-900 dark:text-indigo-300'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {data.length === 0 ? (
        <p className="mt-6 py-12 text-center text-sm text-gray-500 dark:text-gray-400">暂无趋势数据</p>
      ) : (
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          className="mt-4 h-auto w-full"
          role="img"
          aria-label="学习时长趋势图"
        >
          <line
            x1={INNER_LEFT}
            y1={BASELINE_Y}
            x2={INNER_LEFT + INNER_WIDTH}
            y2={BASELINE_Y}
            className="stroke-gray-200 dark:stroke-gray-600"
            strokeWidth={1}
          />
          {data.map((point, index) => {
            const barHeight =
              maxValue > 0 ? Math.round((point.minutes / maxValue) * MAX_BAR_HEIGHT) : 0
            const slotX = INNER_LEFT + index * slotWidth
            const barX = slotX + (slotWidth - barWidth) / 2
            const barY = BASELINE_Y - barHeight
            const centerX = barX + barWidth / 2

            return (
              <g key={`${point.label}-${index}`}>
                <title>{`${point.label}：${point.minutes} 分钟`}</title>
                <rect
                  x={barX}
                  y={barY}
                  width={barWidth}
                  height={barHeight}
                  rx={4}
                  className="fill-indigo-500 dark:fill-indigo-400"
                />
                <text
                  x={centerX}
                  y={barY - 6}
                  textAnchor="middle"
                  className="fill-current text-xs text-gray-500 dark:text-gray-400"
                >
                  {point.minutes}
                </text>
                <text
                  x={centerX}
                  y={BASELINE_Y + 20}
                  textAnchor="middle"
                  className="fill-current text-xs text-gray-600 dark:text-gray-300"
                >
                  {point.label}
                </text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}
