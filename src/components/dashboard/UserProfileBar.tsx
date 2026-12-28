import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'

export default function UserProfileBar() {
  const { profile, logout } = useAuth()
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null)

  if (!profile) {
    return <span className="text-xs text-gray-500 dark:text-gray-400">加载用户信息中...</span>
  }

  const showAvatarImage = Boolean(profile.avatar_url) && failedAvatarUrl !== profile.avatar_url
  const initialLetter = (profile.username.charAt(0) || '?').toUpperCase()

  return (
    <div className="flex flex-wrap items-center gap-3">
      {showAvatarImage ? (
        <img
          src={profile.avatar_url}
          alt={`${profile.username} 的头像`}
          loading="lazy"
          onError={() => setFailedAvatarUrl(profile.avatar_url)}
          className="h-8 w-8 rounded-full object-cover"
        />
      ) : (
        <div
          aria-label="头像占位"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200"
        >
          {initialLetter}
        </div>
      )}

      <div className="hidden flex-col text-xs sm:flex">
        <span className="font-semibold text-gray-900 dark:text-white">{profile.username}</span>
        <span className="text-gray-500 dark:text-gray-400">
          Lv.{profile.level} · 连续学习 {profile.streak_days} 天
        </span>
      </div>

      <button
        type="button"
        onClick={logout}
        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
      >
        退出登录
      </button>
    </div>
  )
}
