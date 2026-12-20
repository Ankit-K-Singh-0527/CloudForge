
import { useEffect } from 'react'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/useAuth'
import { useNavigate } from 'react-router'

export default function GoogleAuthButton() {
  const { refreshSession } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return

      if (event.data?.type === 'CLOUDFORGE_GOOGLE_AUTH_SUCCESS') {
        const isSessionRestored = await refreshSession()

        if (isSessionRestored) {
          navigate('/dashboard', { replace: true })
        } else {
          navigate('/login?error=google_auth_failed', {
            replace: true,
        })
        }

        return
      }

      if (event.data?.type === 'CLOUDFORGE_GOOGLE_AUTH_FAILED') {
        const error =
          event.data.error === 'account_exists'
            ? 'account_exists'
            : 'google_auth_failed'

        navigate(`/login?error=${error}`, {
          replace: true,
        })
      }
    }

    window.addEventListener('message', handleMessage)

    return () => {
      window.removeEventListener('message', handleMessage)
    }
  }, [refreshSession, navigate])

  const handleGoogleAuth = () => {
    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL

    const popup = window.open(
      'about:blank',
      'cloudforge-google-auth',
      'width=600,height=700,left=200,top=100',
    )

    if (!popup) {
      return
    }

    popup.location.href = `${apiBaseUrl}/auth/google/login`
  }

  return (
    <Button
      type="button"
      variant="outline"
      onClick={handleGoogleAuth}
      className="h-12 w-full border-white/15 bg-white/[0.03] text-white hover:bg-white/[0.08] hover:text-white"
    >
      <svg viewBox="0 0 48 48" aria-hidden="true" className="mr-3 size-5">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 3.02 13.22l7.98 6.19C12.88 13.72 18.03 9.5 24 9.5Z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.25 5.48-4.73 7.18l7.3 5.67c4.25-3.92 7.47-9.72 7.47-17.32Z" />
        <path fill="#FBBC05" d="M10.99 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.3-5.67c-2.03 1.36-4.62 2.17-8.61 2.17-5.97 0-11.12-4.22-13-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
      </svg>

      Continue with Google
    </Button>
  )
}
