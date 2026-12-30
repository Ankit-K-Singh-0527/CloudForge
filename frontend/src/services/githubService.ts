
import api from './api'

export interface GitHubAccount {
  id: number
  login: string
  avatar_url: string | null
  granted_scopes: string | null
  connected_at: string | null
  last_verified_at: string | null
  access_token_expires_at: string | null
}

export interface GitHubConnectionStatus {
  connected: boolean
  github_account: GitHubAccount | null
}

interface GitHubDisconnectResponse {
  message: string
  connected: boolean
}

export const githubService = {
  async getConnectionStatus(): Promise<GitHubConnectionStatus> {
    const response = await api.get<GitHubConnectionStatus>(
      '/github/status',
    )

    return response.data
  },

  getConnectUrl(): string {
    const apiBaseUrl = api.defaults.baseURL || '/api/v1'

    return `${apiBaseUrl.replace(/\/$/, '')}/github/connect`
  },

  async disconnect(csrfToken: string): Promise<GitHubDisconnectResponse> {
    const response = await api.delete<GitHubDisconnectResponse>(
      '/github/disconnect',
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    return response.data
  },
}
