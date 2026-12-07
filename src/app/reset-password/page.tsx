"use client"

import { Suspense, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Eye, EyeOff } from "lucide-react"
import { toast } from "sonner"

function ResetPasswordForm() {
  const router = useRouter()
  const token = useSearchParams().get("token") || ""
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)

  const resetPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if ([...password].length < 15 || new TextEncoder().encode(password).length > 72) {
      toast.error("Use at least 15 characters, up to 72 UTF-8 bytes")
      return
    }
    setLoading(true)
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    })
    const result = await response.json()
    setLoading(false)
    if (!response.ok) {
      toast.error(result.error || "Unable to reset password")
      return
    }
    toast.success("Password updated")
    router.push(result.verificationRequired ? "/login" : "/dashboard")
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-950 px-6 text-white">
      <div className="w-full max-w-md rounded-lg border border-gray-700 bg-gray-900 p-8 shadow-lg">
        <h1 className="mb-2 text-center text-xl font-semibold">Choose a new password</h1>
        <p className="mb-6 text-center text-sm text-gray-400">Your reset link is valid for one hour.</p>
        <form onSubmit={resetPassword} className="flex flex-col gap-4">
          <div className="relative">
            <input
              className="w-full rounded border border-gray-700 bg-gray-800 px-4 py-2 pr-12 text-white focus:border-blue-500 focus:outline-none"
              type={showPassword ? "text" : "password"}
              placeholder="New password (15+ characters)"
              minLength={15}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              title={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((value) => !value)}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-gray-400 hover:text-white"
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
          <button type="submit" disabled={loading || !token} className="rounded bg-blue-600 py-2 font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50">
            {loading ? "Please wait..." : "Update password"}
          </button>
        </form>
      </div>
    </main>
  )
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="min-h-screen bg-gray-950" />}><ResetPasswordForm /></Suspense>
}
