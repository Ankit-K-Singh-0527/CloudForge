import api from './api'

// -----------------------------------------------------------------------------
// Render workspace and connection types
// -----------------------------------------------------------------------------

export interface RenderWorkspace {
  id: string
  name: string
  type: string | null
}

export interface RenderWorkspaceResponse {
  success: boolean
  workspaces: RenderWorkspace[]
}

export interface RenderConnectionStatus {
  success: boolean
  connected: boolean
  workspace: {
    id: string
    name: string
  } | null
  connected_at: string | null
  last_verified_at: string | null
}

export interface RenderConnectResponse {
  success: boolean
  message: string
  workspace: {
    id: string
    name: string
  }
  last_verified_at: string | null
}

// -----------------------------------------------------------------------------
// Deployment types
// -----------------------------------------------------------------------------

export type RenderServiceType = 'static_site' | 'web_service'

export type RenderRuntime =
  | 'node'
  | 'python'
  | 'ruby'
  | 'go'
  | 'elixir'
  | 'rust'

export type RenderRegion =
  | 'frankfurt'
  | 'oregon'
  | 'ohio'
  | 'singapore'
  | 'virginia'

export interface RenderDeployment {
  id: string
  service_name: string
  service_type: RenderServiceType
  repository_full_name: string
  branch_name: string
  root_directory: string | null
  service_url: string | null
  dashboard_url: string | null
  latest_deploy_id: string | null
  latest_deploy_status: string | null
  last_deployed_at: string | null
  created_at: string | null
  updated_at: string | null
}

export interface RenderDeploymentListResponse {
  success: boolean
  deployments: RenderDeployment[]
}

export interface RenderDeploymentResponse {
  success: boolean
  deployment: RenderDeployment
}

export interface RenderCreateDeploymentResponse {
  success: boolean
  message: string
  deployment: RenderDeployment
}

// -----------------------------------------------------------------------------
// Deployment creation configuration
// -----------------------------------------------------------------------------

interface BaseRenderDeploymentConfig {
  service_name: string
  repository_full_name: string
  branch: string
  root_directory?: string
  env_vars?: Record<string, string>
}

export interface RenderStaticSiteConfig
  extends BaseRenderDeploymentConfig {
  service_type: 'static_site'
  build_command: string
  publish_path: string
}

export interface RenderWebServiceConfig
  extends BaseRenderDeploymentConfig {
  service_type: 'web_service'
  runtime: RenderRuntime
  build_command: string
  start_command: string
  region: RenderRegion
}

export type CreateRenderDeploymentConfig =
  | RenderStaticSiteConfig
  | RenderWebServiceConfig

// -----------------------------------------------------------------------------
// Render API service
// -----------------------------------------------------------------------------

export const renderService = {
  /**
   * Verify a Render API key and retrieve accessible workspaces.
   * The key is not saved by this operation.
   */
  async getWorkspaces(
    apiKey: string,
    csrfToken: string,
  ): Promise<RenderWorkspaceResponse> {
    const response = await api.post<RenderWorkspaceResponse>(
      '/render/workspaces',
      {
        api_key: apiKey,
      },
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    return response.data
  },

  /**
   * Save the Render API key and selected workspace.
   */
  async connect(
    apiKey: string,
    ownerId: string,
    csrfToken: string,
  ): Promise<RenderConnectResponse> {
    const response = await api.post<RenderConnectResponse>(
      '/render/connect',
      {
        api_key: apiKey,
        owner_id: ownerId,
      },
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    return response.data
  },

  /**
   * Retrieve the current Render connection status.
   */
  async getConnectionStatus(): Promise<RenderConnectionStatus> {
    const response = await api.get<RenderConnectionStatus>(
      '/render/status',
    )

    return response.data
  },

  /**
   * Disconnect the saved Render account.
   */
  async disconnect(csrfToken: string): Promise<void> {
    await api.delete('/render/disconnect', {
      headers: {
        'X-CSRF-Token': csrfToken,
      },
    })
  },

  /**
   * Create a Render Static Site or Web Service.
   */
  async createDeployment(
    config: CreateRenderDeploymentConfig,
    csrfToken: string,
  ): Promise<RenderCreateDeploymentResponse> {
    const response = await api.post<RenderCreateDeploymentResponse>(
      '/render/deployments',
      config,
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    return response.data
  },

  /**
   * Retrieve all deployments belonging to the current user.
   */
  async getDeployments(): Promise<RenderDeploymentListResponse> {
    const response = await api.get<RenderDeploymentListResponse>(
      '/render/deployments',
    )

    return response.data
  },

  /**
   * Retrieve and refresh one deployment's status from Render.
   */
  async getDeployment(
    deploymentId: string,
  ): Promise<RenderDeploymentResponse> {
    const response = await api.get<RenderDeploymentResponse>(
      `/render/deployments/${encodeURIComponent(deploymentId)}`,
    )

    return response.data
  },

  /**
   * Trigger a new deployment for an existing Render service.
   */
  async redeploy(
    deploymentId: string,
    csrfToken: string,
    clearCache = false,
  ): Promise<RenderDeploymentResponse> {
    const response = await api.post<RenderDeploymentResponse>(
      `/render/deployments/${encodeURIComponent(deploymentId)}/redeploy`,
      {
        clear_cache: clearCache,
      },
      {
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      },
    )

    return response.data
  },
}