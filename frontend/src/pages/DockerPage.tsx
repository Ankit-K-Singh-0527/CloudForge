
import {
  Box,
  Container,
  GitBranch,
  Layers3,
  ShieldCheck,
  Terminal,
} from 'lucide-react'
import { Link } from 'react-router'

export default function DockerPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-8">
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
          <GitBranch className="size-4" />
          <span className="text-sm font-medium">GitHub integration</span>
          <span className="size-2 rounded-full bg-emerald-500" />
        </div>
      </section>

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

      <section className="rounded-xl border border-border bg-card">
        <div className="border-b border-border p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Box className="size-5" />
            </div>

            <div>
              <h2 className="font-semibold">Docker execution workspace</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure a project and start its Docker workflow.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6">
            <GitBranch className="size-7 text-muted-foreground" />

            <h3 className="mt-4 font-semibold">Select source repository</h3>

            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Your connected GitHub repositories will be available here.
              Select a repository and branch to begin.
            </p>

            <Link
              to="/settings"
              className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
            >
              Check GitHub connection
              <GitBranch className="size-4" />
            </Link>
          </div>

          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6">
            <Layers3 className="size-7 text-muted-foreground" />

            <h3 className="mt-4 font-semibold">Execution pipeline</h3>

            <div className="mt-4 space-y-3">
              {[
                'Retrieve repository snapshot',
                'Generate Dockerfile',
                'Build Docker image',
                'Execute container',
                'Collect generated output',
                'Publish output to GitHub',
              ].map((stage, index) => (
                <div key={stage} className="flex items-center gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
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

        <div className="border-t border-border px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-500" />

            <p className="text-xs leading-5 text-muted-foreground">
              Generated output is automatically published to a dedicated
              CloudForge branch. Your original source branch remains unchanged.
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
