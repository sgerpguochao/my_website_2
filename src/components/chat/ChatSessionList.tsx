import type { Conversation } from '../../types/chat'

interface ChatSessionListProps {
  sessions: Conversation[]
  activeId: number | null
  onSelect: (id: number) => void
  onNew: () => void
  disabled: boolean
}

export default function ChatSessionList({
  sessions,
  activeId,
  onSelect,
  onNew,
  disabled,
}: ChatSessionListProps) {
  return (
    <aside className="flex shrink-0 flex-col border-b border-gray-200 bg-gray-50 md:w-56 md:border-b-0 md:border-r dark:border-gray-700 dark:bg-gray-900/60">
      <div className="p-3">
        <button
          type="button"
          onClick={onNew}
          disabled={disabled}
          className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          + 新建对话
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-x-hidden md:overflow-y-auto">
        {sessions.length === 0 ? (
          <p className="hidden text-xs text-gray-400 dark:text-gray-500 md:block">暂无历史对话</p>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === activeId
            return (
              <button
                key={session.id}
                type="button"
                onClick={() => onSelect(session.id)}
                disabled={disabled}
                aria-current={isActive ? 'true' : undefined}
                className={`shrink-0 max-w-48 truncate rounded-md px-3 py-2 text-left text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300'
                    : 'text-gray-600 hover:bg-gray-200/70 dark:text-gray-300 dark:hover:bg-gray-800'
                }`}
              >
                {session.title}
              </button>
            )
          })
        )}
      </div>
    </aside>
  )
}
