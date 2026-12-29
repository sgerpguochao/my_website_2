import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatMessage, Conversation, LearningContextSnapshot } from '../../types/chat'
import { ApiError } from '../../services/apiClient'
import { listConversationsApi, listMessagesApi, streamChatApi } from '../../services/chatApi'
import ChatInput from './ChatInput'
import ChatMessageList from './ChatMessageList'
import ChatSessionList from './ChatSessionList'

interface ChatPageProps {
  learningContext: LearningContextSnapshot
}

function mapChatError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 503) return 'AI 服务未配置或暂不可用，请联系管理员配置 MiniMax 密钥'
    if (err.status === 502) return 'AI 上游服务异常，请稍后重试'
    if (err.status === 401) return '登录状态已失效，请重新登录'
    if (err.status === 422) return '消息内容不符合要求（1–4000 字符）'
    if (err.status === 0) return '无法连接服务，请确认网络与后端服务正常'
    return err.message || '请求失败，请稍后重试'
  }
  return '回复流中断或连接异常，请稍后重试'
}

export default function ChatPage({ learningContext }: ChatPageProps) {
  const [sessions, setSessions] = useState<Conversation[]>([])
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [inputValue, setInputValue] = useState('')

  const reqSeqRef = useRef(0)

  const loadMessages = useCallback(async (conversationId: number) => {
    const seq = ++reqSeqRef.current
    setIsLoadingHistory(true)
    setErrorText(null)
    try {
      const history = await listMessagesApi(conversationId)
      if (seq === reqSeqRef.current) setMessages(history)
    } catch (err) {
      if (seq === reqSeqRef.current) setErrorText(mapChatError(err))
    } finally {
      if (seq === reqSeqRef.current) setIsLoadingHistory(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function init() {
      try {
        const list = await listConversationsApi()
        if (cancelled) return
        setSessions(list)
        if (list.length > 0) {
          const firstId = list[0].id
          setActiveConversationId(firstId)
          await loadMessages(firstId)
        } else if (!cancelled) {
          setMessages([])
          setIsLoadingHistory(false)
        }
      } catch (err) {
        if (!cancelled) {
          setErrorText(mapChatError(err))
          setIsLoadingHistory(false)
        }
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [loadMessages])

  const handleSelectConversation = (id: number) => {
    if (isStreaming || id === activeConversationId) return
    setActiveConversationId(id)
    void loadMessages(id)
  }

  const handleNewConversation = () => {
    if (isStreaming) return
    ++reqSeqRef.current
    setActiveConversationId(null)
    setMessages([])
    setErrorText(null)
    setIsLoadingHistory(false)
  }

  const handleSend = async (raw: string) => {
    const text = raw.trim()
    if (!text || isStreaming) return

    const tempAiId = `ai-temp-${Date.now()}`
    const tempUserId = `u-temp-${Date.now()}`
    const targetConversationId = activeConversationId
    let accText = ''

    setInputValue('')
    setErrorText(null)
    setIsStreaming(true)
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: text },
      { id: tempAiId, role: 'assistant', content: '' },
    ])

    try {
      const result = await streamChatApi(
        {
          conversation_id: targetConversationId,
          content: text,
          learning_context: learningContext,
        },
        {
          onMeta: (conversationId) => {
            setActiveConversationId((prev) => (prev === null ? conversationId : prev))
          },
          onDelta: (piece) => {
            accText += piece
            const current = accText
            setMessages((prev) =>
              prev.map((m) => (m.id === tempAiId ? { ...m, content: current } : m)),
            )
          },
          onDone: () => {},
        },
      )

      if (!result.completed) {
        setErrorText('回复可能不完整，请重试')
      }
    } catch (err) {
      if (accText.length > 0) {
        setErrorText(`回复可能不完整：${mapChatError(err)}`)
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempAiId))
        setInputValue(text)
        setErrorText(mapChatError(err))
      }
    } finally {
      setIsStreaming(false)
      try {
        const updatedSessions = await listConversationsApi()
        setSessions(updatedSessions)
      } catch {
        // Ignore secondary list refresh failure so it never masks main conversation state.
      }
    }
  }

  return (
    <div className="flex h-[calc(100dvh-7rem)] min-h-[480px] flex-col overflow-hidden rounded-xl bg-white shadow-md dark:bg-gray-800 md:flex-row">
      <ChatSessionList
        sessions={sessions}
        activeId={activeConversationId}
        onSelect={handleSelectConversation}
        onNew={handleNewConversation}
        disabled={isStreaming}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {errorText && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
          >
            <span>{errorText}</span>
            <button
              type="button"
              onClick={() => setErrorText(null)}
              aria-label="关闭错误提示"
              className="shrink-0 font-semibold underline"
            >
              关闭
            </button>
          </div>
        )}

        {isLoadingHistory && (
          <div className="border-b border-gray-100 px-4 py-1.5 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
            正在加载历史消息...
          </div>
        )}

        <ChatMessageList messages={messages} isStreaming={isStreaming} />

        <ChatInput
          value={inputValue}
          onChange={setInputValue}
          onSend={(v) => void handleSend(v)}
          disabled={isStreaming || isLoadingHistory}
        />
      </div>
    </div>
  )
}
