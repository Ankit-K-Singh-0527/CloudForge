
import { Navigate } from 'react-router'

import { useAuth } from '@/context/useAuth'

import type { ReactNode } from 'react'

interface GuestGuardProps {
  children: ReactNode
}

export default function GuestGuard({ children }: GuestGuardProps) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080B16] text-white">
        <div className="size-9 animate-spin rounded-full border-2 border-white/15 border-t-violet-400" />
      </main>
    )
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  return children
}
