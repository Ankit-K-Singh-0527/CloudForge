
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  GitBranch,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/useAuth'

import {
  githubService,
  type GitHubConnectionStatus,
} from '@/services/githubService'

import {
  renderService,
  type RenderConnectionStatus,
  type RenderWorkspace,
} from '@/services/renderService'

type Feedback = {
  type: 'success' | 'error'
  message: string
}

const oauthMessages: Record<string, Feedback> = {
  connected: {
    type: 'success',
    message: 'Your GitHub account has been connected successfully.',
  },
  failed: {
    type: 'error',
    message: 'GitHub connection failed. Please try again.',
  },
  insufficient_scope: {
    type: 'error',
    message:
      'GitHub did not grant the required repository permissions. Please reconnect and authorize the requested permissions.',
  },
  account_conflict: {
    type: 'error',
    message:
      'This GitHub account is already connected to another CloudForge account.',
  },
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

      if (typeof data === 'object' && data !== null) {
        if (
          'message' in data &&
          typeof data.message === 'string'
        ) {
          return data.message
        }

        if (
          'error' in data &&
          typeof data.error === 'string'
        ) {
          return data.error
        }
      }
    }
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'Something went wrong. Please try again.'
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return 'Not available'
  }

  return date.toLocaleString()
}

function FeedbackBanner({ feedback }: { feedback: Feedback }) {
  const isSuccess = feedback.type === 'success'

  return (
    <div
      className={`flex items-start gap-3 rounded-lg border p-4 ${
        isSuccess
          ? 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400'
          : 'border-destructive/30 bg-destructive/10 text-destructive'
      }`}
      role="status"
    >
      {isSuccess ? (
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
      ) : (
        <AlertCircle className="mt-0.5 size-5 shrink-0" />
      )}

      <p className="text-sm">{feedback.message}</p>
    </div>
  )
}

// -----------------------------------------------------------------------------
// GitHub integration
// -----------------------------------------------------------------------------

function GitHubConnectionCard({
  connection,
  onDisconnect,
  onReconnect,
  isDisconnecting,
}: {
  connection: GitHubConnectionStatus
  onDisconnect: () => void
  onReconnect: () => void
  isDisconnecting: boolean
}) {
  const account = connection.github_account

  if (!account) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {account.avatar_url ? (
            <img
              src={account.avatar_url}
              alt={`${account.login} GitHub avatar`}
              className="size-14 rounded-full border border-border"
            />
          ) : (
            <div className="flex size-14 items-center justify-center rounded-full bg-muted">
              <GitBranch className="size-7" />
            </div>
          )}

          <div>
            <p className="font-semibold">{account.login}</p>

            <div className="mt-1 flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
              <span className="size-2 rounded-full bg-green-500" />
              Connected
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onReconnect}
          >
            <RefreshCw className="mr-2 size-4" />
            Reconnect
          </Button>

          <Button
            variant="destructive"
            size="sm"
            onClick={onDisconnect}
            disabled={isDisconnecting}
          >
            {isDisconnecting ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" />
            ) : (
              <Unplug className="mr-2 size-4" />
            )}
            Disconnect
          </Button>
        </div>
      </div>

      <div className="grid gap-4 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">
            Connected on
          </p>
          <p className="mt-1 text-sm font-medium">
            {formatDate(account.connected_at)}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">
            Last verified
          </p>
          <p className="mt-1 text-sm font-medium">
            {formatDate(account.last_verified_at)}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">
            Granted permissions
          </p>
          <p className="mt-1 break-words text-sm font-medium">
            {account.granted_scopes || 'Not available'}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">
            Token expiration
          </p>
          <p className="mt-1 text-sm font-medium">
            {formatDate(account.access_token_expires_at)}
          </p>
        </div>
      </div>
    </div>
  )
}

// -----------------------------------------------------------------------------
// Render integration
// -----------------------------------------------------------------------------

