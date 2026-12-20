
import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Cloud,
  Code2,
  GitBranch,
  Menu,
  Rocket,
  ShieldCheck,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router'

import BrandLogo from '@/components/BrandLogo'

import heroImage from '@/assets/cloudforge-hero.png'

const phrases = [
  'Build without boundaries.',
  'Deploy without complexity.',
  'Orchestrate your cloud.',
  'Ship with confidence.',
]

const features = [
  {
    icon: Workflow,
    title: 'Project orchestration',
    description:
      'Bring your source code, project requirements and development workflow together in one environment.',
  },
  {
    icon: Rocket,
    title: 'Automated deployments',
    description:
      'Move from development to deployment through structured and repeatable delivery workflows.',
  },
  {
    icon: Cloud,
    title: 'Cloud infrastructure',
    description:
      'Manage cloud resources through a unified infrastructure control plane.',
  },
  {
    icon: ShieldCheck,
    title: 'Deployment visibility',
    description:
      'Keep project status, deployment activity and infrastructure information within reach.',
  },
]

const workflowSteps = [
  { number: '01', title: 'Connect', description: 'Bring your source code', icon: GitBranch },
  { number: '02', title: 'Build', description: 'Prepare your application', icon: Code2 },
  { number: '03', title: 'Deploy', description: 'Deliver to the cloud', icon: Rocket },
  { number: '04', title: 'Monitor', description: 'Track deployment activity', icon: ShieldCheck },
]



function useTypewriter(words: string[]) {
  const [wordIndex, setWordIndex] = useState(0)
  const [displayedText, setDisplayedText] = useState('')
  const [deleting, setDeleting] = useState(false)

  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

    const updatePreference = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches)
    }

    mediaQuery.addEventListener('change', updatePreference)

    return () => {
      mediaQuery.removeEventListener('change', updatePreference)
    }
  }, [])

  useEffect(() => {
    if (reducedMotion) return

    const currentWord = words[wordIndex]
    let delay = deleting ? 35 : 75

    if (!deleting && displayedText === currentWord) {
      delay = 1800
    } else if (deleting && displayedText === '') {
      delay = 350
    }

    const timeout = window.setTimeout(() => {
      if (!deleting && displayedText === currentWord) {
        setDeleting(true)
      } else if (deleting && displayedText === '') {
        setDeleting(false)
        setWordIndex((current) => (current + 1) % words.length)
      } else {
        setDisplayedText(
          currentWord.slice(0, displayedText.length + (deleting ? -1 : 1)),
        )
      }
    }, delay)

    return () => window.clearTimeout(timeout)
  }, [displayedText, deleting, wordIndex, words, reducedMotion])

  return {
    text: reducedMotion ? words[0] : displayedText,
    reducedMotion,
  }
}


function useHeadlineTypewriter() {
  const firstLine = 'Build software.'
  const secondLine = 'Ship it smarter.'
  const fullLength = firstLine.length + secondLine.length

  const [progress, setProgress] = useState(0)

  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

    const updatePreference = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches)
    }

    mediaQuery.addEventListener('change', updatePreference)

    return () => {
      mediaQuery.removeEventListener('change', updatePreference)
    }
  }, [])

  useEffect(() => {
    if (reducedMotion || progress >= fullLength) return

    const timeout = window.setTimeout(() => {
      setProgress((current) => current + 1)
    }, 65)

    return () => window.clearTimeout(timeout)
  }, [progress, reducedMotion, fullLength])

  return {
    firstText: reducedMotion
      ? firstLine
      : firstLine.slice(0, progress),

    secondText: reducedMotion
      ? secondLine
      : secondLine.slice(0, Math.max(0, progress - firstLine.length)),

    complete: reducedMotion || progress >= fullLength,
  }
}


