
import {
  CalendarDays,
  CheckCircle2,
  Mail,
  ShieldCheck,
  UserRound,
  XCircle,
} from 'lucide-react'

import { useAuth } from '@/context/useAuth'

function formatDate(dateString: string) {
  const date = new Date(dateString)

  if (Number.isNaN(date.getTime())) {
    return 'Not available'
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export default function ProfilePage() {
  const { user } = useAuth()

  if (!user) {
    return null
  }

  const initials = user.full_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  const isEmailVerified = user.email_verified_at !== null

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          My Profile
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage your CloudForge account information.
        </p>
      </div>

      <section className="rounded-2xl border border-border bg-card p-6 md:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-2xl font-bold text-primary">
            {initials}
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold">
              {user.full_name}
            </h2>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {user.email}
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                  user.is_active
                    ? 'bg-emerald-500/10 text-emerald-500'
                    : 'bg-destructive/10 text-destructive'
                }`}
              >
                {user.is_active ? (
                  <CheckCircle2 className="size-3.5" />
                ) : (
                  <XCircle className="size-3.5" />
                )}
                {user.is_active ? 'Active account' : 'Inactive account'}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                  isEmailVerified
                    ? 'bg-emerald-500/10 text-emerald-500'
                    : 'bg-amber-500/10 text-amber-500'
                }`}
              >
                {isEmailVerified ? (
                  <CheckCircle2 className="size-3.5" />
                ) : (
                  <XCircle className="size-3.5" />
                )}
                {isEmailVerified ? 'Email verified' : 'Email not verified'}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">
            Account information
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your registered CloudForge account details.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <UserRound className="size-5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Full name
              </span>
            </div>
            <p className="mt-3 font-medium">{user.full_name}</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <Mail className="size-5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Email address
              </span>
            </div>
            <p className="mt-3 break-all font-medium">{user.email}</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="size-5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Account ID
              </span>
            </div>
            <p className="mt-3 break-all font-medium">{user.id}</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <CalendarDays className="size-5 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Registration date
              </span>
            </div>
            <p className="mt-3 font-medium">
              {formatDate(user.created_at)}
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}
