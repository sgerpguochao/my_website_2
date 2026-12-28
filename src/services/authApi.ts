import type {
  LoginPayload,
  Profile,
  RegisterPayload,
  TokenResponse,
} from '../types/auth'
import { ApiError, apiFetch, extractErrorMessage } from './apiClient'

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || ''

async function parseOrThrow<T>(response: Response, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    throw new ApiError(response.status, extractErrorMessage(body, fallback))
  }
  return body as T
}

export async function loginApi(payload: LoginPayload): Promise<TokenResponse> {
  const response = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseOrThrow<TokenResponse>(response, `登录失败（${response.status}）`)
}

export async function registerApi(payload: RegisterPayload): Promise<TokenResponse> {
  const response = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return parseOrThrow<TokenResponse>(response, `注册失败（${response.status}）`)
}

// Bare fetch without apiClient retry loop to prevent infinite recursion on refresh failure.
export async function refreshApi(refreshToken: string): Promise<TokenResponse> {
  const response = await fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
  return parseOrThrow<TokenResponse>(response, `刷新令牌失败（${response.status}）`)
}

export function fetchProfileApi(): Promise<Profile> {
  return apiFetch<Profile>('/api/profile')
}

export function updateAvatarApi(avatarUrl: string): Promise<Profile> {
  return apiFetch<Profile>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({ avatar_url: avatarUrl }),
  })
}
