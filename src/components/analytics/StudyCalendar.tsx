import type { CalendarDay } from '../../types/analytics'

interface StudyCalendarProps {
  days: CalendarDay[]
}

const LEVEL_0 = 'bg-gray-200 dark:bg-gray-700'
const LEVEL_1 = 'bg-indigo-200 dark:bg-indigo-900'
const LEVEL_2 = 'bg-indigo-300 dark:bg-indigo-800'
const LEVEL_3 = 'bg-indigo-500 dark:bg-indigo-600'
const LEVEL_4 = 'bg-indigo-700 dark:bg-indigo-400'

const LEGEND_CLASSES = [LEVEL_0, LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4] as const

function colorClass(minutes: number): string {
  if (minutes <= 0) return LEVEL_0
  if (minutes <= 29) return LEVEL_1
  if (minutes <= 59) return LEVEL_2
  if (minutes <= 119) return LEVEL_3
  return LEVEL_4
}

export default function StudyCalendar({ days }: StudyCalendarProps) {
  return (
    <section className="rounded-xl bg-white p-6 shadow-md dark:bg-gray-800" aria-label="学习日历">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">学习日历</h2>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">近 {Math.max(1, Math.floor(days.length / 7))} 周每日学习时长分布</p>

      <div className="mt-4 overflow-x-auto pb-2">
        <div className="grid grid-flow-col grid-rows-7 gap-1 min-w-max">
          {days.map((d) => (
            <div
              key={d.date}
              title={`${d.date}：学习 ${d.minutes} 分钟`}
              aria-label={`${d.date} 学习 ${d.minutes} 分钟`}
              className={`h-3.5 w-3.5 rounded-sm ${colorClass(d.minutes)}`}
            />
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        <span>少</span>
        {LEGEND_CLASSES.map((cls, idx) => (
          <span key={idx} className={`h-3 w-3 rounded-sm ${cls}`} />
        ))}
        <span>多</span>
      </div>
    </section>
  )
}
