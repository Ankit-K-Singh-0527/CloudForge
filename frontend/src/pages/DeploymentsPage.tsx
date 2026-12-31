
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  GitBranch,
  Globe,
  LoaderCircle,
  RefreshCw,
  Rocket,
  Server,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/useAuth'

import {
  githubService,
  type GitHubConnectionStatus,
} from '@/services/githubService'

import {
  dockerService,
  type DockerBranch,
  type DockerRepository,
} from '@/services/dockerService'

import {
  renderService,
  type RenderConnectionStatus,
  type RenderDeployment,
  type RenderRegion,
  type RenderRuntime,
  type RenderServiceType,
  type CreateRenderDeploymentConfig,
} from '@/services/renderService'

interface Feedback {
  type: 'success' | 'error'
  message: string
}

const inputClassName =
  'h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

const labelClassName = 'text-sm font-medium'

const regions: { value: RenderRegion; label: string }[] = [
  { value: 'singapore', label: 'Singapore' },
  { value: 'oregon', label: 'Oregon' },
  { value: 'ohio', label: 'Ohio' },
  { value: 'virginia', label: 'Virginia' },
  { value: 'frankfurt', label: 'Frankfurt' },
]

const runtimes: { value: RenderRuntime; label: string }[] = [
  { value: 'node', label: 'Node.js' },
  { value: 'python', label: 'Python' },
  { value: 'ruby', label: 'Ruby' },
  { value: 'go', label: 'Go' },
  { value: 'elixir', label: 'Elixir' },
  { value: 'rust', label: 'Rust' },
]

function getErrorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'response' in error
  ) {
    const response = error.response

    if (
      typeof response === 'object' &&
      response !== null &&
      'data' in response
    ) {
      const data = response.data

      if (typeof data === 'object' && data !== null) {
        if ('message' in data && typeof data.message === 'string') {
          return data.message
        }

        if ('error' in data && typeof data.error === 'string') {
          return data.error
        }
      }
    }
  }

  if (error instanceof Error) return error.message

  return 'Something went wrong. Please try again.'
}

function formatDate(value: string | null): string {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Not available'

  return date.toLocaleString()
}

function FeedbackBanner({ feedback }: { feedback: Feedback }) {
  const isError = feedback.type === 'error'
  const Icon = isError ? AlertCircle : CheckCircle2

  return (
    <div
      className={`flex items-start gap-3 rounded-lg border p-4 ${
        isError
          ? 'border-destructive/30 bg-destructive/5 text-destructive'
          : 'border-emerald-500/30 bg-emerald-500/5 text-emerald-600'
      }`}
      role="status"
    >
      <Icon className="mt-0.5 size-5 shrink-0" />
      <p className="text-sm leading-6">{feedback.message}</p>
    </div>
  )
}

function getStatusClass(status: string | null): string {
  const normalized = status?.toLowerCase() ?? ''

  if (
    normalized.includes('live') ||
    normalized.includes('success')
  ) {
    return 'bg-emerald-500/10 text-emerald-600'
  }

  if (
    normalized.includes('fail') ||
    normalized.includes('cancel')
  ) {
    return 'bg-destructive/10 text-destructive'
  }

  if (
    normalized.includes('build') ||
    normalized.includes('progress') ||
    normalized.includes('pending') ||
    normalized.includes('queued')
  ) {
    return 'bg-amber-500/10 text-amber-600'
  }

  return 'bg-muted text-muted-foreground'
}

