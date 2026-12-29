import { useEffect, useRef } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { ChatMessage } from '../../types/chat'

interface ChatMessageListProps {
  messages: ChatMessage[]
  isStreaming: boolean
}

const markdownComponents: Components = {
  p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  h1: ({ children }) => <h1 className="my-3 text-lg font-bold">{children}</h1>,
  h2: ({ children }) => <h2 className="my-2.5 text-base font-bold">{children}</h2>,
  h3: ({ children }) => <h3 className="my-2 text-sm font-bold">{children}</h3>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-4 border-indigo-300 pl-3 text-gray-600 dark:border-indigo-700 dark:text-gray-300">
      {children}
    </blockquote>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-indigo-600 underline dark:text-indigo-400"
    >
      {children}
    </a>
  ),
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100 dark:bg-gray-950 [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="rounded bg-gray-200/70 px-1 py-0.5 font-mono text-xs text-gray-800 dark:bg-gray-700 dark:text-gray-100">
      {children}
    </code>
  ),
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-gray-300 bg-gray-100 px-2 py-1.5 text-left font-semibold dark:border-gray-600 dark:bg-gray-700">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border border-gray-300 px-2 py-1.5 align-top dark:border-gray-600">{children}</td>
  ),
}

export default function ChatMessageList({ messages, isStreaming }: ChatMessageListProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, isStreaming])

  return (
    <div ref={containerRef} className="flex-1 space-y-4 overflow-y-auto p-4" aria-label="对话消息列表">
      {messages.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center text-center text-gray-500 dark:text-gray-400">
          <p className="text-base font-semibold text-gray-700 dark:text-gray-200">开始你的 AI 学习对话</p>
          <p className="mt-2 max-w-sm text-xs leading-relaxed">
            AI 会结合你的今日目标、连续学习天数和学习时长给出个性化建议，输入问题开始对话吧。
          </p>
        </div>
      ) : (
        messages.map((msg) => {
          const isUser = msg.role === 'user'
          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                data-role={msg.role}
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                  isUser
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-900 dark:bg-gray-700 dark:text-gray-100'
                }`}
              >
                {isUser ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                ) : (
                  <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={markdownComponents}>
                    {msg.content}
                  </ReactMarkdown>
                )}
              </div>
            </div>
          )
        })
      )}
      {isStreaming && (
        <div className="flex items-center gap-1 pl-2 text-xs text-indigo-500 dark:text-indigo-300" aria-live="polite">
          <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500 dark:bg-indigo-300" />
          <span>AI 正在思考与生成...</span>
        </div>
      )}
    </div>
  )
}
