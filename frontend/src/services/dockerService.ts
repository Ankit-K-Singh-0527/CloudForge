
import api from './api'

// -----------------------------------------------------------------------------
// GitHub repository types
// -----------------------------------------------------------------------------

export interface DockerRepository {
  id: number
  name: string
  full_name: string
  owner: {
    login: string
    avatar_url: string | null
  }
  description: string | null
  html_url: string
  private: boolean
  visibility: string | null
  default_branch: string
  language: string | null
  stargazers_count: number
  forks_count: number
  open_issues_count: number
  archived: boolean
  disabled: boolean
  updated_at: string | null
  pushed_at: string | null
}

export interface DockerRepositoryListResponse {
  repositories: DockerRepository[]
  page: number
  per_page: number
  count: number
}

// -----------------------------------------------------------------------------
// GitHub branch types
// -----------------------------------------------------------------------------

export interface DockerBranch {
  name: string
  protected: boolean
  commit: {
    sha: string
  }
}

export interface DockerBranchListResponse {
  branches: DockerBranch[]
  page: number
  per_page: number
  count: number
}

// -----------------------------------------------------------------------------
// Docker build configuration
// -----------------------------------------------------------------------------

export interface DockerBuildConfig {
  runtime: 'node' | 'python'
  version: string
  install_command: string
  build_command: string
  start_command: string
  port: number
}

// -----------------------------------------------------------------------------
// Docker execution types
// -----------------------------------------------------------------------------

export type DockerExecutionStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'expired'

export interface CreateDockerExecutionRequest {
  repository_full_name: string
  branch: string
  build_config: DockerBuildConfig
}

export interface DockerPublication {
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

export interface DockerExecutionResult {
  message: string
  repository: {
    name: string
    full_name: string
    url: string
    private: boolean
  }
  publication: DockerPublication
}

export interface DockerExecution {
  id: string
  repository: string
  branch: string
  commit_sha: string
  status: DockerExecutionStatus
  current_stage: string | null
  result: DockerExecutionResult | null
  error_message: string | null
  created_at: string
  started_at: string | null
  completed_at: string | null
  expires_at: string
}

export interface CreateDockerExecutionResponse {
  message: string
  execution: {
    id: string
    repository: string
    branch: string
    commit_sha: string
    status: DockerExecutionStatus
    created_at: string
    expires_at: string
  }
}

export interface GetDockerExecutionResponse {
  execution: DockerExecution
}

// -----------------------------------------------------------------------------
// Docker service
// -----------------------------------------------------------------------------

export const dockerService = {
  /**
   * Retrieve repositories accessible to the connected GitHub account.
   */
  async getRepositories(
    page = 1,
    perPage = 30,
  ): Promise<DockerRepositoryListResponse> {
    const response = await api.get<DockerRepositoryListResponse>(
      '/github/repositories',
      {
        params: {
          page,
          per_page: perPage,
          visibility: 'all',
          sort: 'updated',
          direction: 'desc',
        },
      },
    )

    return response.data
  },

  /**
   * Retrieve branches belonging to a selected repository.
   */
  async getBranches(
    owner: string,
    repository: string,
    page = 1,
    perPage = 100,
  ): Promise<DockerBranchListResponse> {
    const response = await api.get<DockerBranchListResponse>(
      `/github/repositories/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/branches`,
      {
        params: {
          page,
          per_page: perPage,
        },
      },
    )

    return response.data
  },

  /**
   * Create a Docker execution.
   *
   * The backend requires a CSRF token for this POST request.
   */
  async createExecution(
    payload: CreateDockerExecutionRequest,
    csrfToken: string,
  ): Promise<CreateDockerExecutionResponse> {
    const response = await api.post<CreateDockerExecutionResponse>(
      '/docker/executions',
      payload,
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    return response.data
  },

  /**
   * Retrieve the current status and result of an execution.
   */
  async getExecution(
    executionId: string,
  ): Promise<GetDockerExecutionResponse> {
    const response = await api.get<GetDockerExecutionResponse>(
      `/docker/executions/${encodeURIComponent(executionId)}`,
    )

    return response.data
  },
}
