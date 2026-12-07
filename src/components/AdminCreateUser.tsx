"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

export function AdminCreateUser() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [invite, setInvite] = useState(false)
  const [token, setToken] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setToken("")
    try {
      const response = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, ...(invite ? { invite: true } : { password }) }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Account operation failed")
      setPassword("")
      if (result.invitation) setToken(result.invitation)
      else { setEmail(""); router.refresh() }
    } catch (error) { setError(error instanceof Error ? error.message : "Account operation failed") }
    finally { setBusy(false) }
  }
  return <section className="mb-8 rounded border border-gray-800 bg-gray-900 p-6">
    <h2 className="mb-4 text-xl font-semibold">Add an account</h2>
    <form onSubmit={submit} className="flex flex-wrap items-end gap-4">
      <label className="text-sm">Email<input required type="email" value={email} onChange={event => setEmail(event.target.value)} className="mt-2 block rounded bg-gray-800 p-2" /></label>
      {!invite && <label className="text-sm">Initial password<input required type="password" minLength={15} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className="mt-2 block rounded bg-gray-800 p-2" /></label>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={invite} onChange={event => { setInvite(event.target.checked); setPassword(""); setToken("") }} />Create invitation instead</label>
      <button disabled={busy} className="rounded bg-blue-600 px-4 py-2 disabled:opacity-50">{busy ? "Saving…" : invite ? "Create invitation" : "Create account"}</button>
    </form>
    {invite && <p className="mt-3 text-sm text-gray-400">Invitations require invitation registration to be enabled by the operator. They expire in 48 hours and work only for the specified email.</p>}
    {token && <p className="mt-4 break-all text-sm">Share this invitation privately. It is shown only once: <code>{token}</code></p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
  </section>
}
