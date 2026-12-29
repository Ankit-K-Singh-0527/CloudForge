
import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Mail } from 'lucide-react'
import { Link } from 'react-router'
import axios from 'axios'

import BrandLogo from '@/components/BrandLogo'
import { Button } from '@/components/ui/button'
import { authService } from '@/services/authService'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSuccessMessage('')
    setIsSubmitting(true)

    try {
      const response = await authService.forgotPassword(email.trim())
      setSuccessMessage(response.message)
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            'Unable to process your request right now. Please try again.',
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
              ACCOUNT RECOVERY
            </p>

            <h1 className="mt-3 text-3xl font-semibold tracking-tight">
              Forgot your password?
            </h1>

            <p className="mt-3 text-sm leading-6 text-slate-400">
              Enter the email address associated with your CloudForge account.
              If an account exists, we’ll send you a link to reset your password.
            </p>
          </div>

          {successMessage ? (
            <div
              role="status"
              className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-4 py-4 text-sm leading-6 text-emerald-200"
            >
              {successMessage}
            </div>
          ) : (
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
                {isSubmitting ? 'Sending instructions...' : 'Send reset link'}
                {!isSubmitting && <ArrowRight className="ml-2 size-4" />}
              </Button>
            </form>
          )}

          <div className="mt-7 border-t border-white/[0.08] pt-6 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 text-sm font-semibold text-violet-300 transition hover:text-violet-200"
            >
              <ArrowLeft className="size-4" />
              Back to sign in
            </Link>
          </div>
        </section>

        <p className="mt-7 text-center text-xs text-slate-600">
          © {new Date().getFullYear()} CloudForge. Automated DevOps.
        </p>
      </div>
    </main>
  )
}
