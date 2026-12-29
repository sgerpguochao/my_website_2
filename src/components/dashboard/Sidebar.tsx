interface SidebarProps {
  isOpen: boolean
  onClose: () => void
  activeId: string
  onSelect: (id: string) => void
}

const NAV_ITEMS = [
  { id: 'overview', label: '概览' },
  { id: 'ai-chat', label: 'AI 对话' },
  { id: 'daily-goals', label: '每日目标' },
  { id: 'ai-suggestions', label: 'AI 建议' },
  { id: 'study-trends', label: '学习趋势' },
] as const

function NavLinks({
  activeId,
  onSelect,
}: {
  activeId: string
  onSelect: (id: string) => void
}) {
  return (
    <nav aria-label="Dashboard 主导航" className="flex flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const isActive = item.id === activeId
        return (
          <button
            key={item.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onSelect(item.id)}
            className={`flex w-full items-center rounded-md px-3 py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${
              isActive
                ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300'
                : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        )
      })}
    </nav>
  )
}

export default function Sidebar({ isOpen, onClose, activeId, onSelect }: SidebarProps) {
  return (
    <>
      <aside className="hidden bg-white md:fixed md:inset-y-0 md:flex md:w-64 md:flex-col md:border-r md:border-gray-200 md:p-4 dark:bg-gray-900 dark:border-gray-800">
        <div className="mb-6 px-3 text-lg font-bold text-gray-900 dark:text-white">StudyPal</div>
        <NavLinks activeId={activeId} onSelect={onSelect} />
      </aside>

      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label="关闭菜单遮罩"
            onClick={onClose}
            className="absolute inset-0 h-full w-full bg-black/40"
          />
          <aside className="relative flex h-full w-64 max-w-[80vw] flex-col bg-white p-4 dark:bg-gray-900">
            <div className="mb-6 flex items-center justify-between px-3">
              <span className="text-lg font-bold text-gray-900 dark:text-white">StudyPal</span>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭菜单"
                className="flex h-10 w-10 items-center justify-center rounded-md text-gray-700 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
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
                  <line x1={18} y1={6} x2={6} y2={18} />
                  <line x1={6} y1={6} x2={18} y2={18} />
                </svg>
              </button>
            </div>
            <NavLinks activeId={activeId} onSelect={onSelect} />
          </aside>
        </div>
      )}
    </>
  )
}
