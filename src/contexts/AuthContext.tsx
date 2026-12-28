import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { LoginPayload, Profile, RegisterPayload } from '../types/auth'
import { fetchProfileApi, loginApi, registerApi } from '../services/authApi'
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
  setSessionExpiredHandler,
} from '../services/apiClient'

interface AuthContextValue {
  profile: Profile | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (payload: LoginPayload) => Promise<void>
  register: (payload: RegisterPayload) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  const logout = useCallback(() => {
    clearTokens()
    setProfile(null)
  }, [])

  useEffect(() => {
    setSessionExpiredHandler(() => {
      clearTokens()
      setProfile(null)
    })

    let cancelled = false

    async function restoreSession() {
      if (!getAccessToken() && !getRefreshToken()) {
        if (!cancelled) setIsLoading(false)
        return
      }
      try {
        const profileData = await fetchProfileApi()
        if (!cancelled) setProfile(profileData)
      } catch {
        clearTokens()
        if (!cancelled) setProfile(null)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    restoreSession()

    return () => {
      cancelled = true
      setSessionExpiredHandler(null)
    }
  }, [])

  const establishSession = useCallback(async (tokens: Parameters<typeof saveTokens>[0]) => {
    saveTokens(tokens)
    try {
      const profileData = await fetchProfileApi()
      setProfile(profileData)
    } catch (err) {
      clearTokens()
      setProfile(null)
      throw err
    }
  }, [])

  const login = useCallback(
    async (payload: LoginPayload) => {
      const tokens = await loginApi(payload)
      await establishSession(tokens)
    },
    [establishSession],
  )

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const tokens = await registerApi(payload)
      await establishSession(tokens)
    },
    [establishSession],
  )

  return (
    <AuthContext value={{ profile, isAuthenticated: profile !== null, isLoading, login, register, logout }}>
      {children}
    </AuthContext>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
