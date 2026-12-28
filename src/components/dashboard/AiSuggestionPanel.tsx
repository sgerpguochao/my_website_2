import type { StudySuggestion } from '../../types/dashboard'

interface AiSuggestionPanelProps {
  suggestions: StudySuggestion[]
}

export default function AiSuggestionPanel({ suggestions }: AiSuggestionPanelProps) {
  return (
    <div className="h-full rounded-xl bg-white p-6 shadow-md dark:bg-gray-800">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">AI 建议学习</h2>

      {suggestions.length === 0 ? (
        <p className="mt-6 py-8 text-center text-sm text-gray-500 dark:text-gray-400">暂无学习建议</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {suggestions.map((item) => (
            <li
              key={item.id}
              className="rounded-lg border border-gray-100 bg-gray-50/60 p-4 dark:border-gray-700/60 dark:bg-gray-700/20"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{item.title}</h3>
                <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300">
                  {item.tag}
                </span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
