"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { ArrowRight, Code2, Eye, EyeOff, ShieldCheck } from "lucide-react"
import BrandLogo from "@/components/BrandLogo"

function LoginForm() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [forgotPassword, setForgotPassword] = useState(false)
  const [needsVerification, setNeedsVerification] = useState(false)
  const [loading, setLoading] = useState(false)
  const [registrationMode, setRegistrationMode] = useState("closed")
  const [githubEnabled, setGithubEnabled] = useState(false)
  const [invitation, setInvitation] = useState("")
  useEffect(() => {
    fetch("/api/auth/register").then(response => response.json()).then(settings => {
      setRegistrationMode(settings.mode || "closed")
      setGithubEnabled(settings.githubEnabled === true)
    }).catch(() => {})
  }, [])
  const router = useRouter()
  const searchParams = useSearchParams()
  const oauthError = searchParams.get("error")
  const verified = searchParams.get("verified")

  const requestPasswordReset = async () => {
    if (!email) {
      toast.error("Enter your email address")
      return
    }
    setLoading(true)
    const response = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    })
    setLoading(false)
    if (!response.ok) {
      toast.error("Password reset email is unavailable. Contact this installation’s administrator.")
      return
    }
    toast.success("If an account exists, a password reset email is on its way")
  }

  const resendVerification = async () => {
    setLoading(true)
    const response = await fetch("/api/auth/resend-verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    })
    setLoading(false)
    if (!response.ok) {
      toast.error("Email service is temporarily unavailable")
      return
    }
    toast.success("If your account needs verification, a new email is on its way")
  }

  const login = async () => {
    if (!email || !password) {
      toast.error("Email and password are required")
      return
    }

    setLoading(true)
    const response = await fetch(registering ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, ...(registering && invitation ? { invitation } : {}) }),
    })
    const result = await response.json()
    setLoading(false)

    if (!response.ok) {
      setNeedsVerification(response.status === 403)
      toast.error(result.error || "Authentication failed")
      return
    }

    setNeedsVerification(false)
    if (registering) {
      setNeedsVerification(Boolean(result.verificationRequired))
      if (result.emailDeliveryFailed) toast.error("Account created, but email delivery failed. Use Resend verification email to retry.")
      else toast.success(result.verificationRequired ? "Account created. Check your email to activate it" : "Account created. You can sign in now.")
      setRegistering(false)
      return
    }
    toast.success("Welcome back")
    router.push("/dashboard")
    router.refresh()
  }

  return (
    <main className="min-h-screen bg-[#070711] px-5 py-8 text-white sm:px-8 lg:px-12">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col">
        <header className="flex items-center justify-between">
          <BrandLogo />
          <span className="hidden items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-gray-500 sm:flex">
            <span className="h-2 w-2 rounded-full bg-[#10e5df]" />
            Secure workspace
          </span>
        </header>

        <div className="grid flex-1 items-center gap-12 py-14 lg:grid-cols-[1fr_440px] lg:gap-20 lg:py-20">
          <section className="hidden max-w-xl lg:block">
            <p className="mb-6 text-sm font-semibold uppercase tracking-[0.22em] text-[#10e5df]">
              Incident intelligence
            </p>
            <h1 className="max-w-lg text-5xl font-semibold leading-[1.05] tracking-tight text-white">
              Make sense of the signal in your logs.
            </h1>
            <p className="mt-7 max-w-lg text-lg leading-8 text-gray-400">
              Find root causes, reconstruct timelines, and move from alert to
              action in one secure workspace built for engineering teams.
            </p>
            <div className="mt-10 flex items-center gap-3 text-sm text-gray-400">
              <ShieldCheck size={18} className="text-[#10e5df]" aria-hidden="true" />
              Self-hosted storage. Sanitized logs are sent to your configured AI provider.
            </div>
          </section>

          <section className="w-full rounded-2xl border border-gray-800 bg-[#111121] p-6 shadow-2xl shadow-black/30 sm:p-9">
            <div className="mb-8">
              <p className="mb-3 text-sm font-medium text-[#10e5df]">Welcome back</p>
              <h2 className="text-2xl font-semibold tracking-tight">
                {forgotPassword ? "Reset your password" : registering ? "Create your workspace" : "Sign in to your workspace"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-gray-400">
                {forgotPassword ? "Enter your email and we will send a reset link." : registering ? "Start turning noisy logs into clear incident insights." : "Continue where your incident investigation left off."}
              </p>
            </div>

            {oauthError && <p className="mb-5 rounded-lg border border-red-900/80 bg-red-950/40 px-3 py-2.5 text-sm text-red-300">{oauthError}</p>}
            {verified && <p className="mb-5 rounded-lg border border-emerald-900/80 bg-emerald-950/40 px-3 py-2.5 text-sm text-emerald-300">Email verified. You can sign in now.</p>}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (forgotPassword) {
                  requestPasswordReset()
                  return
                }
                login()
              }}
              className="flex flex-col gap-5"
            >
              <div>
                <label htmlFor="email" className="mb-2 block text-sm font-medium text-gray-300">Email address</label>
                <input
                  id="email"
                  className="w-full rounded-lg border border-gray-700 bg-[#090914] px-4 py-3 text-white outline-none transition placeholder:text-gray-600 focus:border-[#10e5df] focus:ring-2 focus:ring-[#10e5df]/15"
                  type="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>

              {!forgotPassword && <div>
                <div className="mb-2 flex items-center justify-between">
                  <label htmlFor="password" className="block text-sm font-medium text-gray-300">Password</label>
                  {!registering && <button type="button" onClick={() => setForgotPassword(true)} className="text-xs font-medium text-[#10e5df] transition hover:text-white">Forgot password?</button>}
                </div>
                <div className="relative">
                  <input
                    id="password"
                    className="w-full rounded-lg border border-gray-700 bg-[#090914] px-4 py-3 pr-12 text-white outline-none transition placeholder:text-gray-600 focus:border-[#10e5df] focus:ring-2 focus:ring-[#10e5df]/15"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    minLength={registering ? 15 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={registering ? "new-password" : "current-password"}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-gray-500 transition hover:text-white"
                  >
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
              </div>}

              {registering && registrationMode === "invite" && <label className="text-sm text-gray-300">Invitation token
                <input value={invitation} onChange={event => setInvitation(event.target.value)} required autoComplete="off" className="mt-2 w-full rounded border border-gray-700 bg-gray-950 p-3" />
              </label>}
              {registering && <p className="text-xs text-gray-400">Use at least 15 characters, up to 72 UTF-8 bytes.</p>}

              <button
                type="submit"
                className="flex items-center justify-center gap-2 rounded-lg bg-[#10e5df] py-3 font-semibold text-[#071011] transition hover:bg-[#70f5ef] disabled:cursor-not-allowed disabled:opacity-50"
                disabled={loading}
              >
                {loading ? "Please wait..." : forgotPassword ? "Send reset link" : registering ? "Create account" : "Sign in"}
                {!loading && <ArrowRight size={17} aria-hidden="true" />}
              </button>
            </form>

            {needsVerification && !forgotPassword && !registering && <button
              type="button"
              onClick={resendVerification}
              disabled={loading || !email}
              className="mt-4 w-full text-sm text-[#10e5df] transition hover:text-white disabled:opacity-50"
            >
              Resend activation email
            </button>}

            {!forgotPassword && githubEnabled && <>
              <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-[0.16em] text-gray-600"><span className="h-px flex-1 bg-gray-800" />or<span className="h-px flex-1 bg-gray-800" /></div>
              <a
                href="/api/auth/github"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-700 bg-[#19192a] py-3 font-semibold text-white transition hover:border-gray-500 hover:bg-[#202039]"
              >
                <Code2 size={17} aria-hidden="true" />
                Continue with GitHub
              </a>
            </>}

            {forgotPassword && <button type="button" onClick={() => setForgotPassword(false)} className="mt-5 w-full text-sm text-[#10e5df] transition hover:text-white">Back to sign in</button>}
            {!forgotPassword && registrationMode !== "closed" && <button type="button" onClick={() => setRegistering((value) => !value)} className="mt-6 w-full text-sm text-gray-400 transition hover:text-white">
              {registering ? "Already have an account? " : "Need an account? "}<span className="font-medium text-[#10e5df]">{registering ? "Sign in" : "Register"}</span>
            </button>}
            {!forgotPassword && registrationMode === "closed" && <p className="mt-6 text-center text-sm text-gray-400">Accounts are created by this installation’s administrator.</p>}
          </section>
        </div>

        <footer className="pb-2 text-center text-xs text-gray-600 lg:text-left">
          Secure, private, and built for reliable incident response.
        </footer>
      </div>
    </main>
  )
}

export default function Login() {
  return <Suspense fallback={<div className="min-h-screen bg-gray-950" />}><LoginForm /></Suspense>
}
