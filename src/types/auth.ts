export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
}

export interface Profile {
  username: string
  avatar_url: string
  streak_days: number
  level: number
}

export interface LoginPayload {
  username: string
  password: string
}

export interface RegisterPayload {
  username: string
  password: string
}