function RenderConnectionCard({
  connection,
  csrfToken,
  onConnectionChanged,
  onFeedback,
}: {
  connection: RenderConnectionStatus | null
  csrfToken: string | null
  onConnectionChanged: () => Promise<void>
  onFeedback: (feedback: Feedback) => void
}) {
  const [apiKey, setApiKey] = useState('')
  const [workspaces, setWorkspaces] = useState<RenderWorkspace[]>([])
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('')

  const [isEditing, setIsEditing] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)
  const [isConnecting, setIsConnecting] = useState(false)
  const [isDisconnecting, setIsDisconnecting] = useState(false)

  const isConnected = connection?.connected === true

  function resetForm() {
    setApiKey('')
    setWorkspaces([])
    setSelectedWorkspaceId('')
    setIsEditing(false)
  }

  async function handleVerify() {
    if (!csrfToken) {
      onFeedback({
        type: 'error',
        message: 'Your session is not ready. Please refresh the page.',
      })
      return
    }

    if (!apiKey.trim()) {
      onFeedback({
        type: 'error',
        message: 'Enter your Render API key first.',
      })
      return
    }

    setIsVerifying(true)

    try {
      const response = await renderService.getWorkspaces(
        apiKey.trim(),
        csrfToken,
      )

      setWorkspaces(response.workspaces)

      setSelectedWorkspaceId(
        response.workspaces.length === 1
          ? response.workspaces[0].id
          : '',
      )

      onFeedback({
        type: 'success',
        message: `API key verified. Found ${response.workspaces.length} accessible workspace(s).`,
      })
    } catch (error: unknown) {
      setWorkspaces([])
      setSelectedWorkspaceId('')

      onFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsVerifying(false)
    }
  }

  async function handleConnect() {
    if (!csrfToken) {
      onFeedback({
        type: 'error',
        message: 'Your session is not ready. Please refresh the page.',
      })
      return
    }

    if (!apiKey.trim() || !selectedWorkspaceId) {
      onFeedback({
        type: 'error',
        message: 'Enter an API key and select a workspace.',
      })
      return
    }

    setIsConnecting(true)

    try {
      await renderService.connect(
        apiKey.trim(),
        selectedWorkspaceId,
        csrfToken,
      )

      setApiKey('')
      setWorkspaces([])
      setSelectedWorkspaceId('')
      setIsEditing(false)

      await onConnectionChanged()

      onFeedback({
        type: 'success',
        message: 'Your Render workspace has been connected successfully.',
      })
    } catch (error: unknown) {
      onFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsConnecting(false)
    }
  }

  async function handleDisconnect() {
    if (!csrfToken) {
      onFeedback({
        type: 'error',
        message: 'Your session is not ready. Please refresh the page.',
      })
      return
    }

    const confirmed = window.confirm(
      'Are you sure you want to disconnect your Render account? Existing Render services will not be deleted.',
    )

    if (!confirmed) return

    setIsDisconnecting(true)

    try {
      await renderService.disconnect(csrfToken)

      resetForm()
      await onConnectionChanged()

      onFeedback({
        type: 'success',
        message: 'Your Render account has been disconnected.',
      })
    } catch (error: unknown) {
      onFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsDisconnecting(false)
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center gap-3 border-b border-border p-5">
        <div className="flex size-10 items-center justify-center rounded-lg bg-muted">
          <Cloud className="size-5" />
        </div>

        <div>
          <h2 className="font-semibold">Render Integration</h2>
          <p className="text-sm text-muted-foreground">
            Deploy your GitHub repositories as Render Static Sites or Web Services.
          </p>
        </div>
      </div>

      <div className="space-y-5 p-5">
        {connection === null ? (
          <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" />
            Checking Render connection...
          </div>
        ) : isConnected && !isEditing ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-lg bg-green-500/10 text-green-600">
                  <Cloud className="size-5" />
                </div>

                <div>
                  <p className="font-semibold">
                    {connection.workspace?.name}
                  </p>

                  <div className="mt-1 flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                    <span className="size-2 rounded-full bg-green-500" />
                    Connected
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsEditing(true)
                    setApiKey('')
                    setWorkspaces([])
                    setSelectedWorkspaceId('')
                  }}
                >
                  <RefreshCw className="mr-2 size-4" />
                  Change workspace
                </Button>

                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isDisconnecting}
                  onClick={handleDisconnect}
                >
                  {isDisconnecting ? (
                    <LoaderCircle className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Unplug className="mr-2 size-4" />
                  )}
                  Disconnect
                </Button>
              </div>
            </div>

            <div className="grid gap-4 rounded-lg border border-border bg-muted/30 p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">
                  Workspace
                </p>
                <p className="mt-1 text-sm font-medium">
                  {connection.workspace?.name ?? 'Not available'}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">
                  Connected on
                </p>
                <p className="mt-1 text-sm font-medium">
                  {formatDate(connection.connected_at)}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">
                  Last verified
                </p>
                <p className="mt-1 text-sm font-medium">
                  {formatDate(connection.last_verified_at)}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                <KeyRound className="size-5" />
              </div>

              <div>
                <h3 className="font-medium">
                  {isConnected
                    ? 'Connect another Render workspace'
                    : 'Connect your Render account'}
                </h3>

                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Provide a Render API key so CloudForge can create and manage
                  services in your selected workspace. Your key is encrypted
                  and stored on the backend.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="render-api-key" className={labelClassName}>
                Render API key
              </label>

              <input
                id="render-api-key"
                type="password"
                autoComplete="new-password"
                className={inputClassName}
                placeholder="Enter your Render API key"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value)
                  setWorkspaces([])
                  setSelectedWorkspaceId('')
                }}
                disabled={isVerifying || isConnecting}
              />

              <p className="text-xs leading-5 text-muted-foreground">
                Generate an API key from your Render account settings.
                The key is not displayed again after connection.
              </p>
            </div>

            <Button
              variant="outline"
              onClick={handleVerify}
              disabled={isVerifying || isConnecting || !apiKey.trim()}
            >
              {isVerifying ? (
                <LoaderCircle className="mr-2 size-4 animate-spin" />
              ) : (
                <ShieldCheck className="mr-2 size-4" />
              )}
              Verify API Key
            </Button>

            {workspaces.length > 0 && (
              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                <div>
                  <h4 className="text-sm font-semibold">
                    Select Render workspace
                  </h4>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Choose the workspace where CloudForge should create services.
                  </p>
                </div>

                <label
                  htmlFor="render-workspace"
                  className={labelClassName}
                >
                  Available workspaces
                </label>

                <select
                  id="render-workspace"
                  className={inputClassName}
                  value={selectedWorkspaceId}
                  onChange={(event) =>
                    setSelectedWorkspaceId(event.target.value)
                  }
                  disabled={isConnecting}
                >
                  <option value="">Choose a workspace</option>

                  {workspaces.map((workspace) => (
                    <option key={workspace.id} value={workspace.id}>
                      {workspace.name}
                      {workspace.type ? ` (${workspace.type})` : ''}
                    </option>
                  ))}
                </select>

                <Button
                  onClick={handleConnect}
                  disabled={!selectedWorkspaceId || isConnecting}
                >
                  {isConnecting ? (
                    <LoaderCircle className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Cloud className="mr-2 size-4" />
                  )}
                  Connect Render
                </Button>
              </div>
            )}

            {isConnected && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetForm}
                disabled={isConnecting || isVerifying}
              >
                Cancel
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