export default function LandingPage() {
  const { text: typedText, reducedMotion } = useTypewriter(phrases)
  const headline = useHeadlineTypewriter()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <main className="min-h-screen overflow-hidden bg-[#080B16] text-white selection:bg-violet-500/30">
      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 size-[500px] rounded-full bg-blue-600/10 blur-[150px]" />
        <div className="absolute -right-40 top-40 size-[500px] rounded-full bg-violet-600/10 blur-[150px]" />
        <div className="absolute bottom-0 left-1/2 size-[500px] -translate-x-1/2 rounded-full bg-indigo-600/[0.07] blur-[150px]" />
      </div>

      {/* Navigation */}
      <header className="relative z-20 border-b border-white/[0.07] bg-[#080B16]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6 lg:px-10">
          <BrandLogo imageClassName="h-16 w-auto" />

          <nav className="hidden items-center gap-9 md:flex">
            <a href="#platform" className="text-sm text-slate-400 transition hover:text-white">
              Platform
            </a>
            <a href="#features" className="text-sm text-slate-400 transition hover:text-white">
              Features
            </a>
            <a href="#workflow" className="text-sm text-slate-400 transition hover:text-white">
              Workflow
            </a>
          </nav>

          <div className="hidden items-center gap-5 md:flex">
            <Link
              to="/login"
              className="text-sm font-medium text-slate-300 transition hover:text-white"
            >
              Log in
            </Link>

            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
            >
              Get started <ArrowRight className="size-4" />
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="rounded-lg border border-white/10 p-2 text-white md:hidden"
            aria-label="Toggle navigation"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X /> : <Menu />}
          </button>
        </div>

        {mobileMenuOpen && (
          <nav className="flex flex-col gap-4 border-t border-white/10 px-6 py-5 md:hidden">
            <a href="#platform" onClick={() => setMobileMenuOpen(false)} className="text-sm text-slate-300">Platform</a>
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="text-sm text-slate-300">Features</a>
            <a href="#workflow" onClick={() => setMobileMenuOpen(false)} className="text-sm text-slate-300">Workflow</a>
            <Link to="/login" className="text-sm text-slate-300">Log in</Link>
            <Link to="/register" className="text-sm font-semibold text-violet-300">Get started</Link>
          </nav>
        )}
      </header>

      {/* Hero */}
      <section
        id="platform"
        className="relative z-10 mx-auto grid min-h-[680px] max-w-7xl items-center gap-12 px-6 py-24 lg:grid-cols-2 lg:px-10 lg:py-28"
      >
        <div>
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-400/[0.07] px-4 py-2">
            <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
            <span className="text-[11px] font-semibold tracking-[0.16em] text-violet-200">
              THE DEVELOPER CLOUD PLATFORM
            </span>
          </div>

         
<h1
  aria-label="Build software. Ship it smarter."
  className="max-w-2xl text-5xl font-semibold leading-[1.12] tracking-tight sm:text-6xl lg:text-[4.5rem]"
>
  <span aria-hidden="true">
    {headline.firstText}
    {!headline.complete && headline.secondText.length === 0 && (
      <span className="ml-1 inline-block h-[0.85em] w-[3px] translate-y-1 animate-pulse bg-white" />
    )}
  </span>

  <span
    aria-hidden="true"
    className="mt-2 block bg-gradient-to-r from-blue-400 via-violet-400 to-fuchsia-400 bg-clip-text text-transparent"
  >
    {headline.secondText}
    {!headline.complete && headline.secondText.length > 0 && (
      <span className="ml-1 inline-block h-[0.85em] w-[3px] translate-y-1 animate-pulse bg-violet-400" />
    )}
  </span>
</h1>


          <div className="mt-7 flex min-h-10 items-center text-xl font-medium text-slate-200 sm:text-2xl" aria-live="off">
            <span>{typedText}</span>
            {!reducedMotion && (
            <span aria-hidden="true" className="ml-1 h-7 w-[2px] animate-pulse bg-violet-400"/>)}
          </div>

          <p className="mt-6 max-w-xl text-base leading-8 text-slate-400 sm:text-lg">
            From source code to cloud deployment, CloudForge brings your
            development workflow, infrastructure orchestration and deployment
            operations together in one place.
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              to="/register"
              className="group inline-flex items-center gap-3 rounded-xl bg-gradient-to-r from-blue-500 to-violet-600 px-6 py-3.5 text-sm font-semibold shadow-lg shadow-violet-600/20 transition hover:-translate-y-0.5 hover:shadow-violet-600/30"
            >
              Start building
              <ArrowRight className="size-4 transition group-hover:translate-x-1" />
            </Link>

            <a
              href="#features"
              className="rounded-xl border border-white/10 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/[0.07]"
            >
              Explore platform
            </a>
          </div>

          <div className="mt-10 flex items-center gap-3 text-sm text-slate-500">
            <Zap className="size-4 text-violet-400" />
            Built for developers who want to focus on building.
          </div>
        </div>

        
{/* Hero visual */}
<div className="relative mx-auto flex w-full max-w-2xl items-center justify-center lg:scale-110">
  {/* Ambient lighting */}
  <div className="pointer-events-none absolute inset-[10%] rounded-full bg-blue-600/20 blur-[100px]" />
  <div className="pointer-events-none absolute inset-[20%] rounded-full bg-violet-600/25 blur-[110px]" />

  {/* Decorative orbit rings */}
  <div className="pointer-events-none absolute inset-[8%] rounded-full border border-blue-400/[0.12]" />
  <div className="pointer-events-none absolute inset-[15%] rounded-full border border-violet-400/[0.12]" />

  {/* Cloud infrastructure illustration */}
  <img
    src={heroImage}
    alt="3D cloud infrastructure platform illustrating code development, deployment and monitoring"
    fetchPriority="high"
    className="relative z-10 w-full object-contain drop-shadow-[0_25px_80px_rgba(80,60,255,0.3)] transition-transform duration-700 hover:scale-[1.025]"
  />

  {/* Subtle bottom glow */}
  <div className="pointer-events-none absolute bottom-[5%] left-1/4 right-1/4 h-10 rounded-full bg-violet-500/30 blur-3xl" />
