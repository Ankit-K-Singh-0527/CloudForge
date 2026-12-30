
import api from './api'

export interface GitHubPublishResponse {
  message: string
  repository: {
    name: string
    full_name: string
    url: string
    private: boolean
  }
  publication: {
    repository: string
    branch: string
    commit: {
      sha: string
      message: string
      url: string | null
    }
    files_published: number
    branch_url: string
  }
}

interface UploadOptions {
  folderName: string
  files: File[]
  paths: string[]
  csrfToken: string
  onProgress?: (progress: number) => void
}

export const githubPublishService = {
  async publishFolder({
    folderName,
    files,
    paths,
    csrfToken,
    onProgress,
  }: UploadOptions): Promise<GitHubPublishResponse> {
    const formData = new FormData()

    formData.append('folder_name', folderName)
    formData.append('paths', JSON.stringify(paths))

    files.forEach((file) => {
      formData.append('files', file, file.name)
    })

    const response = await api.post<GitHubPublishResponse>(
      '/github/publish',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
          'X-CSRF-Token': csrfToken,
        },
        onUploadProgress: (event) => {
          if (event.total && onProgress) {
            const progress = Math.round(
              (event.loaded / event.total) * 100,
            )

            onProgress(Math.min(progress, 100))
          }
        },
      },
    )

    return response.data
  },
}
