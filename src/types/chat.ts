export interface Conversation {
  id: number
  title: string
  created_at: string
  updated_at: string
}

export type MessageRole = 'user' | 'assistant'

export interface ChatMessage {
  id: number | string
  role: MessageRole
  content: string
  created_at?: string
}

export interface GoalContextItem {
  title: string
  category: string
  completed: boolean
}

export interface LearningContextSnapshot {
  level: number
  streak_days: number
  today_minutes: number
  week_minutes: number
  daily_goals: GoalContextItem[]
  weekly_trend_minutes: number[]
}

export interface ChatStreamRequest {
  conversation_id: number | null
  content: string
  learning_context: LearningContextSnapshot
}

export interface StreamChatCallbacks {
  onMeta: (conversationId: number) => void
  onDelta: (text: string) => void
  onDone: (messageId: number | null) => void
}
