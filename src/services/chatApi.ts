import type {
  ChatMessage,
  ChatStreamRequest,
  Conversation,
  StreamChatCallbacks,
} from '../types/chat'
import { ApiError, apiFetch, extractErrorMessage, fetchWithAuth } from './apiClient'

export function listConversationsApi(): Promise<Conversation[]> {
  return apiFetch<Conversation[]>('/api/chat/conversations')
}

export function createConversationApi(title?: string): Promise<Conversation> {
  return apiFetch<Conversation>('/api/chat/conversations', {
    method: 'POST',
    body: JSON.stringify(title ? { title } : {}),
  })
}

export function listMessagesApi(conversationId: number): Promise<ChatMessage[]> {
  return apiFetch<ChatMessage[]>(`/api/chat/conversations/${conversationId}/messages`)
}

export async function streamChatApi(
  payload: ChatStreamRequest,
  callbacks: StreamChatCallbacks,
): Promise<{ completed: boolean }> {
  const response = await fetchWithAuth('/api/chat/stream', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: { Accept: 'text/event-stream' },
  })

  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new ApiError(response.status, extractErrorMessage(body, `请求失败（${response.status}）`))
  }
  if (!response.body) {
    throw new ApiError(0, '响应流为空')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let lineBuffer = ''
  let completed = false

  const handleLine = (rawLine: string): boolean => {
    const line = rawLine.replace(/\r$/, '').trim()
    if (!line || !line.startsWith('data:')) return false
    const data = line.slice(5).trim()
    if (!data) return false
    if (data === '[DONE]') {
      completed = true
      return true
    }
    try {
      const event = JSON.parse(data) as {
        type?: string
        conversation_id?: number
        content?: string
        message_id?: number | null
        message?: string
      }
      if (event.type === 'meta' && typeof event.conversation_id === 'number') {
        callbacks.onMeta(event.conversation_id)
      } else if (event.type === 'delta' && typeof event.content === 'string') {
        callbacks.onDelta(event.content)
      } else if (event.type === 'done') {
        completed = true
        callbacks.onDone(typeof event.message_id === 'number' ? event.message_id : null)
      } else if (event.type === 'error') {
        throw new Error(event.message || 'STREAM_INTERRUPTED')
      }
    } catch (err) {
      if (err instanceof SyntaxError) return false
      throw err
    }
    return false
  }

  let shouldStop = false
  while (!shouldStop) {
    const { value, done } = await reader.read()
    if (done) {
      lineBuffer += decoder.decode()
      const lastLines = lineBuffer.split('\n')
      for (const l of lastLines) {
        if (handleLine(l)) break
      }
      break
    }
    lineBuffer += decoder.decode(value, { stream: true })
    const lines = lineBuffer.split('\n')
    lineBuffer = lines.pop() ?? ''
    for (const l of lines) {
      if (handleLine(l)) {
        shouldStop = true
        break
      }
    }
  }

  return { completed }
}
