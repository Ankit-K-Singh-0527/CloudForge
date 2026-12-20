
import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import axios from 'axios'

import BrandLogo from '@/components/BrandLogo'
import { Button } from '@/components/ui/button'
import GoogleAuthButton from '@/components/auth/GoogleAuthButton'
import { useAuth } from '@/context/useAuth'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      await login({ email: email.trim(), password })

      const from = (
        location.state as { from?: { pathname?: string } } | null
      )?.from?.pathname

      navigate(from && from !== '/login' ? from : '/dashboard', {
        replace: true,
      })
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            'Unable to sign in. Please try again.',
        )
      } else {
        setError('Something went wrong. Please try again.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080B16] px-5 py-12 text-white">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 size-[500px] rounded-full bg-blue-600/10 blur-[150px]" />
        <div className="absolute -right-40 bottom-0 size-[500px] rounded-full bg-violet-600/15 blur-[150px]" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-9 flex justify-center">
          <BrandLogo imageClassName="h-16 w-auto" />
        </div>

        <section className="rounded-2xl border border-white/10 bg-[#101526]/85 p-7 shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-9">
          <div className="mb-8">
            <p className="text-xs font-semibold tracking-[0.2em] text-violet-300">
              WELCOME BACK
            </p>

            <h1 className="mt-3 text-3xl font-semibold tracking-tight">
              Sign in to CloudForge
            </h1>

            <p className="mt-3 text-sm leading-6 text-slate-400">
              Continue building, orchestrating and deploying your projects.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-medium text-slate-300"
              >
                Email address
              </label>

              <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 transition focus-within:border-violet-400/60">
                <Mail className="size-4 shrink-0 text-slate-500" />

                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="text-sm font-medium text-slate-300"
                >
                  Password
                </label>

                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-violet-300 transition hover:text-violet-200"
                >
                  Forgot password?
                </Link>
              </div>

              <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 transition focus-within:border-violet-400/60">
                <LockKeyhole className="size-4 shrink-0 text-slate-500" />

                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="shrink-0 text-slate-500 transition hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" />
                  ) : (
                    <Eye className="size-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={isSubmitting}
              className="h-12 w-full bg-gradient-to-r from-blue-500 to-violet-600 text-white hover:from-blue-400 hover:to-violet-500"
            >
              {isSubmitting ? 'Signing in...' : 'Sign in'}
              {!isSubmitting && <ArrowRight className="ml-2 size-4" />}
            </Button>
          </form>

          <div className="my-6 flex items-center gap-4">
            <div className="h-px flex-1 bg-white/10" />
              <span className="text-xs font-medium tracking-wider text-slate-500">
                 OR CONTINUE WITH
              </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

<GoogleAuthButton />

          <div className="mt-7 border-t border-white/[0.08] pt-6 text-center">
            <p className="text-sm text-slate-400">
              Don't have an account?{' '}
              <Link
                to="/register"
                className="font-semibold text-violet-300 transition hover:text-violet-200"
              >
                Create account
              </Link>
            </p>
          </div>
        </section>

        <p className="mt-7 text-center text-xs text-slate-600">
          © {new Date().getFullYear()} CloudForge. Automated DevOps.
        </p>
      </div>
    </main>
  )
}
