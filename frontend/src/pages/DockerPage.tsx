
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
} from 'lucide-react'
import { Link } from 'react-router'

import { githubService, type GitHubConnectionStatus } from '@/services/githubService'
import {
  dockerService,
  type DockerBranch,
  type DockerRepository,
} from '@/services/dockerService'

interface Feedback {
  type: 'error' | 'success'
  message: string
}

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
          message:
            'No repositories were found for this GitHub account.',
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

        const defaultBranch =
          repositories.find(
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
                Select a GitHub project and its source branch.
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
                    className="text-sm font-medium"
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
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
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
                    className="text-sm font-medium"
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
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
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
