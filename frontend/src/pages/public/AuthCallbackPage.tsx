
import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import BrandLogo from '@/components/BrandLogo'
import { useAuth } from '@/context/useAuth'

export default function AuthCallbackPage() {
  const { isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const isPopup = searchParams.get('popup') === 'true'
  const authError = searchParams.get('error')

  useEffect(() => {
    if (isLoading) return

    if (isPopup) {
      if (window.opener) {
        if (authError) {
          const error =
            authError === 'account_exists'
              ? 'account_exists'
              : 'google_auth_failed'

          window.opener.postMessage(
            {
              type: 'CLOUDFORGE_GOOGLE_AUTH_FAILED',
              error,
            },
            window.location.origin,
          )

          window.close()
          return
        }

        if (isAuthenticated) {
          window.opener.postMessage(
            { type: 'CLOUDFORGE_GOOGLE_AUTH_SUCCESS' },
            window.location.origin,
          )

          window.close()
          return
        }

        window.opener.postMessage(
          {
            type: 'CLOUDFORGE_GOOGLE_AUTH_FAILED',
            error: 'google_auth_failed',
          },
          window.location.origin,
        )

        window.close()
        return
      }

      navigate('/login?error=google_auth_failed', {
        replace: true,
      })
      return
    }

    if (isAuthenticated) {
      navigate('/dashboard', { replace: true })
    } else {
      navigate('/login?error=google_auth_failed', {
        replace: true,
      })
    }
  }, [
    isAuthenticated,
    isLoading,
    isPopup,
    authError,
    navigate,
  ])

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080B16] px-5 text-white">
      <div className="flex flex-col items-center text-center">
        <BrandLogo imageClassName="mb-8 h-16 w-auto" />

        <div className="size-9 animate-spin rounded-full border-2 border-white/15 border-t-violet-400" />

        <h1 className="mt-6 text-lg font-semibold">
          Completing authentication
        </h1>

        <p className="mt-2 text-sm text-slate-400">
          Please wait while we securely restore your CloudForge session.
        </p>
      </div>
    </main>
  )
}
