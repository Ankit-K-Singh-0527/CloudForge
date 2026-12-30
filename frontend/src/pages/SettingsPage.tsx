
import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  GitBranch,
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

function formatDate(value: string | null): string {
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

export default function SettingsPage() {
  const { csrfToken } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [connection, setConnection] =
    useState<GitHubConnectionStatus | null>(null)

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

  useEffect(() => {
    let active = true

    githubService
      .getConnectionStatus()
      .then((result) => {
        if (active) {
          setConnection(result)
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
    </div>
  )
}
