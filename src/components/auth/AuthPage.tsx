import { useState } from 'react'
import type { FormEvent } from 'react'
import ThemeToggle from '../ThemeToggle'
import { useAuth } from '../../contexts/AuthContext'
import { ApiError } from '../../services/apiClient'

type Mode = 'login' | 'register'

function mapErrorToChinese(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return '用户名已存在，请更换用户名或直接登录'
    if (err.status === 401) return '用户名或密码错误'
    if (err.status === 422) return '请输入 3–32 位字母、数字或下划线用户名，且密码不少于 8 位'
    if (err.status === 0) return '无法连接后端服务，请确认后端服务已启动'
  }
  return '操作失败，请稍后重试'
}

export default function AuthPage() {
  const { login, register } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const switchMode = (next: Mode) => {
    if (isSubmitting) return
    setMode(next)
    setError(null)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    setIsSubmitting(true)
    setError(null)
    try {
      if (mode === 'login') {
        await login({ username, password })
      } else {
        await register({ username, password })
      }
    } catch (err) {
      setError(mapErrorToChinese(err))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gray-50 px-4 dark:bg-gray-950">
      <div className="fixed right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-md dark:bg-gray-800">
        <h1 className="text-center text-2xl font-bold text-gray-900 dark:text-white">StudyPal 学习助手</h1>
        <p className="mt-2 text-center text-sm text-gray-500 dark:text-gray-400">
          {mode === 'login' ? '登录你的学习工作台' : '创建新账号开始学习'}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-700">
          <button
            type="button"
            onClick={() => switchMode('login')}
            disabled={isSubmitting}
            aria-pressed={mode === 'login'}
            className={`rounded-md py-2 text-sm font-medium ${
              mode === 'login'
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-gray-900 dark:text-indigo-300'
                : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
            }`}
          >
            登录
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            disabled={isSubmitting}
            aria-pressed={mode === 'register'}
            className={`rounded-md py-2 text-sm font-medium ${
              mode === 'register'
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-gray-900 dark:text-indigo-300'
                : 'text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'
            }`}
          >
            注册
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="auth-username" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              用户名
            </label>
            <input
              id="auth-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              placeholder="3–32 位字母、数字或下划线"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              密码
            </label>
            <input
              id="auth-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder="不少于 8 位"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-indigo-500 focus:outline-none dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-950 dark:text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            {isSubmitting ? '请稍候...' : mode === 'login' ? '登录' : '注册并登录'}
          </button>
        </form>
      </div>
    </div>
  )
}
