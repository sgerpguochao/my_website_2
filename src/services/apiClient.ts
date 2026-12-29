import type { TokenResponse } from '../types/auth'

export const ACCESS_TOKEN_KEY = 'studypal_access_token'
export const REFRESH_TOKEN_KEY = 'studypal_refresh_token'

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || ''

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function saveTokens(tokens: TokenResponse): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token)
  localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token)
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
}

type SessionExpiredHandler = () => void
let sessionExpiredHandler: SessionExpiredHandler | null = null

export function setSessionExpiredHandler(handler: SessionExpiredHandler | null): void {
  sessionExpiredHandler = handler
}

export function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      const messages = detail.map((item) =>
        item && typeof item === 'object' && 'msg' in item
          ? String((item as { msg: unknown }).msg)
          : String(item),
      )
      if (messages.length > 0) return messages.join('；')
    }
  }
  return fallback
}

// Module-level shared promise merges concurrent 401s into a single refresh request.
let refreshPromise: Promise<string | null> | null = null

async function performRawRefresh(refreshToken: string): Promise<string | null> {
  const response = await fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
  if (!response.ok) return null
  const data = (await response.json()) as TokenResponse
  saveTokens(data)
  return data.access_token
}

function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const currentRefresh = getRefreshToken()
      if (!currentRefresh) return null
      try {
        return await performRawRefresh(currentRefresh)
      } catch {
        return null
      }
    })().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

export async function fetchWithAuth(
  path: string,
  options: RequestInit = {},
  allowRetryOn401 = true,
): Promise<Response> {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const accessToken = getAccessToken()
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)

  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, { ...options, headers })
  } catch {
    throw new ApiError(0, 'NETWORK_UNREACHABLE')
  }

  if (response.status === 401 && allowRetryOn401 && getRefreshToken()) {
    const newAccessToken = await refreshAccessTokenSingleFlight()
    if (newAccessToken) {
      return fetchWithAuth(path, options, false)
    }
    clearTokens()
    sessionExpiredHandler?.()
  }

  return response
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  allowRetryOn401 = true,
): Promise<T> {
  const response = await fetchWithAuth(path, options, allowRetryOn401)

  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }
    throw new ApiError(response.status, extractErrorMessage(body, `Request failed (${response.status})`))
  }

  return (await response.json()) as T
}
