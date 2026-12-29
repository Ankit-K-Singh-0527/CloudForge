
import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, LockKeyhole } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import axios from 'axios'

import BrandLogo from '@/components/BrandLogo'
import { Button } from '@/components/ui/button'
import { authService } from '@/services/authService'

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')

    if (!token) {
      setError('This password reset link is invalid or missing its token.')
      return
    }

    if (password.length < 12 || password.length > 128) {
      setError('Password must contain between 12 and 128 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    setIsSubmitting(true)

    try {
      await authService.resetPassword({
        token,
        new_password: password,
      })

      setIsSuccess(true)
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            'Unable to reset your password. The link may have expired.',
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
          {isSuccess ? (
            <>
              <p className="text-xs font-semibold tracking-[0.2em] text-emerald-300">
                PASSWORD UPDATED
              </p>

              <h1 className="mt-3 text-3xl font-semibold tracking-tight">
                You’re all set!
              </h1>

              <p className="mt-3 text-sm leading-6 text-slate-400">
                Your password has been reset successfully. You can now sign in
                using your new password.
              </p>

              <Link to="/login" className="mt-7 block">
                <Button
                  size="lg"
                  className="h-12 w-full bg-gradient-to-r from-blue-500 to-violet-600 text-white"
                >
                  Continue to sign in
                  <ArrowRight className="ml-2 size-4" />
                </Button>
              </Link>
            </>
          ) : (
            <>
              <div className="mb-8">
                <p className="text-xs font-semibold tracking-[0.2em] text-violet-300">
                  ACCOUNT RECOVERY
                </p>

                <h1 className="mt-3 text-3xl font-semibold tracking-tight">
                  Create a new password
                </h1>

                <p className="mt-3 text-sm leading-6 text-slate-400">
                  Choose a strong password for your CloudForge account.
                  It must contain between 12 and 128 characters.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="password"
                    className="mb-2 block text-sm font-medium text-slate-300"
                  >
                    New password
                  </label>

                  <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 transition focus-within:border-violet-400/60">
                    <LockKeyhole className="size-4 shrink-0 text-slate-500" />

                    <input
                      id="password"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter new password"
                      className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="mb-2 block text-sm font-medium text-slate-300"
                  >
                    Confirm new password
                  </label>

                  <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 transition focus-within:border-violet-400/60">
                    <LockKeyhole className="size-4 shrink-0 text-slate-500" />

                    <input
                      id="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={12}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                      placeholder="Confirm new password"
                      className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    />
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
                  disabled={isSubmitting || !token}
                  className="h-12 w-full bg-gradient-to-r from-blue-500 to-violet-600 text-white hover:from-blue-400 hover:to-violet-500"
                >
                  {isSubmitting ? 'Updating password...' : 'Reset password'}
                  {!isSubmitting && <ArrowRight className="ml-2 size-4" />}
                </Button>
              </form>

              <div className="mt-7 border-t border-white/[0.08] pt-6 text-center">
                <Link
                  to="/forgot-password"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-violet-300 transition hover:text-violet-200"
                >
                  <ArrowLeft className="size-4" />
                  Request another reset link
                </Link>
              </div>
            </>
          )}
        </section>

        <p className="mt-7 text-center text-xs text-slate-600">
          © {new Date().getFullYear()} CloudForge. Automated DevOps.
        </p>
      </div>
    </main>
  )
}
