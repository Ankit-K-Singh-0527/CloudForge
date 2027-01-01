
import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Box,
  CheckCircle2,
  Cloud,
  ExternalLink,
  GitBranch,
  Globe,
  LoaderCircle,
  RefreshCw,
  Rocket,
  Server,
  Settings2,
  ShieldCheck,
  TriangleAlert,
  Workflow,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import {
  githubService,
  type GitHubConnectionStatus,
} from '@/services/githubService'
import {
  renderService,
  type RenderConnectionStatus,
  type RenderDeployment,
} from '@/services/renderService'

type IntegrationState = 'connected' | 'disconnected' | 'checking'

function formatDate(value: string | null): string {
  if (!value) return 'Not available'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Not available'

  return date.toLocaleString()
}

function getDeploymentStatus(status: string | null) {
  const value = status?.toLowerCase() ?? ''

  if (value.includes('live') || value.includes('success')) {
    return {
      label: status ?? 'Successful',
      icon: CheckCircle2,
      className: 'bg-emerald-500/10 text-emerald-600',
    }
  }

  if (value.includes('fail') || value.includes('cancel')) {
    return {
      label: status ?? 'Failed',
      icon: XCircle,
      className: 'bg-destructive/10 text-destructive',
    }
  }

  if (
    value.includes('build') ||
    value.includes('progress') ||
    value.includes('pending') ||
    value.includes('queued')
  ) {
    return {
      label: status ?? 'In progress',
      icon: LoaderCircle,
      className: 'bg-amber-500/10 text-amber-600',
    }
  }

  return {
    label: status ?? 'Unknown',
    icon: Activity,
    className: 'bg-muted text-muted-foreground',
  }
}