</div>

      </section>

      {/* Features */}
      <section id="features" className="relative z-10 border-t border-white/[0.07] bg-white/[0.015]">
        <div className="mx-auto max-w-7xl px-6 py-28 lg:px-10">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-[0.2em] text-violet-300">
              THE PLATFORM
            </p>
            <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-5xl">
              Your workflow. One platform.
            </h2>
            <p className="mt-5 leading-7 text-slate-400">
              The essential building blocks for a more connected software delivery lifecycle.
            </p>
          </div>

          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, description }) => (
              <article
                key={title}
                className="group rounded-2xl border border-white/[0.08] bg-white/[0.025] p-7 transition duration-300 hover:-translate-y-1 hover:border-violet-400/30 hover:bg-violet-400/[0.04]"
              >
                <div className="mb-6 flex size-12 items-center justify-center rounded-xl border border-violet-400/15 bg-violet-400/[0.08] text-violet-300 transition group-hover:bg-violet-400/15">
                  <Icon className="size-5" />
                </div>

                <h3 className="text-base font-semibold">{title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-400">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow */}
      <section id="workflow" className="relative z-10 mx-auto max-w-7xl px-6 py-28 lg:px-10">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-violet-300">
            A CLEARER WORKFLOW
          </p>
          <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-5xl">
            From code to cloud.
          </h2>
          <p className="mt-5 text-slate-400">
            A connected journey through your software delivery lifecycle.
          </p>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {workflowSteps.map(({ number, title, description, icon: Icon }) => (
            <div key={number} className="relative rounded-2xl border border-white/[0.08] bg-white/[0.025] p-7">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold tracking-widest text-violet-300">
                  {number}
                </span>
                <Icon className="size-5 text-slate-400" />
              </div>
              <h3 className="mt-8 text-xl font-semibold">{title}</h3>
              <p className="mt-3 text-sm text-slate-400">{description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="relative z-10 mx-auto max-w-7xl px-6 pb-24 lg:px-10">
        <div className="relative overflow-hidden rounded-3xl border border-violet-400/20 bg-gradient-to-br from-blue-600/20 via-violet-600/15 to-fuchsia-600/10 px-8 py-16 text-center sm:px-16">
          <div className="absolute -right-20 -top-32 size-80 rounded-full bg-violet-500/15 blur-[100px]" />

          <div className="relative">
            <p className="text-xs font-semibold tracking-[0.2em] text-violet-300">
              YOUR NEXT BUILD STARTS HERE
            </p>
            <h2 className="mx-auto mt-5 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">
              Make your next deployment count.
            </h2>
            <p className="mt-5 text-slate-400">
              Bring your development workflow into CloudForge.
            </p>

            <Link
              to="/register"
              className="mt-9 inline-flex items-center gap-3 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
            >
              Get started <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/[0.07]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-5 px-6 py-8 sm:flex-row lg:px-10">
          <BrandLogo imageClassName="h-14 w-auto" />

          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} CloudForge. Automated DevOps.
          </p>

          <Link to="/login" className="text-sm text-slate-400 transition hover:text-white">
            Sign in
          </Link>
        </div>
      </footer>
    </main>
  )
}
