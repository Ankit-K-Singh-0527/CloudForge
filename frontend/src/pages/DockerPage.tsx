
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Container,
  GitBranch,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Settings2,
  Code2,
  Play,
} from 'lucide-react'
import { Link } from 'react-router'

import {
  githubService,
  type GitHubConnectionStatus,
} from '@/services/githubService'

import {
  dockerService,
  type DockerBranch,
  type DockerBuildConfig,
  type DockerRepository,
  type DockerExecution,
} from '@/services/dockerService'

import { useAuth } from '@/context/useAuth'

interface Feedback {
  type: 'error' | 'success'
  message: string
}

const NODE_DEFAULTS: DockerBuildConfig = {
  runtime: 'node',
  version: '22',
  install_command: 'npm install',
  build_command: 'npm run build',
  start_command: 'npm run start',
  port: 3000,
}

const PYTHON_DEFAULTS: DockerBuildConfig = {
  runtime: 'python',
  version: '3.12',
  install_command: 'pip install -r requirements.txt',
  build_command: '',
  start_command: 'python app.py',
  port: 8000,
}

const EXECUTION_STAGES: Record<string, string> = {
  repository_retrieval: 'Retrieving repository',
  dockerfile_generation: 'Generating Dockerfile',
  image_build: 'Building Docker image',
  container_execution: 'Executing container',
  output_collection: 'Collecting execution output',
  github_publication: 'Publishing output to GitHub',
}

const inputClassName =
  'h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

const labelClassName = 'text-sm font-medium'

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

      if (
        typeof data === 'object' &&
        data !== null &&
        'message' in data &&
        typeof data.message === 'string'
      ) {
        return data.message
      }

      if (
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
      ) {
        return data.error
      }
    }
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'Something went wrong. Please try again.'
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
      role="alert"
    >
      <Icon className="mt-0.5 size-5 shrink-0" />

      <p className="text-sm leading-6">{feedback.message}</p>
    </div>
  )
}

