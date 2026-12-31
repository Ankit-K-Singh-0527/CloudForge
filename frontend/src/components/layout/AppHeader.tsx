
import { useState } from 'react'
import {
  Bell,
  ChevronRight,
  LogOut,
  Search,
  UserRound,
} from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'

import ThemeToggle from '@/components/theme/ThemeToggle'
import { useAuth } from '@/context/useAuth'
import { Button } from '@/components/ui/button'

const pageTitles: Record<string, string> = {
  '/dashboard': 'Overview',
  '/projects': 'Projects',
  '/deployments': 'Deployments',
  '/docker': 'Docker',
  '/settings': 'Settings',
  '/profile': 'Profile',
}

export default function AppHeader() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const currentPage = pageTitles[location.pathname] ?? 'CloudForge'

  const initials = user?.full_name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'CF'

  const handleLogout = async () => {
    const confirmed = window.confirm(
      'Are you sure you want to log out of CloudForge?',
    )

    if (!confirmed) return

    setIsLoggingOut(true)
    setLogoutError(null)

    try {
      await logout()
      setProfileMenuOpen(false)
      navigate('/login', { replace: true })
    } catch {
      setLogoutError(
        'Unable to log out. Please try again.',
      )
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-20 items-center justify-between gap-4 border-b border-border/70 bg-background/75 pl-14 pr-5 backdrop-blur-xl md:px-8 lg:pl-8">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>CloudForge</span>
          <ChevronRight className="size-3" />
          <span className="font-medium text-foreground">
            {currentPage}
          </span>
        </div>

        <h2 className="mt-1 truncate text-xl font-semibold tracking-tight">
          {currentPage}
        </h2>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="hidden items-center gap-2 rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-sm text-muted-foreground lg:flex">
          <Search className="size-4" />
          <span>Search platform...</span>
          <kbd className="ml-6 rounded border border-border px-1.5 py-0.5 text-[10px]">
            Ctrl K
          </kbd>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell className="size-[18px]" />
        </Button>

        <ThemeToggle />

        <div className="hidden h-9 w-px bg-border sm:block" />

        <div className="relative">
          <button
            type="button"
            aria-label="Open profile menu"
            aria-expanded={profileMenuOpen}
            onClick={() => {
              setProfileMenuOpen((open) => !open)
              setLogoutError(null)
            }}
            className="flex size-9 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-sm font-semibold text-primary transition-colors hover:bg-primary/20"
          >
            {initials}
          </button>

          {profileMenuOpen && (
            <div
              className="absolute right-0 top-12 z-50 w-72 rounded-xl border border-border bg-card p-2 shadow-xl"
            >
              <div className="border-b border-border px-3 py-3">
                <p className="truncate text-sm font-semibold text-foreground">
                  {user?.full_name ?? 'CloudForge User'}
                </p>

                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {user?.email ?? ''}
                </p>
              </div>

              <div className="py-2">
                <Link
                  to="/profile"
                  onClick={() => setProfileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-foreground transition-colors hover:bg-accent"
                >
                  <UserRound className="size-4 text-muted-foreground" />
                  Profile
                </Link>

                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleLogout}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogOut className="size-4" />
                  {isLoggingOut ? 'Logging out...' : 'Logout'}
                </button>

                {logoutError && (
                  <p
                    role="alert"
                    className="px-3 py-2 text-xs text-destructive"
                  >
                    {logoutError}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