function IntegrationBadge({
  state,
}: {
  state: IntegrationState
}) {
  if (state === 'checking') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
        <LoaderCircle className="size-3 animate-spin" />
        Checking
      </span>
    )
  }

  const connected = state === 'connected'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
        connected
          ? 'bg-emerald-500/10 text-emerald-600'
          : 'bg-amber-500/10 text-amber-600'
      }`}
    >
      <span
        className={`size-1.5 rounded-full ${
          connected ? 'bg-emerald-500' : 'bg-amber-500'
        }`}
      />
      {connected ? 'Connected' : 'Not connected'}
    </span>
  )
}

function IntegrationCard({
  title,
  description,
  icon: Icon,
  state,
  detail,
  href,
  actionLabel,
}: {
  title: string
  description: string
  icon: typeof GitBranch
  state: IntegrationState
  detail: string
  href: string
  actionLabel: string
}) {
  return (
    <article className="group flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </div>

          <IntegrationBadge state={state} />
        </div>

        <h3 className="mt-5 font-semibold">{title}</h3>

        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {description}
        </p>

        <p className="mt-4 text-xs font-medium text-muted-foreground">
          {detail}
        </p>
      </div>

      <Link
        to={href}
        className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
      >
        {actionLabel}
        <ArrowRight className="size-4" />
      </Link>
    </article>
  )
}

function MetricCard({
  title,
  value,
  description,
  icon: Icon,
  accent,
  surface,
}: {
  title: string
  value: number | string
  description: string
  icon: typeof Activity
  accent: string
  surface: string
}) {
  return (
    <article className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">
          {title}
        </p>

        <div className={`rounded-lg p-2 ${surface}`}>
          <Icon className={`size-4 ${accent}`} />
        </div>
      </div>

      <p className="mt-5 text-3xl font-semibold tracking-tight tabular-nums">
        {value}
      </p>

      <p className="mt-1 text-xs text-muted-foreground">
        {description}
      </p>
    </article>
  )
}

function DeploymentRow({
  deployment,
}: {
  deployment: RenderDeployment
}) {
  const status = getDeploymentStatus(
    deployment.latest_deploy_status,
  )
  const StatusIcon = status.icon

  return (
    <div className="flex flex-col gap-3 rounded-lg px-3 py-4 transition-colors hover:bg-accent/50 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <div className="rounded-lg bg-muted p-2.5">
          {deployment.service_type === 'static_site' ? (
            <Globe className="size-4 text-muted-foreground" />
          ) : (
            <Server className="size-4 text-muted-foreground" />
          )}
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {deployment.service_name}
          </p>

          <p className="mt-1 truncate text-xs text-muted-foreground">
            {deployment.repository_full_name}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <GitBranch className="size-3" />
              {deployment.branch_name}
            </span>

            <span>·</span>

            <span>
              {deployment.service_type === 'static_site'
                ? 'Static Site'
                : 'Web Service'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <p className="text-xs text-muted-foreground">
          {formatDate(deployment.last_deployed_at)}
        </p>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${status.className}`}
        >
          <StatusIcon
            className={`size-3.5 ${
              status.label === 'In progress' ? 'animate-spin' : ''
            }`}
          />
          {status.label}
        </span>

        {deployment.dashboard_url && (
          <a
            href={deployment.dashboard_url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${deployment.service_name} in Render`}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ExternalLink className="size-4" />
          </a>
        )}
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const [githubConnection, setGithubConnection] =
    useState<GitHubConnectionStatus | null>(null)

  const [renderConnection, setRenderConnection] =
    useState<RenderConnectionStatus | null>(null)

  const [deployments, setDeployments] = useState<RenderDeployment[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadDashboard = useCallback(async () => {
    setError(null)

    try {
      const [githubResult, renderResult] = await Promise.allSettled([
        githubService.getConnectionStatus(),
        renderService.getConnectionStatus(),
      ])

      if (githubResult.status === 'fulfilled') {
        setGithubConnection(githubResult.value)
      } else {
        setGithubConnection(null)
      }

      if (renderResult.status === 'fulfilled') {
        setRenderConnection(renderResult.value)

        if (renderResult.value.connected) {
          try {
            const response = await renderService.getDeployments()
            setDeployments(response.deployments ?? [])
          } catch {
            setDeployments([])
            setError(
              'Render is connected, but deployment information could not be loaded.',
            )
          }
        } else {
          setDeployments([])
        }
      } else {
        setRenderConnection(null)
        setDeployments([])
      }

      if (
        githubResult.status === 'rejected' &&
        renderResult.status === 'rejected'
      ) {
        setError('Unable to load integration information. Please try again.')
      }
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    async function initialiseDashboard() {
      // Allow the effect to finish before starting state updates.
      await Promise.resolve()

      if (active) {
        await loadDashboard()
      }
    }

    void initialiseDashboard()

    return () => {
      active = false
    }
  }, [loadDashboard])

  const githubConnected = githubConnection?.connected === true
  const renderConnected = renderConnection?.connected === true

  const successfulDeployments = deployments.filter((deployment) => {
    const status = deployment.latest_deploy_status?.toLowerCase() ?? ''
    return status.includes('live') || status.includes('success')
  }).length

  const failedDeployments = deployments.filter((deployment) => {
    const status = deployment.latest_deploy_status?.toLowerCase() ?? ''
    return status.includes('fail') || status.includes('cancel')
  }).length

  const activeDeployments = deployments.filter((deployment) => {
    const status = deployment.latest_deploy_status?.toLowerCase() ?? ''
    return (
      status.includes('build') ||
      status.includes('progress') ||
      status.includes('pending') ||
      status.includes('queued')
    )
  }).length

  const recentDeployments = [...deployments]
    .sort((a, b) => {
      const dateA = new Date(
        a.last_deployed_at ?? a.created_at ?? 0,
      ).getTime()

      const dateB = new Date(
        b.last_deployed_at ?? b.created_at ?? 0,
      ).getTime()

      return dateB - dateA
    })
    .slice(0, 5)

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-8">
      {/* Page heading */}
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />

            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              CloudForge control centre
            </p>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Overview
          </h1>

          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Monitor your integrations, Docker workflows and cloud deployments
            from one place.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            disabled={isLoading || isRefreshing}
            onClick={() => {
              setIsRefreshing(true)
              void loadDashboard()
            }}
          >
            <RefreshCw
              className={`mr-2 size-4 ${
                isRefreshing ? 'animate-spin' : ''
              }`}
            />
            Refresh
          </Button>

          <Link
            to="/deployments"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
          >
            <Rocket className="size-4" />
            Deployments
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          <LoaderCircle className="size-5 animate-spin" />
          Loading your CloudForge workspace...
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-600" />
          <p className="text-muted-foreground">{error}</p>
        </div>
      )}

      {/* Integration cards */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-base font-semibold">
              Connected integrations
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The services powering your CloudForge workflows.
            </p>
          </div>

          <Link
            to="/settings"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            Manage integrations
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <IntegrationCard
            title="GitHub"
            description="Access your repositories and branches to prepare projects for Docker workflows and Render deployments."
            icon={GitBranch}
            state={
              isLoading
                ? 'checking'
                : githubConnected
                  ? 'connected'
                  : 'disconnected'
            }
            detail={
              githubConnected
                ? `Connected as @${githubConnection?.github_account?.login ?? 'GitHub user'}`
                : 'GitHub account authorization'
            }
            href="/settings"
            actionLabel={
              githubConnected ? 'Manage connection' : 'Connect GitHub'
            }
          />

          <IntegrationCard
            title="Docker workflow"
            description="Configure your project runtime, build instructions and container execution workflow."
            icon={Box}
            state={
              isLoading
                ? 'checking'
                : githubConnected
                  ? 'connected'
                  : 'disconnected'
            }
            detail={
              githubConnected
                ? 'GitHub access available for Docker workflows'
                : 'Connect GitHub to use repository-based workflows'
            }
            href="/docker"
            actionLabel="Open Docker"
          />

          <IntegrationCard
            title="Render"
            description="Create Static Sites and Web Services from GitHub repositories and manage their deployments."
            icon={Cloud}
            state={
              isLoading
                ? 'checking'
                : renderConnected
                  ? 'connected'
                  : 'disconnected'
            }
            detail={
              renderConnected
                ? `Workspace: ${renderConnection?.workspace?.name ?? 'Connected'}`
                : 'Render API connection'
            }
            href="/settings"
            actionLabel={
              renderConnected ? 'Manage connection' : 'Connect Render'
            }
          />
        </div>
      </section>

      {/* Deployment metrics */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">
            Deployment overview
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Metrics calculated from your Render services registered in CloudForge.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Render services"
            value={isLoading ? '—' : deployments.length}
            description="Services managed through CloudForge"
            icon={Server}
            accent="text-sky-500"
            surface="bg-sky-500/10"
          />

          <MetricCard
            title="Successful deployments"
            value={isLoading ? '—' : successfulDeployments}
            description="Latest service deployments marked successful or live"
            icon={CheckCircle2}
            accent="text-emerald-500"
            surface="bg-emerald-500/10"
          />

          <MetricCard
            title="In progress"
            value={isLoading ? '—' : activeDeployments}
            description="Services with an active deployment status"
            icon={Activity}
            accent="text-amber-500"
            surface="bg-amber-500/10"
          />

          <MetricCard
            title="Failed deployments"
            value={isLoading ? '—' : failedDeployments}
            description="Latest service deployments marked failed or cancelled"
            icon={TriangleAlert}
            accent="text-destructive"
            surface="bg-destructive/10"
          />
        </div>

        {!isLoading && !renderConnected && (
          <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4">
            <p className="text-sm text-muted-foreground">
              Connect Render to populate deployment metrics with your actual services.
            </p>

            <Link
              to="/settings"
              className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Configure Render
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        )}
      </section>

      {/* Recent deployments */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-semibold">Recent deployments</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Your latest Render services and their deployment status.
            </p>
          </div>

          <Link
            to="/deployments"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            View all deployments
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <div className="mt-5">
          {isLoading ? (
            <div className="flex items-center gap-3 py-8 text-sm text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
              Loading deployments...
            </div>
          ) : !renderConnected ? (
            <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
              <Cloud className="mx-auto size-8 text-muted-foreground" />
              <h3 className="mt-3 text-sm font-semibold">
                Render is not connected
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Connect your Render account to see deployment activity here.
              </p>
              <Link
                to="/settings"
                className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Connect Render
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : recentDeployments.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
              <Rocket className="mx-auto size-8 text-muted-foreground" />
              <h3 className="mt-3 text-sm font-semibold">
                No deployments yet
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Your Render deployments will appear here after you create your first service.
              </p>
              <Link
                to="/deployments"
                className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Create a deployment
                <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentDeployments.map((deployment) => (
                <DeploymentRow
                  key={deployment.id}
                  deployment={deployment}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick actions */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Quick actions</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Continue working with your CloudForge integrations.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Link
            to="/docker"
            className="group flex items-center justify-between rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-accent/30"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <Workflow className="size-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">Docker workflow</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Configure and execute
                </p>
              </div>
            </div>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
          </Link>

          <Link
            to="/deployments"
            className="group flex items-center justify-between rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-accent/30"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <Rocket className="size-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">Deploy application</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Create a Render service
                </p>
              </div>
            </div>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
          </Link>

          <Link
            to="/settings"
            className="group flex items-center justify-between rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-accent/30"
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <Settings2 className="size-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">Integration settings</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Manage connected accounts
                </p>
              </div>
            </div>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </section>

      {/* Platform note */}
      <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <p className="text-sm font-medium">
            Your integrations, one workspace
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            GitHub provides repository access, Docker handles the container
            workflow, and Render manages application hosting. Each integration
            uses its existing CloudForge connection.
          </p>
        </div>
      </div>
    </div>
  )
}