export default function DockerPage() {
  const [connection, setConnection] =
    useState<GitHubConnectionStatus | null>(null)

  const [repositories, setRepositories] = useState<DockerRepository[]>([])
  const [branches, setBranches] = useState<DockerBranch[]>([])

  const [selectedRepository, setSelectedRepository] = useState('')
  const [selectedBranch, setSelectedBranch] = useState('')

  const [isLoadingConnection, setIsLoadingConnection] = useState(true)
  const [isLoadingRepositories, setIsLoadingRepositories] = useState(false)
  const [isLoadingBranches, setIsLoadingBranches] = useState(false)

  const [feedback, setFeedback] = useState<Feedback | null>(null)

  const { csrfToken } = useAuth()

const [isCreatingExecution, setIsCreatingExecution] = useState(false)

const [executionId, setExecutionId] = useState<string | null>(null)

const [execution, setExecution] = useState<DockerExecution | null>(null)

const [pollingError, setPollingError] = useState<string | null>(null)

  // Docker build configuration
  const [buildConfig, setBuildConfig] =
    useState<DockerBuildConfig>(NODE_DEFAULTS)

  const loadRepositories = async () => {
    setIsLoadingRepositories(true)
    setFeedback(null)

    try {
      const response = await dockerService.getRepositories()

      const availableRepositories = response.repositories ?? []

      setRepositories(availableRepositories)

      setSelectedRepository((currentRepository) => {
        const currentStillExists = availableRepositories.some(
          (repository) => repository.full_name === currentRepository,
        )

        if (currentStillExists) {
          return currentRepository
        }

        return availableRepositories[0]?.full_name ?? ''
      })

      if (availableRepositories.length === 0) {
        setFeedback({
          type: 'success',
          message: 'No repositories were found for this GitHub account.',
        })
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsLoadingRepositories(false)
    }
  }

  // Load GitHub connection status and repositories on page entry.
  useEffect(() => {
    let active = true

    const initialisePage = async () => {
      setIsLoadingConnection(true)

      try {
        const status = await githubService.getConnectionStatus()

        if (!active) return

        setConnection(status)

        if (status.connected) {
          await loadRepositories()
        }
      } catch (error) {
        if (!active) return

        setFeedback({
          type: 'error',
          message: getErrorMessage(error),
        })
      } finally {
        if (active) {
          setIsLoadingConnection(false)
        }
      }
    }

    void initialisePage()

    return () => {
      active = false
    }
  }, [])

  // Fetch branches whenever the selected repository changes.
  useEffect(() => {
    if (!selectedRepository) return

    let active = true

    const loadBranches = async () => {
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

        const availableBranches = response.branches ?? []

        setBranches(availableBranches)

        const defaultBranch = repositories.find(
          (item) => item.full_name === selectedRepository,
        )?.default_branch

        const preferredBranch = availableBranches.find(
          (branch) => branch.name === defaultBranch,
        )

        setSelectedBranch(
          preferredBranch?.name ?? availableBranches[0]?.name ?? '',
        )
      } catch (error) {
        if (!active) return

        setBranches([])
        setSelectedBranch('')

        setFeedback({
          type: 'error',
          message: `Unable to load branches: ${getErrorMessage(error)}`,
        })
      } finally {
        if (active) {
          setIsLoadingBranches(false)
        }
      }
    }

    void loadBranches()

    return () => {
      active = false
    }
  }, [selectedRepository, repositories])


  // Poll the backend for the latest execution status.
  useEffect(() => {
    if (!executionId) return

    let active = true
    let timeoutId: ReturnType<typeof setTimeout> | undefined

    const pollExecution = async () => {
      try {
        const response = await dockerService.getExecution(executionId)

        if (!active) return

        const latestExecution = response.execution

        setExecution(latestExecution)
        setPollingError(null)

        const isFinished =
          latestExecution.status === 'succeeded' ||
          latestExecution.status === 'failed' ||
          latestExecution.status === 'expired'

        if (isFinished) return

        timeoutId = setTimeout(() => {
          void pollExecution()
        }, 3000)
      } catch (error) {
        if (!active) return

        setPollingError(getErrorMessage(error))

        timeoutId = setTimeout(() => {
          void pollExecution()
        }, 5000)
      }
    }

    void pollExecution()

    return () => {
      active = false

      if (timeoutId) {
        clearTimeout(timeoutId)
      }
    }
  }, [executionId])

  const handleRepositoryChange = (repositoryFullName: string) => {
    setBranches([])
    setSelectedBranch('')
    setFeedback(null)
    setSelectedRepository(repositoryFullName)
  }

  const handleRefresh = async () => {
    if (!connection?.connected) return

    await loadRepositories()
  }

  const handleRuntimeChange = (runtime: 'node' | 'python') => {
    setBuildConfig(
      runtime === 'node' ? NODE_DEFAULTS : PYTHON_DEFAULTS,
    )
  }

  const updateBuildConfig = <K extends keyof DockerBuildConfig>(
    key: K,
    value: DockerBuildConfig[K],
  ) => {
    setBuildConfig((current) => ({
      ...current,
      [key]: value,
    }))
  }

    const handleCreateExecution = async () => {
    setFeedback(null)

    // Clear any previous execution before starting a new one.
    setExecutionId(null)
    setExecution(null)
    setPollingError(null)

    if (!connection?.connected) {
      setFeedback({
        type: 'error',
        message: 'Connect your GitHub account before starting an execution.',
      })
      return
    }

    if (!selectedRepository || !selectedBranch) {
      setFeedback({
        type: 'error',
        message: 'Select a GitHub repository and source branch first.',
      })
      return
    }

    if (!csrfToken) {
      setFeedback({
        type: 'error',
        message: 'Your security session is unavailable. Please refresh your session and try again.',
      })
      return
    }

    if (
      !buildConfig.install_command.trim() ||
      !buildConfig.start_command.trim() ||
      !buildConfig.version.trim() ||
      !Number.isInteger(buildConfig.port) ||
      buildConfig.port < 1 ||
      buildConfig.port > 65535
    ) {
      setFeedback({
        type: 'error',
        message: 'Check your runtime version, installation command, start command and application port.',
      })
      return
    }

    setIsCreatingExecution(true)

    try {
      const response = await dockerService.createExecution(
        {
          repository_full_name: selectedRepository,
          branch: selectedBranch,
          build_config: buildConfig,
        },
        csrfToken,
      )

      // Store the ID so the polling effect can retrieve its status.
      setExecutionId(response.execution.id)

      setFeedback({
        type: 'success',
        message:
          response.message ||
          'Docker execution request created successfully.',
      })
    } catch (error) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsCreatingExecution(false)
    }
  }

  const selectedRepositoryDetails = repositories.find(
    (repository) => repository.full_name === selectedRepository,
  )

  const isPageLoading = isLoadingConnection

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-8">
      {/* Page heading */}
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />

            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Container workflow
            </p>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Docker
          </h1>

          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Generate, build and execute Docker configurations from your
            GitHub projects, then automatically publish the output.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
          {isPageLoading ? (
            <LoaderCircle className="size-4 animate-spin text-muted-foreground" />
          ) : (
            <GitBranch className="size-4" />
          )}

          <span className="text-sm font-medium">GitHub integration</span>

          {!isPageLoading && (
            <span
              className={`size-2 rounded-full ${
                connection?.connected
                  ? 'bg-emerald-500'
                  : 'bg-destructive'
              }`}
            />
          )}
        </div>
      </section>

      {/* Workflow overview */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: 'Source repository',
            description: 'Choose a GitHub project',
            icon: GitBranch,
          },
          {
            title: 'Docker configuration',
            description: 'Configure runtime and commands',
            icon: Container,
          },
          {
            title: 'Build execution',
            description: 'Generate and test the image',
            icon: Terminal,
          },
          {
            title: 'GitHub publication',
            description: 'Automatically publish output',
            icon: GitBranch,
          },
        ].map(({ title, description, icon: Icon }) => (
          <div
            key={title}
            className="rounded-xl border border-border bg-card p-4"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <Icon className="size-5" />
              </div>

              <div>
                <p className="text-sm font-medium">{title}</p>

                <p className="mt-1 text-xs text-muted-foreground">
                  {description}
                </p>
              </div>
            </div>
          </div>
        ))}
      </section>

      {/* Feedback */}
      {feedback && <FeedbackBanner feedback={feedback} />}

      {/* Main workspace */}
      <section className="rounded-xl border border-border bg-card">
        <div className="flex flex-col justify-between gap-4 border-b border-border p-5 sm:flex-row sm:items-center sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Box className="size-5" />
            </div>

            <div>
              <h2 className="font-semibold">
                Docker execution workspace
              </h2>

              <p className="mt-1 text-sm text-muted-foreground">
                Select a GitHub project and configure its Docker build.
              </p>
            </div>
          </div>

          {connection?.connected && (
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isLoadingRepositories}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border px-3 text-sm font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`size-4 ${
                  isLoadingRepositories ? 'animate-spin' : ''
                }`}
              />

              Refresh repositories
            </button>
          )}
        </div>

        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
          {/* Repository selection */}
          <div className="rounded-xl border border-border bg-muted/20 p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <GitBranch className="size-6 text-primary" />

              <h3 className="font-semibold">Source repository</h3>
            </div>

            {isPageLoading ? (
              <div className="mt-6 flex items-center gap-3 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                Checking GitHub connection...
              </div>
            ) : !connection?.connected ? (
              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
                  <LockKeyhole className="mt-0.5 size-5 shrink-0 text-amber-600" />

                  <div>
                    <p className="text-sm font-medium">
                      GitHub is not connected
                    </p>

                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      Connect your GitHub account to access your
                      repositories and branches.
                    </p>
                  </div>
                </div>

                <Link
                  to="/settings"
                  className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
                >
                  Open GitHub settings
                </Link>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                <div className="space-y-2">
                  <label
                    htmlFor="docker-repository"
                    className={labelClassName}
                  >
                    GitHub repository
                  </label>

                  <select
                    id="docker-repository"
                    value={selectedRepository}
                    onChange={(event) =>
                      handleRepositoryChange(event.target.value)
                    }
                    disabled={
                      isLoadingRepositories || repositories.length === 0
                    }
                    className={inputClassName}
                  >
                    {repositories.length === 0 && (
                      <option value="">
                        {isLoadingRepositories
                          ? 'Loading repositories...'
                          : 'No repositories available'}
                      </option>
                    )}

                    {repositories.map((repository) => (
                      <option
                        key={repository.id}
                        value={repository.full_name}
                      >
                        {repository.full_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="docker-branch"
                    className={labelClassName}
                  >
                    Source branch
                  </label>

                  <select
                    id="docker-branch"
                    value={selectedBranch}
                    onChange={(event) =>
                      setSelectedBranch(event.target.value)
                    }
                    disabled={
                      isLoadingBranches ||
                      !selectedRepository ||
                      branches.length === 0
                    }
                    className={inputClassName}
                  >
                    {branches.length === 0 && (
                      <option value="">
                        {isLoadingBranches
                          ? 'Loading branches...'
                          : 'No branches available'}
                      </option>
                    )}

                    {branches.map((branch) => (
                      <option key={branch.name} value={branch.name}>
                        {branch.name}
                        {branch.protected ? ' (protected)' : ''}
                      </option>
                    ))}
                  </select>

                  {isLoadingBranches && (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <LoaderCircle className="size-3 animate-spin" />
                      Fetching repository branches...
                    </p>
                  )}
                </div>

                {selectedRepositoryDetails && (
                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {selectedRepositoryDetails.full_name}
                        </p>

                        <p className="mt-1 text-xs text-muted-foreground">
                          {selectedRepositoryDetails.language ??
                            'Language not specified'}
                          {' · '}
                          {selectedRepositoryDetails.private
                            ? 'Private repository'
                            : 'Public repository'}
                        </p>
                      </div>

                      {selectedRepositoryDetails.private && (
                        <LockKeyhole className="size-4 shrink-0 text-muted-foreground" />
                      )}
                    </div>

                    {selectedRepositoryDetails.description && (
                      <p className="mt-3 text-xs leading-5 text-muted-foreground">
                        {selectedRepositoryDetails.description}
                      </p>
                    )}
                  </div>
                )}

                {selectedBranch && (
                  <div className="flex items-center gap-2 text-xs text-emerald-600">
                    <CheckCircle2 className="size-4" />
                    Repository and branch selected
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Execution pipeline */}
          <div className="rounded-xl border border-border bg-muted/20 p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <Layers3 className="size-6 text-primary" />

              <h3 className="font-semibold">Execution pipeline</h3>
            </div>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              CloudForge will process the selected source through these
              stages when an execution is started.
            </p>

            <div className="mt-5 space-y-4">
              {[
                'Retrieve repository snapshot',
                'Generate Dockerfile',
                'Build Docker image',
                'Execute container',
                'Collect generated output',
                'Publish output to GitHub',
              ].map((stage, index) => (
                <div key={stage} className="flex items-center gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                    {index + 1}
                  </span>

                  <span className="text-sm text-muted-foreground">
                    {stage}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Docker configuration */}
        <div className="border-t border-border p-5 sm:p-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Settings2 className="size-5" />
            </div>

            <div>
              <h3 className="font-semibold">Docker build configuration</h3>

              <p className="mt-1 text-sm text-muted-foreground">
                Define the runtime and commands CloudForge should use
                to build and start your application.
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Runtime */}
            <div className="space-y-2">
              <label
                htmlFor="docker-runtime"
                className={labelClassName}
              >
                Application runtime
              </label>

              <select
                id="docker-runtime"
                value={buildConfig.runtime}
                onChange={(event) =>
                  handleRuntimeChange(
                    event.target.value as 'node' | 'python',
                  )
                }
                className={inputClassName}
              >
                <option value="node">Node.js</option>
                <option value="python">Python</option>
              </select>

              <p className="text-xs text-muted-foreground">
                Select the technology used by your application.
              </p>
            </div>

            {/* Version */}
            <div className="space-y-2">
              <label
                htmlFor="docker-version"
                className={labelClassName}
              >
                Runtime version
              </label>

              <select
                id="docker-version"
                value={buildConfig.version}
                onChange={(event) =>
                  updateBuildConfig('version', event.target.value)
                }
                className={inputClassName}
              >
                {buildConfig.runtime === 'node' ? (
                  <>
                    <option value="20">Node.js 20</option>
                    <option value="22">Node.js 22</option>
                    <option value="24">Node.js 24</option>
                  </>
                ) : (
                  <>
                    <option value="3.10">Python 3.10</option>
                    <option value="3.11">Python 3.11</option>
                    <option value="3.12">Python 3.12</option>
                    <option value="3.13">Python 3.13</option>
                  </>
                )}
              </select>

              <p className="text-xs text-muted-foreground">
                Choose the runtime version for the Docker environment.
              </p>
            </div>

            {/* Install command */}
            <div className="space-y-2">
              <label
                htmlFor="docker-install-command"
                className={labelClassName}
              >
                Dependency installation command
              </label>

              <input
                id="docker-install-command"
                type="text"
                value={buildConfig.install_command}
                onChange={(event) =>
                  updateBuildConfig(
                    'install_command',
                    event.target.value,
                  )
                }
                placeholder={
                  buildConfig.runtime === 'node'
                    ? 'npm install'
                    : 'pip install -r requirements.txt'
                }
                className={`${inputClassName} font-mono`}
              />

              <p className="text-xs text-muted-foreground">
                Command used to install application dependencies.
              </p>
            </div>

            {/* Build command */}
            <div className="space-y-2">
              <label
                htmlFor="docker-build-command"
                className={labelClassName}
              >
                Build command
              </label>

              <input
                id="docker-build-command"
                type="text"
                value={buildConfig.build_command}
                onChange={(event) =>
                  updateBuildConfig(
                    'build_command',
                    event.target.value,
                  )
                }
                placeholder="Optional build command"
                className={`${inputClassName} font-mono`}
              />

              <p className="text-xs text-muted-foreground">
                Leave empty if your application does not require a
                separate build step.
              </p>
            </div>

            {/* Start command */}
            <div className="space-y-2">
              <label
                htmlFor="docker-start-command"
                className={labelClassName}
              >
                Application start command
              </label>

              <input
                id="docker-start-command"
                type="text"
                value={buildConfig.start_command}
                onChange={(event) =>
                  updateBuildConfig(
                    'start_command',
                    event.target.value,
                  )
                }
                placeholder="Application start command"
                className={`${inputClassName} font-mono`}
              />

              <p className="text-xs text-muted-foreground">
                Command used to launch your application container.
              </p>
            </div>

            {/* Port */}
            <div className="space-y-2">
              <label
                htmlFor="docker-port"
                className={labelClassName}
              >
                Application port
              </label>

              <input
                id="docker-port"
                type="number"
                min={1}
                max={65535}
                value={buildConfig.port}
                onChange={(event) =>
                  updateBuildConfig(
                    'port',
                    Number(event.target.value),
                  )
                }
                className={inputClassName}
              />

              <p className="text-xs text-muted-foreground">
                Port on which the application listens inside the
                container.
              </p>
            </div>
          </div>

          {/* Configuration preview */}
          <div className="mt-6 overflow-hidden rounded-xl border border-border bg-background">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <Code2 className="size-4 text-primary" />

              <span className="text-sm font-medium">
                Configuration preview
              </span>

              <span className="ml-auto text-xs text-muted-foreground">
                JSON
              </span>
            </div>

            <pre className="overflow-x-auto p-4 text-xs leading-6 text-muted-foreground">
              <code>
                {JSON.stringify(buildConfig, null, 2)}
              </code>
            </pre>
          </div>

          <div className="mt-6 flex flex-col gap-4 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">
                Ready to build?
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                CloudForge will retrieve your repository and start the Docker
                execution workflow.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCreateExecution()}
              disabled={
              isCreatingExecution ||
              !connection?.connected ||
              !selectedRepository ||
              !selectedBranch ||
              isLoadingBranches
              }
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
              {isCreatingExecution ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Play className="size-4" />
              )}

              {isCreatingExecution ? 'Starting execution...' : 'Build Docker Image'}
            </button>
          </div>

                    {executionId && (
            <div className="mt-4 rounded-xl border border-border bg-background p-4">
              <div className="flex items-start gap-3">
                {execution?.status === 'succeeded' ? (
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-500" />
                ) : execution?.status === 'failed' ||
                  execution?.status === 'expired' ? (
                  <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
                ) : (
                  <LoaderCircle className="mt-0.5 size-5 shrink-0 animate-spin text-primary" />
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    Docker execution
                  </p>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Execution ID:
                    <code className="ml-1 break-all">
                      {executionId}
                    </code>
                  </p>

                  {!execution ? (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Waiting for execution details...
                    </p>
                  ) : (
                    <>
                      <div className="mt-3 space-y-2 text-xs">
                        <p>
                          <span className="font-medium">Status: </span>
                          <span className="capitalize">
                            {execution.status}
                          </span>
                        </p>

                        <p>
                          <span className="font-medium">Repository: </span>
                          {execution.repository}
                        </p>

                        <p>
                          <span className="font-medium">Branch: </span>
                          {execution.branch}
                        </p>

                        <p>
                          <span className="font-medium">Current stage: </span>
                          {execution.current_stage
                            ? EXECUTION_STAGES[execution.current_stage] ??
                              execution.current_stage
                            : execution.status === 'queued'
                              ? 'Waiting for runner'
                              : 'Not available'}
                        </p>
                      </div>

                      {execution.status === 'succeeded' &&
                        execution.result && (
                          <div className="mt-4 space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                            <p className="text-sm font-semibold text-emerald-600">
                              Docker execution completed successfully
                            </p>

                            <p className="text-xs text-muted-foreground">
                              {execution.result.message}
                            </p>

                            <div className="space-y-2 text-xs">
                              <p>
                                <span className="font-medium">
                                  Published repository:{' '}
                                </span>
                                {execution.result.repository.full_name}
                              </p>

                              <p>
                                <span className="font-medium">
                                  Publication branch:{' '}
                                </span>
                                {execution.result.publication.branch}
                              </p>

                              <p>
                                <span className="font-medium">
                                  Files published:{' '}
                                </span>
                                {execution.result.publication.files_published}
                              </p>

                              <p>
                                <span className="font-medium">
                                  Commit SHA:{' '}
                                </span>
                                <code className="break-all">
                                  {execution.result.publication.commit.sha}
                                </code>
                              </p>

                              <div className="flex flex-wrap gap-4 pt-1">
                                <a
                                  href={execution.result.publication.branch_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-primary underline underline-offset-4"
                                >
                                  View published branch
                                </a>

                                {execution.result.publication.commit.url && (
                                  <a
                                    href={execution.result.publication.commit.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-medium text-primary underline underline-offset-4"
                                  >
                                    View commit
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                      {(execution.status === 'failed' ||
                        execution.status === 'expired') && (
                        <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                          <p className="text-sm font-semibold text-destructive">
                            Execution {execution.status}
                          </p>

                          <p className="mt-1 break-words text-xs text-muted-foreground">
                            {execution.error_message ||
                              'No additional error information was provided.'}
                          </p>
                        </div>
                      )}
                    </>
                  )}

                  {pollingError && (
                    <p className="mt-3 text-xs text-destructive">
                      Unable to refresh execution status: {pollingError}
                      <span className="block text-muted-foreground">
                        CloudForge will retry automatically.
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

                    <div className="mt-4 flex items-start gap-3 rounded-lg border border-blue-500/20 bg-blue-500/5 p-4">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-blue-500" />

            <p className="text-xs leading-5 text-muted-foreground">
              Docker execution runs on an isolated GitHub Actions
              runner. After execution, CloudForge publishes the
              generated Dockerfile and collected output to a
              dedicated branch in your GitHub repository.
            </p>
          </div>
        </div>

        {/* Security information */}
        <div className="border-t border-border px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-500" />

            <p className="text-xs leading-5 text-muted-foreground">
              Generated output is published to a dedicated CloudForge
              branch. Your original source branch remains unchanged.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