// -----------------------------------------------------------------------------
// Settings page
// -----------------------------------------------------------------------------

export default function SettingsPage() {
  const { csrfToken } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [connection, setConnection] =
    useState<GitHubConnectionStatus | null>(null)

  const [renderConnection, setRenderConnection] =
    useState<RenderConnectionStatus | null>(null)

  const [isLoading, setIsLoading] = useState(true)
  const [isDisconnecting, setIsDisconnecting] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)

  const searchParams = new URLSearchParams(location.search)
  const callbackStatus = searchParams.get('github')

  const callbackFeedback = callbackStatus
    ? oauthMessages[callbackStatus] ?? {
        type: 'error' as const,
        message: 'An unknown GitHub connection result was received.',
      }
    : null

  async function loadRenderConnection() {
    const result = await renderService.getConnectionStatus()
    setRenderConnection(result)
  }

  useEffect(() => {
    let active = true

    Promise.all([
      githubService.getConnectionStatus(),
      renderService.getConnectionStatus(),
    ])
      .then(([githubResult, renderResult]) => {
        if (active) {
          setConnection(githubResult)
          setRenderConnection(renderResult)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setFeedback({
            type: 'error',
            message: getErrorMessage(error),
          })
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (callbackStatus) {
      navigate('/settings', { replace: true })
    }
  }, [callbackStatus, navigate])

  function handleConnect() {
    window.location.assign(githubService.getConnectUrl())
  }

  async function handleDisconnect() {
    if (!csrfToken) {
      setFeedback({
        type: 'error',
        message: 'Your session is not ready. Please refresh the page.',
      })
      return
    }

    const confirmed = window.confirm(
      'Are you sure you want to disconnect your GitHub account?',
    )

    if (!confirmed) return

    setIsDisconnecting(true)
    setFeedback(null)

    try {
      await githubService.disconnect(csrfToken)

      setConnection({
        connected: false,
        github_account: null,
      })

      setFeedback({
        type: 'success',
        message: 'Your GitHub account has been disconnected.',
      })
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        message: getErrorMessage(error),
      })
    } finally {
      setIsDisconnecting(false)
    }
  }

  const visibleFeedback = callbackFeedback ?? feedback

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Settings
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          Manage your CloudForge account and external integrations.
        </p>
      </div>

      {visibleFeedback && (
        <FeedbackBanner feedback={visibleFeedback} />
      )}

      {/* GitHub integration */}
      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center gap-3 border-b border-border p-5">
          <div className="flex size-10 items-center justify-center rounded-lg bg-muted">
            <GitBranch className="size-5" />
          </div>

          <div>
            <h2 className="font-semibold">GitHub Integration</h2>
            <p className="text-sm text-muted-foreground">
              Connect GitHub to publish your projects automatically.
            </p>
          </div>
        </div>

        <div className="space-y-5 p-5">
          {isLoading ? (
            <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
              Checking GitHub connection...
            </div>
          ) : connection?.connected ? (
            <GitHubConnectionCard
              connection={connection}
              onDisconnect={handleDisconnect}
              onReconnect={handleConnect}
              isDisconnecting={isDisconnecting}
            />
          ) : (
            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <ShieldCheck className="size-5" />
                </div>

                <div>
                  <h3 className="font-medium">
                    Connect your GitHub account
                  </h3>

                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    CloudForge needs GitHub authorization to create
                    repositories and publish your uploaded project
                    files automatically.
                  </p>
                </div>
              </div>

              <Button onClick={handleConnect}>
                <GitBranch className="mr-2 size-4" />
                Connect GitHub
                <ExternalLink className="ml-2 size-4" />
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* Render integration */}
      {isLoading ? (
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" />
            Checking Render connection...
          </div>
        </section>
      ) : (
        <RenderConnectionCard
          connection={renderConnection}
          csrfToken={csrfToken}
          onConnectionChanged={loadRenderConnection}
          onFeedback={setFeedback}
        />
      )}
    </div>
  )
}
