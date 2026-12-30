import api from './api'
import type { GitHubPublishResponse } from './githubPublishService'

interface LatestPublicationResponse {
  publication: GitHubPublishResponse | null
}

export const githubPublicationService = {
  async getLatestPublication(): Promise<GitHubPublishResponse | null> {
    const response = await api.get<LatestPublicationResponse>(
      '/github/publications/latest',
    )

    return response.data.publication
  },
}