function DeploymentCard({
  deployment,
  onRefresh,
  onRedeploy,
  refreshing,
  redeploying,
}: {
  deployment: RenderDeployment
  onRefresh: (id: string) => void
  onRedeploy: (id: string) => void
  refreshing: boolean
  redeploying: boolean
}) {
  const isStaticSite = deployment.service_type === 'static_site'

  return (
    <article className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {isStaticSite ? (
              <Globe className="size-5" />
            ) : (
              <Server className="size-5" />
            )}
          </div>

          <div className="min-w-0">
            <h3 className="break-all font-semibold">
              {deployment.service_name}
            </h3>

            <p className="mt-1 break-all text-sm text-muted-foreground">
              {deployment.repository_full_name}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-md bg-muted px-2 py-1">
                {isStaticSite ? 'Static Site' : 'Web Service'}
              </span>

              <span className="flex items-center gap-1">
                <GitBranch className="size-3" />
                {deployment.branch_name}
              </span>
            </div>
          </div>
        </div>

        <span
          className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-medium ${getStatusClass(
            deployment.latest_deploy_status,
          )}`}
        >
          {deployment.latest_deploy_status ?? 'Status unavailable'}
        </span>
      </div>

      <div className="mt-5 grid gap-4 rounded-lg border border-border bg-muted/20 p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">Last deployment</p>
          <p className="mt-1 text-sm font-medium">
            {formatDate(deployment.last_deployed_at)}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Created</p>
          <p className="mt-1 text-sm font-medium">
            {formatDate(deployment.created_at)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {deployment.service_url && (
          <a
            href={deployment.service_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Globe className="size-4" />
            Visit service
            <ExternalLink className="size-3" />
          </a>
        )}

        {deployment.dashboard_url && (
          <a
            href={deployment.dashboard_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted"
          >
            Render dashboard
            <ExternalLink className="size-3" />
          </a>
        )}

        <Button
          size="sm"
          variant="outline"
          disabled={refreshing || redeploying}
          onClick={() => onRefresh(deployment.id)}
        >
          {refreshing ? (
            <LoaderCircle className="mr-2 size-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 size-4" />
          )}
          Refresh status
        </Button>

        <Button
          size="sm"
          variant="outline"
          disabled={refreshing || redeploying}
          onClick={() => onRedeploy(deployment.id)}
        >
          {redeploying ? (
            <LoaderCircle className="mr-2 size-4 animate-spin" />
          ) : (
            <Rocket className="mr-2 size-4" />
          )}
          Redeploy
        </Button>
      </div>
    </article>
  )
}

export default function DeploymentsPage() {
  const { csrfToken } = useAuth()

  const [githubConnection, setGithubConnection] =
    useState<GitHubConnectionStatus | null>(null)

  const [renderConnection, setRenderConnection] =
    useState<RenderConnectionStatus | null>(null)

  const [repositories, setRepositories] = useState<DockerRepository[]>([])
  const [branches, setBranches] = useState<DockerBranch[]>([])
  const [deployments, setDeployments] = useState<RenderDeployment[]>([])

  const [selectedRepository, setSelectedRepository] = useState('')
  const [selectedBranch, setSelectedBranch] = useState('')

  const [serviceType, setServiceType] =
    useState<RenderServiceType>('static_site')

  const [serviceName, setServiceName] = useState('')
  const [rootDirectory, setRootDirectory] = useState('')

  const [buildCommand, setBuildCommand] = useState('npm run build')
  const [publishPath, setPublishPath] = useState('dist')

  const [runtime, setRuntime] = useState<RenderRuntime>('node')
  const [startCommand, setStartCommand] = useState('npm run start')
  const [region, setRegion] = useState<RenderRegion>('singapore')

  const [environmentText, setEnvironmentText] = useState('')

  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingRepositories, setIsLoadingRepositories] = useState(false)
  const [isLoadingBranches, setIsLoadingBranches] = useState(false)
  const [isCreating, setIsCreating] = useState(false)

  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const [redeployingId, setRedeployingId] = useState<string | null>(null)

  const [feedback, setFeedback] = useState<Feedback | null>(null)

  async function loadDeployments() {
    const response = await renderService.getDeployments()
    setDeployments(response.deployments ?? [])
  }

  async function loadRepositories() {
    setIsLoadingRepositories(true)

    try {
      const response = await dockerService.getRepositories()
      const available = response.repositories ?? []

      setRepositories(available)

      setSelectedRepository((current) => {
        if (available.some((item) => item.full_name === current)) {
          return current
        }

        return available[0]?.full_name ?? ''
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: `Unable to load GitHub repositories: ${getErrorMessage(error)}`,
      })
    } finally {
      setIsLoadingRepositories(false)
    }
  }

  // Load both integrations and existing deployments.
  useEffect(() => {
    let active = true

    async function initialise() {
      try {
        const [github, render, deploymentResponse] = await Promise.all([
          githubService.getConnectionStatus(),
          renderService.getConnectionStatus(),
          renderService.getDeployments(),
        ])

        if (!active) return

        setGithubConnection(github)
        setRenderConnection(render)
        setDeployments(deploymentResponse.deployments ?? [])

        if (github.connected) {
          await loadRepositories()
        }
      } catch (error) {
        if (active) {
          setFeedback({
            type: 'error',
            message: getErrorMessage(error),
          })
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    void initialise()

    return () => {
      active = false
    }
  }, [])

  // Load branches when the selected repository changes.
  useEffect(() => {
    if (!selectedRepository) return

    let active = true

    async function initialiseBranches() {
      setIsLoadingBranches(true)

      try {
        const [owner, repository] = selectedRepository.split('/')

        if (!owner || !repository) {
          throw new Error('Invalid repository selection.')
        }

        const response = await dockerService.getBranches(
          owner,
          repository,
        )

        if (!active) return

        const available = response.branches ?? []
        setBranches(available)

        const defaultBranch = repositories.find(
          (item) => item.full_name === selectedRepository,
        )?.default_branch

        const preferred = available.find(
          (item) => item.name === defaultBranch,
        )

        setSelectedBranch(
          preferred?.name ?? available[0]?.name ?? '',
        )
      } catch (error) {
        if (active) {
          setFeedback({
            type: 'error',
            message: `Unable to load repository branches: ${getErrorMessage(error)}`,
          })
        }
      } finally {
        if (active) {
          setIsLoadingBranches(false)
        }
      }
    }

    void initialiseBranches()

    return () => {
      active = false
    }
  }, [selectedRepository, repositories])

  function handleRepositoryChange(value: string) {
    setSelectedRepository(value)
    setBranches([])
    setSelectedBranch('')
    setFeedback(null)

    const repositoryName = value.split('/')[1] ?? ''

    setServiceName(
      repositoryName
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 63),
    )
  }

  function parseEnvironmentVariables(): Record<string, string> {
    const result: Record<string, string> = {}

    for (const line of environmentText.split('\n')) {
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('#')) continue

      const separator = trimmed.indexOf('=')

      if (separator <= 0) {
        throw new Error(
          `Invalid environment variable line: "${trimmed}". Use KEY=value.`,
        )
      }

      const key = trimmed.slice(0, separator).trim()
      const value = trimmed.slice(separator + 1)

      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        throw new Error(`Invalid environment variable name: ${key}`)
      }

      result[key] = value
    }

    return result
  }

  async function handleCreateDeployment() {
    setFeedback(null)

    if (!githubConnection?.connected) {
      setFeedback({
        type: 'error',
        message: 'Connect your GitHub account before creating a deployment.',
      })
      return
    }

    if (!renderConnection?.connected) {
      setFeedback({
        type: 'error',
        message: 'Connect your Render account from Settings first.',
      })
      return
    }

    if (!csrfToken) {
      setFeedback({
        type: 'error',
        message: 'Your security session is unavailable. Please refresh the page.',
      })
      return
    }

    if (!selectedRepository || !selectedBranch) {
      setFeedback({
        type: 'error',
        message: 'Select a GitHub repository and branch.',
      })
      return
    }

    if (!serviceName.trim()) {
      setFeedback({
        type: 'error',
        message: 'Enter a service name.',
      })
      return
    }

    if (!buildCommand.trim()) {
      setFeedback({
        type: 'error',
        message: 'Enter a build command.',
      })
      return
    }

    if (serviceType === 'static_site' && !publishPath.trim()) {
      setFeedback({
        type: 'error',
        message: 'Enter the static site publish directory.',
      })
      return
    }

    if (serviceType === 'web_service' && !startCommand.trim()) {
      setFeedback({
        type: 'error',
        message: 'Enter a start command for your web service.',
      })
      return
    }

    let envVars: Record<string, string>

    try {
      envVars = parseEnvironmentVariables()
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
      return
    }

    const common = {
      service_name: serviceName.trim(),
      repository_full_name: selectedRepository,
      branch: selectedBranch,
      ...(rootDirectory.trim()
        ? { root_directory: rootDirectory.trim() }
        : {}),
      ...(Object.keys(envVars).length > 0
        ? { env_vars: envVars }
        : {}),
    }

    let config: CreateRenderDeploymentConfig

    if (serviceType === 'static_site') {
      config = {
        ...common,
        service_type: 'static_site',
        build_command: buildCommand.trim(),
        publish_path: publishPath.trim(),
      }
    } else {
      config = {
        ...common,
        service_type: 'web_service',
        runtime,
        build_command: buildCommand.trim(),
        start_command: startCommand.trim(),
        region,
      }
    }

    setIsCreating(true)

    try {
      const response = await renderService.createDeployment(
        config,
        csrfToken,
      )

      setFeedback({
        type: 'success',
        message:
          response.message ??
          'Render deployment request submitted successfully.',
      })

      await loadDeployments()
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsCreating(false)
    }
  }

  async function handleRefreshDeployment(id: string) {
    setRefreshingId(id)
    setFeedback(null)

    try {
      const response = await renderService.getDeployment(id)

      setDeployments((current) =>
        current.map((item) =>
          item.id === id ? response.deployment : item,
        ),
      )
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setRefreshingId(null)
    }
  }

  async function handleRedeploy(id: string) {
    if (!csrfToken) {
      setFeedback({
        type: 'error',
        message: 'Your security session is unavailable. Please refresh the page.',
      })
      return
    }

    const confirmed = window.confirm(
      'Start a new deployment using the latest commit from the configured branch?',
    )

    if (!confirmed) return

    setRedeployingId(id)
    setFeedback(null)

    try {
      const response = await renderService.redeploy(id, csrfToken)

      setDeployments((current) =>
        current.map((item) =>
          item.id === id ? response.deployment : item,
        ),
      )

      setFeedback({
        type: 'success',
        message: 'Redeployment request submitted to Render.',
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setRedeployingId(null)
    }
  }

  const githubConnected = githubConnection?.connected === true
  const renderConnected = renderConnection?.connected === true

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-8">
      {/* Page heading */}
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Cloud deployment
            </p>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Deployments
          </h1>

          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Deploy your GitHub projects to Render and manage your
            deployed services from one workspace.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
            <GitBranch className="size-4" />
            <span className="text-sm font-medium">GitHub</span>
            <span
              className={`size-2 rounded-full ${
                isLoading
                  ? 'bg-muted-foreground'
                  : githubConnected
                    ? 'bg-emerald-500'
                    : 'bg-destructive'
              }`}
            />
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
            <Cloud className="size-4" />
            <span className="text-sm font-medium">Render</span>
            <span
              className={`size-2 rounded-full ${
                isLoading
                  ? 'bg-muted-foreground'
                  : renderConnected
                    ? 'bg-emerald-500'
                    : 'bg-destructive'
              }`}
            />
          </div>
        </div>
      </section>

      {feedback && <FeedbackBanner feedback={feedback} />}

      {/* Connection requirements */}
      {!isLoading && (!githubConnected || !renderConnected) && (
        <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
          <h2 className="font-semibold">Integration setup required</h2>

          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Both integrations must be connected before you can create
            a deployment.
          </p>

          <div className="mt-4 flex flex-wrap gap-3">
            {!githubConnected && (
              <a
                href="/settings"
                className="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted"
              >
                Connect GitHub
              </a>
            )}

            {!renderConnected && (
              <a
                href="/settings"
                className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Connect Render
              </a>
            )}
          </div>
        </section>
      )}

      {/* Deployment creation */}
      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3 border-b border-border p-5 sm:p-6">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Rocket className="size-5" />
          </div>

          <div>
            <h2 className="font-semibold">Create a deployment</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Configure a Render Static Site or Web Service.
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" />
            Loading deployment workspace...
          </div>
        ) : !githubConnected || !renderConnected ? (
          <div className="p-6 text-sm text-muted-foreground">
            Connect GitHub and Render from Settings to enable deployment creation.
          </div>
        ) : (
          <div className="space-y-6 p-5 sm:p-6">
            {/* Deployment type */}
            <div className="space-y-2">
              <label htmlFor="service-type" className={labelClassName}>
                Deployment type
              </label>

              <select
                id="service-type"
                className={inputClassName}
                value={serviceType}
                onChange={(event) => {
                  const nextType = event.target.value as RenderServiceType
                  setServiceType(nextType)

                  if (nextType === 'static_site') {
                    setBuildCommand('npm run build')
                  } else {
                    setBuildCommand('npm install')
                  }
                }}
                disabled={isCreating}
              >
                <option value="static_site">Frontend — Static Site</option>
                <option value="web_service">Backend — Web Service</option>
              </select>

              <p className="text-xs text-muted-foreground">
                Static Sites are suitable for built frontend applications.
                Web Services are suitable for backend servers and APIs.
              </p>
            </div>

            {/* Repository and branch */}
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="repository" className={labelClassName}>
                  GitHub repository
                </label>

                <select
                  id="repository"
                  className={inputClassName}
                  value={selectedRepository}
                  onChange={(event) =>
                    handleRepositoryChange(event.target.value)
                  }
                  disabled={isLoadingRepositories || isCreating}
                >
                  <option value="">
                    {isLoadingRepositories
                      ? 'Loading repositories...'
                      : 'Select repository'}
                  </option>

                  {repositories.map((repository) => (
                    <option
                      key={repository.id}
                      value={repository.full_name}
                    >
                      {repository.full_name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => void loadRepositories()}
                  disabled={isLoadingRepositories || isCreating}
                  className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  <RefreshCw
                    className={`size-3 ${
                      isLoadingRepositories ? 'animate-spin' : ''
                    }`}
                  />
                  Refresh repositories
                </button>
              </div>

              <div className="space-y-2">
                <label htmlFor="branch" className={labelClassName}>
                  Source branch
                </label>

                <select
                  id="branch"
                  className={inputClassName}
                  value={selectedBranch}
                  onChange={(event) =>
                    setSelectedBranch(event.target.value)
                  }
                  disabled={
                    !selectedRepository ||
                    isLoadingBranches ||
                    isCreating
                  }
                >
                  <option value="">
                    {isLoadingBranches
                      ? 'Loading branches...'
                      : 'Select branch'}
                  </option>

                  {branches.map((branch) => (
                    <option key={branch.name} value={branch.name}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Service details */}
            <div className="grid gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="service-name" className={labelClassName}>
                  Render service name
                </label>

                <input
                  id="service-name"
                  className={inputClassName}
                  value={serviceName}
                  onChange={(event) => setServiceName(event.target.value)}
                  placeholder="my-frontend"
                  maxLength={63}
                  disabled={isCreating}
                />

                <p className="text-xs text-muted-foreground">
                  Use lowercase letters, numbers and hyphens.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="root-directory" className={labelClassName}>
                  Root directory (optional)
                </label>

                <input
                  id="root-directory"
                  className={inputClassName}
                  value={rootDirectory}
                  onChange={(event) => setRootDirectory(event.target.value)}
                  placeholder="frontend"
                  disabled={isCreating}
                />

                <p className="text-xs text-muted-foreground">
                  Leave empty when the application is in the repository root.
                </p>
              </div>
            </div>

            {/* Build settings */}
            <div className="rounded-xl border border-border bg-muted/20 p-5">
              <h3 className="font-semibold">Build configuration</h3>

              <div className="mt-4 grid gap-5 md:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="build-command" className={labelClassName}>
                    Build command
                  </label>

                  <input
                    id="build-command"
                    className={inputClassName}
                    value={buildCommand}
                    onChange={(event) => setBuildCommand(event.target.value)}
                    placeholder="npm run build"
                    disabled={isCreating}
                  />
                </div>

                {serviceType === 'static_site' ? (
                  <div className="space-y-2">
                    <label htmlFor="publish-path" className={labelClassName}>
                      Publish directory
                    </label>

                    <input
                      id="publish-path"
                      className={inputClassName}
                      value={publishPath}
                      onChange={(event) => setPublishPath(event.target.value)}
                      placeholder="dist"
                      disabled={isCreating}
                    />
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <label htmlFor="runtime" className={labelClassName}>
                        Runtime
                      </label>

                      <select
                        id="runtime"
                        className={inputClassName}
                        value={runtime}
                        onChange={(event) =>
                          setRuntime(event.target.value as RenderRuntime)
                        }
                        disabled={isCreating}
                      >
                        {runtimes.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="start-command" className={labelClassName}>
                        Start command
                      </label>

                      <input
                        id="start-command"
                        className={inputClassName}
                        value={startCommand}
                        onChange={(event) => setStartCommand(event.target.value)}
                        placeholder="npm run start"
                        disabled={isCreating}
                      />
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="region" className={labelClassName}>
                        Deployment region
                      </label>

                      <select
                        id="region"
                        className={inputClassName}
                        value={region}
                        onChange={(event) =>
                          setRegion(event.target.value as RenderRegion)
                        }
                        disabled={isCreating}
                      >
                        {regions.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Environment variables */}
            <div className="space-y-2">
              <label htmlFor="environment-variables" className={labelClassName}>
                Environment variables (optional)
              </label>

              <textarea
                id="environment-variables"
                className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                value={environmentText}
                onChange={(event) => setEnvironmentText(event.target.value)}
                placeholder={'NODE_ENV=production\nAPI_URL=https://api.example.com'}
                disabled={isCreating}
              />

              <p className="text-xs text-muted-foreground">
                Enter one KEY=value pair per line. Lines beginning with #
                are ignored. Do not put secrets in screenshots or share them.
              </p>
            </div>

            <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-xl text-xs leading-5 text-muted-foreground">
                Render must also have permission to access the selected
                repository through its own Git provider settings.
              </p>

              <Button
                onClick={() => void handleCreateDeployment()}
                disabled={
                  isCreating ||
                  !selectedRepository ||
                  !selectedBranch ||
                  !serviceName.trim()
                }
              >
                {isCreating ? (
                  <LoaderCircle className="mr-2 size-4 animate-spin" />
                ) : (
                  <Rocket className="mr-2 size-4" />
                )}
                Create deployment
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Existing deployments */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">
              Your deployments
            </h2>

            <p className="mt-1 text-sm text-muted-foreground">
              Render services created through CloudForge.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={isLoading}
            onClick={() => {
              void loadDeployments().catch((error: unknown) => {
                setFeedback({
                  type: 'error',
                  message: getErrorMessage(error),
                })
              })
            }}
          >
            <RefreshCw
              className={`mr-2 size-4 ${isLoading ? 'animate-spin' : ''}`}
            />
            Refresh list
          </Button>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" />
            Loading deployments...
          </div>
        ) : deployments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card px-5 py-12 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-muted">
              <Cloud className="size-6 text-muted-foreground" />
            </div>

            <h3 className="mt-4 font-semibold">No deployments yet</h3>

            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Once you create your first Render service, it will appear here
              with its deployment status and public URL.
            </p>
          </div>
        ) : (
          <div className="grid gap-4">
            {deployments.map((deployment) => (
              <DeploymentCard
                key={deployment.id}
                deployment={deployment}
                onRefresh={(id) => void handleRefreshDeployment(id)}
                onRedeploy={(id) => void handleRedeploy(id)}
                refreshing={refreshingId === deployment.id}
                redeploying={redeployingId === deployment.id}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
